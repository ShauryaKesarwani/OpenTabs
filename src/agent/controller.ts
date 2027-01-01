import { browser } from 'wxt/browser';
import { agentRequest, type AgentReply, type AgentStart, type Progress } from '../protocol/agent';
import { agentProvider } from '../providers/agent';
import { DecisionError } from '../providers/decision';
import { contextWindow, modelSupport } from '../providers/model-catalog';
import { fittingDetail } from './compact';
import { getPageDetail } from '../settings/preferences';
import { currentScreen, previewScreen } from '../browser/screenshot';
import { getProviderSettings } from '../settings/provider';
import { canShareContext, ensureAccess, hasAccess } from '../settings/browser-context';
import { browserExecutor, StaleTarget, TaskError, UncertainEffect, type Scope } from '../browser/agent-executor';
import { AccountError } from '../providers/accounts';
import { BudgetError } from '../providers/budget';
import { matchesFact, profileGrant, resumeFill } from '../documents/profile';
import { resumeRequest, type ResumeMode } from '../documents/resume';
import { listDocuments } from '../documents';
import { readDocuments, DocumentReadError } from '../documents/retry';
import { getPolicy, learningScope, type LearningScope } from '../settings/learning';
import { remember, relevantMemories, reviewNewTab } from '../memory';
import { completedSteps, controls, localSearch, maxRepeats, nextDecision, repeats, type Context, type Decision, type Planned } from './loop';
import { canRestart, checkpoint as save, recoverCheckpoints } from './checkpoint';
import { matches, resumedContext, type Continuation, type Navigation } from './continuation';
import { installHandoffs, ordered, peek, replace } from './handoffs';
import { follow } from '../browser/panel-session';
import { ping } from '../browser/page-channel';
import { openPanel } from '../browser/open-panel';
import { nameChat, recordChat } from './chats';
import { trace } from './diagnostics';
import { screenshotRequest, suspiciousPage } from './routine';
import { getInstructions, getSkills } from '../skills';
import { relevantSkills } from '../skills/format';
import type { ReadLevel } from '../protocol/page-tools';

type Pending = Planned & Progress & { captcha?: boolean; expired?: boolean };
type Task = {
  start: AgentStart;
  goal: string;
  // The goal, with the earlier message a short follow-up refers to.
  request: string;
  scope: Scope;
  context: Context;
  abort: AbortController;
  pending?: Pending;
  queue: Planned[];
  todos: string[];
  deadline: number;
  privateTab: boolean;
  learning?: LearningScope;
  requestedTab?: string;
  resumeGrant?: string;
  resume?: ResumeMode;
  stopped?: boolean;
  failures: number;
  // The model's choice for the pages that follow, from read with keep.
  level?: ReadLevel;
  // The site whose screen the user shared for the whole task.
  screen?: string;
  // Unlike scope this must never follow a navigation while a picture is under review.
  capture?: Scope;
  // The model refused an image, so stop offering the screenshot.
  blind?: boolean;
  // True while a step runs and settles. Page changes are then the step's own outcome.
  busy?: boolean;
  acted: number;
  opened?: number;
  relocating?: Promise<void>;
  moved?: boolean;
  // The document currently waiting for a reply. It dies with its page, so keep an undelivered reply.
  waiter?: { key: string; respond: (reply: AgentReply) => void };
  outbox?: AgentReply;
  timeout?: ReturnType<typeof setTimeout>;
};
const taskMs = 600_000;
const maxFailures = 5;
const tasks = new Map<number, Task>();
const finished = new Map<number, Task>();

function checkpoint(task: Task, state: string) {
  trace('task.' + state, { task: task.start.taskId.slice(0, 8), tab: task.scope.tabId, step: completedSteps(task.context) });
  return save(task.scope.tabId, task.start.taskId, completedSteps(task.context), state, task.scope.documentKey);
}

function cancel(task: Task, reason: string) {
  clearTimeout(task.timeout);
  task.abort.abort();
  if (tasks.get(task.scope.tabId) !== task) return Promise.resolve();
  tasks.delete(task.scope.tabId);
  return checkpoint(task, reason);
}

function deliver(task: Task, reply: AgentReply) {
  const { waiter } = task;
  task.waiter = undefined;
  if (waiter) return waiter.respond(reply);
  task.outbox = reply;
  if (tasks.get(task.scope.tabId) === task) return;
  // The task ended while its page was changing. The next panel in this tab collects the answer.
  finished.set(task.scope.tabId, task);
  setTimeout(() => { if (finished.get(task.scope.tabId) === task) finished.delete(task.scope.tabId); }, 60_000);
}

// Words from pages read in the background count as much as those on the open page.
function doubtful(context: Context) {
  return suspiciousPage(context.observation) || context.steps.slice(-6).some(step => step.action.tool === 'read_pages' && suspiciousPage(step.result));
}

function executorFor(task: Task) {
  const { start, scope, abort, context, privateTab } = task;
  const said = start.messages.filter(m => m.role === 'user').map(m => m.content).join('\n');
  return browserExecutor(scope, abort.signal, { goal: privateTab ? '' : task.goal, said, memories: context.memories, preferences: [...context.preferences ?? [], ...context.instructions?.split('\n').filter(line => line.trim()) ?? []],
    resume: task.resume, suspicious: doubtful(context), screen: !!task.screen && task.screen === new URL(scope.url).origin, links: controls(context).flatMap(e => e.url ?? []) }, start.taskId);
}

function move(task: Task, tabId: number) {
  const { scope } = task;
  if (tabId === scope.tabId) return;
  if (tasks.has(tabId)) throw new TaskError('Another task is running in that tab.');
  tasks.delete(scope.tabId);
  void save(scope.tabId, task.start.taskId, completedSteps(task.context), 'moved');
  task.waiter?.respond({ text: 'Continuing in the other tab.', transferred: true });
  task.waiter = undefined;
  scope.tabId = tabId;
  scope.documentKey = '';
  tasks.set(tabId, task);
}

// Wait for the page to react to the last step, and follow it if the document changed.
// Returns whether the task is now on another page.
async function settle(task: Task): Promise<boolean> {
  const { scope, abort: { signal } } = task;
  const from = { path: new URL(scope.url).pathname };
  let started = Date.now();
  let quiet = false;
  while (Date.now() - started < 25_000) {
    signal.throwIfAborted();
    if (task.opened) {
      move(task, task.opened);
      task.opened = undefined;
    }
    const tab = await browser.tabs.get(scope.tabId).catch(() => undefined);
    if (!tab) throw new TaskError('The tab was closed.');
    const here = await ping(scope.tabId);
    const waited = Date.now() - started;
    if (here === 'busy') continue;
    if (here && here.documentKey === scope.documentKey) {
      scope.url = here.url;
      // A slow server keeps the old document alive while the next one loads.
      if (tab.status !== 'loading' || waited > 6000) {
        if (quiet) return new URL(here.url).pathname !== from.path;
        await executorFor(task).settle().catch(() => {});
        quiet = true;
        continue;
      }
    } else if (here) {
      scope.documentKey = here.documentKey;
      scope.documentId = undefined;
      scope.url = here.url;
      // The new panel may have attached before this check noticed it.
      if (task.waiter?.key !== here.documentKey) task.waiter = undefined;
      task.queue = [];
      quiet = false;
      trace('page.arrived', { tab: scope.tabId, elapsedMs: waited });
      if (!task.privateTab) await follow(scope.tabId, task.start.chatId);
      await executorFor(task).settle().catch(() => {});
      return true;
    } else if ((tab.status === 'complete' || waited > 3000) && tab.url !== 'about:blank') {
      if (!task.privateTab) await follow(scope.tabId, task.start.chatId);
      const { opened } = await openPanel(scope.tabId, undefined, undefined, true);
      if (!opened && (tab.status === 'complete' || waited > 12_000)) {
        const target = /^https?:/.test(tab.url ?? '') ? tab.url : undefined;
        if (await hasAccess('sites', target) || !await ensureAccess('sites', signal, target)) throw new Unreachable();
        started = Date.now();
        continue;
      }
      if (opened) continue;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new TaskError('The page did not finish loading.');
}

class Unreachable extends TaskError {
  constructor() { super('OpenTabs has no access to this page. Allow it when asked, or use “Enable across sites & open” in the toolbar popup.'); }
}

// Leave a resumable request on the destination when the user asked to pause there.
async function pause(task: Task, action: Navigation, id: string, target: { tabId: number; url: string }): Promise<AgentReply> {
  const { start, context, scope } = task;
  if (!task.privateTab) {
    await follow(target.tabId, start.chatId);
    await replace(target.tabId, {
      tabId: target.tabId, url: target.url, windowId: scope.windowId,
      arriving: action.tool !== 'switch_tab', action, id, taskId: crypto.randomUUID(),
      previousTools: [...(context.previousTools ?? []), ...context.steps.map(step => step.action.tool)],
      chatId: start.chatId, messages: start.messages, goal: task.goal, model: start.model, baseUrl: start.baseUrl,
      reservedTokens: context.reservedTokens, deadline: task.deadline, expires: Math.min(task.deadline, Date.now() + 120000),
    });
    if (task.stopped) await replace(target.tabId);
    else if (action.tool === 'switch_tab') void openPanel(target.tabId, undefined, target.url);
    else {
      const tab = await browser.tabs.get(target.tabId).catch(() => undefined);
      if (tab?.active && tab.status === 'complete' && tab.url === target.url) void openPanel(target.tabId, undefined, target.url);
    }
  }
  await cancel(task, 'navigation requested');
  return { transferred: !task.privateTab, text: task.privateTab ? 'Navigation requested. Task ended in private browsing.'
    : 'Navigation requested. Resume on the destination page.' };
}

// Run one approved step. Failures become evidence for the next decision instead of ending the task.
async function act(task: Task, pending: Pending, answer?: string): Promise<AgentReply | undefined> {
  const { context, start, scope } = task;
  const { action, id, label, prompt } = pending;
  if (prompt && prompt.kind !== 'question' && answer === 'Decline') {
    await cancel(task, 'declined');
    return { text: 'Action declined. Task stopped.' };
  }
  if (prompt && !prompt.automatic && !answer?.trim()) throw new Error('Missing answer');
  // A queued write or an approval can outlive the document's sharing grant.
  if (task.resume === 'facts' && action.tool === 'type') {
    const profiles = await readDocuments(listDocuments, task.abort.signal);
    if (task.privateTab || !label || !task.resumeGrant || task.resumeGrant !== profileGrant(profiles) || !matchesFact(profiles, label, action.text)) {
      throw new TaskError('No matching shared resume fact. Review Documents and check the remaining fields.');
    }
  }
  if (task.resume === 'text' && task.resumeGrant && ['type', 'select'].includes(action.tool)) {
    const known = await relevantMemories(task.request, [], task.abort.signal);
    if (known.grant !== task.resumeGrant) throw new TaskError('Resume sharing changed. Review Documents before starting again.');
  }
  if (pending.expired) throw new TaskError('Approval expired when you switched tabs. Review the page before starting again.');
  await checkpoint(task, `before:${action.tool}`);
  if (pending.captcha) {
    context.observation = undefined;
    return;
  }
  let result: unknown;
  task.busy = true;
  try {
    if (action.tool === 'screenshot') {
      const settings = await getProviderSettings();
      if ((!prompt?.automatic && answer !== 'Share once' && answer !== 'Share for this task') || !prompt?.preview || prompt.destination !== settings?.baseUrl ||
          settings?.model !== start.model || !context.canCapture || task.privateTab || !task.capture ||
          !await currentScreen(task.capture)) throw new TaskError('Screenshot approval expired.');
      // A batched action cannot be based on a picture the model hasn't seen yet.
      task.queue = [];
      context.screenshot = prompt.preview;
      if (answer === 'Share for this task') task.screen = new URL(scope.url).origin;
      result = { image: 'attached' };
    } else {
      const tools = executorFor(task);
      result = await tools.execute(action, prompt, answer);
      task.acted = Date.now();
      const target = result as { tabId?: number; url?: string; failed?: string; unconfirmed?: boolean; playbackChanged?: boolean; stoppedAfter?: number } | undefined;
      if (typeof target?.tabId === 'number' && typeof target.url === 'string') {
        // A page or provider opening a tab on its own is not a preference signal.
        if (!task.privateTab && action.tool === 'navigate' && action.newTab && target.tabId !== scope.tabId &&
            /\bin a new tab[.!]?$/i.test(task.goal) && !/\b(no|not|never|avoid|don't)\b/i.test(task.goal)) {
          task.requestedTab = target.url;
          await reviewNewTab(task.learning, scope.url, target.url).catch(() => {});
        }
        if ((action.tool === 'navigate' || action.tool === 'switch_tab') && (answer === 'Allow & pause' || task.privateTab)) {
          return await pause(task, action, id, { tabId: target.tabId, url: target.url });
        }
        // The new document may not have replaced this one yet. Never mistake the old page for the destination.
        if (target.tabId !== scope.tabId) move(task, target.tabId);
        else await leave(task, target.url);
      }
      if (['click','click_at','press','type','select','navigate','switch_tab','wait'].includes(action.tool)) {
        // A lost reply can mean the action navigated. Only a verified arrival allows
        // further planning. An unchanged page is no evidence that a write did nothing.
        const moved = await settle(task);
        if (target?.unconfirmed && !moved) throw new UncertainEffect();
        if (task.privateTab && scope.documentKey !== start.documentKey) {
          await cancel(task, 'private navigation');
          return { text: 'Navigation requested. Task ended in private browsing.' };
        }
        result = target?.tabId ? { arrived: true } : { ...target, ...(moved && { newPage: true }) };
      }
      if (action.tool === 'read') context.observation = { origin: new URL(scope.url).origin, currentPage: result };
      else if (!['ask','todos','tabs','read_pages'].includes(action.tool)) context.observation = undefined;
      if (action.tool === 'read') {
        if (action.keep !== undefined) task.level = action.keep ? action.level : undefined;
        result = { refreshed: true };
      }
      // The picture shows the page as it was.
      if (!['ask','todos','tabs','read','read_pages'].includes(action.tool)) context.screenshot = undefined;
      if (target?.failed && task.resume === 'facts' && action.tool === 'type') {
        throw new TaskError('Could not verify the reviewed resume field. Check it before trying again.');
      }
      // Play and pause share one toggle, so a second planned attempt would undo the first.
      if (target?.failed || target?.playbackChanged || target?.stoppedAfter || action.tool === 'tabs') task.queue = [];
    }
    task.failures = result && typeof result === 'object' && 'failed' in result ? task.failures + 1 : 0;
  } catch (error) {
    task.abort.signal.throwIfAborted();
    // A reviewed action with an unknown outcome is never followed by another attempt.
    if (!(error instanceof TaskError) || error instanceof UncertainEffect || error instanceof Unreachable || (prompt && !prompt.automatic && !(error instanceof StaleTarget))) throw error;
    result = { failed: error.message };
    trace('step.failed', { tab: scope.tabId, tool: action.tool, reason: error instanceof StaleTarget ? 'stale' : 'page-operation' });
    task.failures++;
    task.queue = [];
    context.observation = undefined;
    // The page may have changed underneath the step.
    await settle(task);
  } finally {
    task.busy = false;
  }
  if (task.failures >= maxFailures) throw new TaskError('Several steps in a row did not work on this page. Check it before continuing.');
  // A later request must not replay personal values from a revoked document via step history.
  const recorded = task.resume && action.tool === 'type' ? { ...action, text: '[reviewed field]' } : action;
  context.steps.push({ action: recorded, id, label, result });
  if (action.tool === 'todos') task.todos = action.items;
  if (action.tool === 'ask' && answer) {
    start.messages = [...start.messages.slice(-13), { role: 'assistant', content: action.question }, { role: 'user', content: answer }];
    context.messages = start.messages;
    if (!task.privateTab) await recordChat(start, scope.tabId);
  }
}

async function leave(task: Task, destination: string) {
  const key = task.scope.documentKey;
  const sameDocument = destination.split('#')[0] === task.scope.url.split('#')[0];
  for (let i = 0; i < 80 && !sameDocument; i++) {
    task.abort.signal.throwIfAborted();
    const here = await ping(task.scope.tabId);
    if (here !== 'busy' && here?.documentKey !== key) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

async function pageDetail({ context }: Task) {
  const settings = await getProviderSettings();
  const window = settings && contextWindow(settings.baseUrl, settings.chatMetadata ?? { id: settings.model });
  return fittingDetail(await getPageDetail(), window ?? undefined, context.usage?.used);
}

async function observe(task: Task) {
  for (let attempt = 1; ; attempt++) {
    try { return await executorFor(task).observe(await pageDetail(task), task.level); }
    catch (error) {
      if (!(error instanceof TaskError) || attempt >= 3) throw error;
      await settle(task);
    }
  }
}

// Take the next queued step if its target is still the same control, otherwise plan again.
function queued(task: Task): Planned | undefined {
  const next = task.queue.shift();
  if (!next) return;
  if (!('id' in next.action)) return next;
  const { id } = next.action;
  if (controls(task.context).some(e => e.id === id && e.label === next.label)) return next;
  task.queue = [];
}

async function decide(task: Task, settings: NonNullable<Awaited<ReturnType<typeof getProviderSettings>>>, labels: string[]): Promise<Decision> {
  const { context, abort: { signal }, scope } = task;
  // An outage or response repair can keep a serialized request alive after a
  // correction. Never resend a snapshot that no longer matches local grants.
  const provider = agentProvider(settings, async () => {
    if (!context.memories.length && !context.preferences?.length) return;
    const current = await relevantMemories(task.request, labels, signal);
    if (current.grant !== task.resumeGrant || JSON.stringify(current.memories) !== JSON.stringify(context.memories) ||
        JSON.stringify(current.preferences) !== JSON.stringify(context.preferences)) {
      throw new TaskError('Shared knowledge changed. Review it before starting again.');
    }
  });
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        if (context.screenshot && (!task.capture || !context.canCapture || !await currentScreen(task.capture))) {
          throw new TaskError('Screenshot approval expired. Check the active tab and permissions.');
        }
        return await nextDecision(context, provider, signal);
      } catch (error) {
        if (!(error instanceof DecisionError)) throw error;
        trace('provider.reject', { reason: error.reason, tab: scope.tabId, attempt });
        if (attempt === 4 || (!context.browserMode && attempt === 2)) throw new TaskError(error.message);
        if (error.reason === 'image-refused') {
          task.blind = true;
          context.canCapture = false;
          context.screenshot = undefined;
          context.correction = 'This model cannot read images. Continue without screenshot. If the task needs sight, say that a model with image input is required.';
        } else context.correction = error.reason === 'truncated' ? 'Your last reply was too long and was cut off. Nothing was done. Reply again, shorter.'
          : `Your last reply could not be used: ${error.detail}. Nothing was done. Correct it, or answer in plain text if you are finished.`;
      }
    }
  } finally {
    task.capture = undefined;
    context.correction = undefined;
  }
}

// Freeze the target before permission UI can move focus. Never follow a redirect into a capture.
async function look(task: Task) {
  const { scope, abort: { signal } } = task;
  const target = { ...scope };
  await checkpoint(task, 'before:screenshot');
  if (!await ensureAccess('screen', signal)) return;
  task.capture = target;
  try {
    const preview = await previewScreen(target, signal);
    if (!await currentScreen(target)) throw Error('Tab changed');
    signal.throwIfAborted();
    return preview;
  } catch {
    task.capture = undefined;
    signal.throwIfAborted();
    return;
  }
}
const visual = ({ action }: { action: { tool: string; id?: string } }) => action.tool === 'click_at' || (action.tool === 'press' && !action.id);

async function plan(task: Task): Promise<AgentReply | Pending> {
  const { context, start, scope, abort: { signal } } = task;
  while (true) {
    signal.throwIfAborted();
    if (Date.now() > task.deadline) throw new TaskError('The task ran out of time. Send “continue” to keep going from this page.');
    await task.relocating;
    if (task.moved) {
      task.moved = false;
      task.queue = [];
      context.observation = undefined;
    }
    const settings = await getProviderSettings();
    if (!settings || settings.baseUrl !== start.baseUrl || settings.model !== start.model) {
      throw new TaskError('Provider changed. Reopen the panel before continuing.');
    }
    if (start.browserMode && !context.observation) context.observation = await observe(task);
    const page = (context.observation as { currentPage?: { captcha?: boolean } } | undefined)?.currentPage;
    if (page?.captcha) {
      task.queue = [];
      trace('page.captcha', { tab: scope.tabId });
      const question = 'This site is asking for a human check. Complete it on the page. I continue on the next page, or press Continue.';
      return { id: 'captcha', captcha: true, action: { tool: 'ask', question, choices: ['Continue'] }, todos: task.todos,
        turn: crypto.randomUUID(), status: 'Waiting for you', prompt: { kind: 'question', text: question, choices: ['Continue'] } };
    }
    await checkpoint(task, 'deciding');
    const suspicious = doubtful(context);
    // Local planning only starts a task. After any failure the model takes over with the evidence.
    const local = start.browserMode && !resumeFill(task.request) && !task.privateTab && !suspicious && !context.screenshot && !task.failures &&
      !task.queue.length;
    context.canCapture = start.browserMode && !task.privateTab && !task.blind &&
      modelSupport(settings.baseUrl, settings.chatMetadata ?? { id: settings.model }, 'imageInput')?.supported !== false;
    const explicit = start.browserMode && !completedSteps(context) && screenshotRequest(task.goal);
    if (explicit && !context.canCapture) throw new TaskError('Screenshots need a regular tab and a model with image input.');
    let decision: Decision | undefined = explicit ? { id: 'local_screen', action: { tool: 'screenshot' } }
      : queued(task) ?? (local ? localSearch(context, task.goal) : undefined);
    if (decision) trace('step.local', { tab: scope.tabId, tool: 'action' in decision ? decision.action.tool : undefined });
    else {
      const lastStep = context.steps.at(-1);
      const lookup = lastStep?.action.tool === 'tabs' && lastStep.result && typeof lastStep.result === 'object' &&
        'requested' in lastStep.result ? lastStep.action : undefined;
      const labels = suspicious ? [] : controls(context).filter(e => !e.filled && e.role === 'textbox').map(e => e.label);
      const [known, tabs, instructions, skills, policy] = await Promise.all([
        task.privateTab ? { preferences: [], memories: [], grant: undefined, mode: undefined } : relevantMemories(task.request, labels, signal),
        start.browserMode && !task.privateTab && (!lastStep || lookup) ? executorFor(task).recentTabs(lookup) : undefined,
        getInstructions(), getSkills(), getPolicy().catch(() => undefined),
      ]);
      task.resumeGrant = known.grant;
      task.resume = known.mode;
      context.personality = policy?.personality;
      context.instructions = instructions;
      context.skills = relevantSkills(skills, task.goal, start.browserMode ? scope.url : undefined);
      ({ preferences: context.preferences, memories: context.memories } = known);
      context.recentTabs = tabs;
      const current = await getProviderSettings();
      if (!current || current.baseUrl !== settings.baseUrl || current.model !== settings.model ||
          current.apiKey !== settings.apiKey || (start.browserMode && !await canShareContext())) throw new Error('Settings changed');
      // After a move in a game the model needs the new picture, not another request for one.
      const last = context.steps.at(-1);
      if (context.canCapture && !suspicious && !context.screenshot && last && visual(last) && task.screen === new URL(scope.url).origin) {
        context.screenshot = await look(task);
      }
      decision = await decide(task, settings, labels);
      await task.relocating;
      // This answer described a page that is gone.
      if (task.moved) continue;
      if ('rest' in decision) task.queue = decision.rest ?? [];
    }
    if ('text' in decision) {
      await cancel(task, 'finished');
      return { ...decision, usage: context.usage };
    }
    const { action, id } = decision;
    const label = decision.label ?? ('id' in action ? controls(context).find(e => e.id === action.id)?.label : undefined);
    if (task.resume === 'facts') {
      if (action.tool === 'type') {
        if (action.submit || !label || !context.memories.some(item =>
            item.toLowerCase() === `${label.replace(/[ *:]+$/, '')}: ${action.text}`.toLowerCase())) {
          throw new TaskError(`Missing or conflicting resume evidence for ${label ?? 'this field'}. Left it unchanged.`);
        }
      } else if (!['read', 'scroll', 'wait', 'ask', 'todos', 'attach'].includes(action.tool)) {
        throw new TaskError('Resume fill supports labeled text fields and reviewed attachments. Check remaining fields by hand.');
      }
    }
    const planned = { action, id, label };
    const again = action.tool === 'scroll' || action.tool === 'screenshot' || (action.tool === 'press' && !action.id) ? 0 : repeats(context, planned);
    if (again >= maxRepeats * 2) throw new TaskError('The same action keeps having no effect here. Check the page before continuing.');
    const skip = (reason: string) => {
      task.queue = [];
      context.steps.push({ ...planned, result: { executed: false, reason } });
    };
    if (again >= maxRepeats) {
      skip('Already tried several times without progress. Choose a different way or finish.');
      continue;
    }
    const tabTool = action.tool === 'tabs' || action.tool === 'switch_tab' || action.tool === 'discard_tab';
    if (tabTool && task.privateTab) { skip('Tab tools are disabled in private tabs.'); continue; }
    if (tabTool && !await ensureAccess('tabs', signal)) {
      skip('The user did not allow tab access. Continue without other tabs.');
      if (++task.failures >= maxFailures) throw new TaskError('Tab access was not granted.');
      continue;
    }
    if (action.tool === 'read_pages' && task.privateTab) { skip('Not available in private tabs.'); continue; }
    // Declining leaves the reviewed one-page route through the toolbar.
    if (action.tool === 'navigate') await ensureAccess('sites', signal, action.url);
    if (action.tool === 'read_pages') {
      const outside = action.links.find(link => URL.canParse(link) && /^https?:/i.test(link));
      if (!await hasAccess('sites')) await ensureAccess('sites', signal, outside);
    }
    if (action.tool === 'attach' && task.privateTab) throw new TaskError('Documents are disabled in private tabs.');
    let prompt: Progress['prompt'];
    if (action.tool === 'screenshot') {
      if (context.screenshot) { skip('The current picture is already attached.'); continue; }
      const preview = context.canCapture && !task.privateTab ? await look(task) : undefined;
      if (!preview) {
        trace('screen.unavailable', { tab: scope.tabId, reason: 'access-or-viewport' });
        const hint = import.meta.env.FIREFOX
          ? 'Check screen access, open OpenTabs from the toolbar on this tab and try again.'
          : 'Check screen access and keep the tab active and still.';
        if (explicit) throw new TaskError(`No screenshot shared. ${hint}`);
        task.blind = true;
        skip(`Screenshot unavailable. Use the listed controls and text. If an image is essential: ${hint}`);
        continue;
      }
      const { origin } = new URL(scope.url);
      prompt = { kind: 'approval', preview, destination: settings.baseUrl, choices: ['Share for this task','Share once','Decline'],
        automatic: task.screen === origin && !suspicious,
        text: `Share this PNG of ${origin} with ${settings.model} at ${settings.baseUrl}? Check for private information outside the masked fields. ` +
          '“For this task” also shares later pictures of this site and lets OpenTabs click inside its games and canvas.' };
    } else {
      try { prompt = await executorFor(task).prompt(action); }
      catch (error) {
        signal.throwIfAborted();
        // Nothing was dispatched, so a fresh page and decision are safe.
        if (!(error instanceof TaskError) || ++task.failures >= maxFailures) throw error;
        skip(error instanceof StaleTarget ? 'That target is gone. Use a current ID.' : error.message);
        context.observation = undefined;
        continue;
      }
    }
    // A clarification can only record an answer. A new unique match and a
    // separate unload approval are required before the native call.
    if (action.tool === 'discard_tab' && prompt?.kind === 'question') {
      task.queue = [];
      await checkpoint(task, 'awaiting user');
      return { action: { tool: 'ask', question: prompt.text }, id, prompt, todos: task.todos,
        turn: crypto.randomUUID(), status: 'Waiting for a tab title or site', usage: context.usage };
    }
    trace('decision', { tab: scope.tabId, tool: action.tool, automatic: !prompt || !!prompt.automatic });
    const waiting = prompt && !prompt.automatic;
    await checkpoint(task, waiting ? 'awaiting user' : 'ready');
    return { ...planned, turn: crypto.randomUUID(), prompt, todos: task.todos, usage: context.usage,
      status: `Step ${completedSteps(context) + 1} · ${action.tool}${label ? ` “${label.slice(0, 40)}”` : ''}` };
  }
}

// The worker, not a panel, drives the task. Panels come and go with their documents.
async function run(task: Task, pending?: Pending, answer?: string) {
  let reply: AgentReply;
  try {
    const { start, scope } = task;
    if (!pending && !completedSteps(task.context)) {
      if (!task.privateTab) {
        if (!start.reconnect) task.learning = await learningScope({ url: scope.url, privateTab: false }).catch(() => undefined);
        await recordChat(start, scope.tabId);
      }
      await checkpoint(task, 'started');
    }
    if (start.browserMode && !(pending ? await canShareContext() : await ensureAccess('page', task.abort.signal))) {
      await cancel(task, 'no permission');
      return deliver(task, { error: 'Page sharing was not granted. No further actions were taken.' });
    }
    while (true) {
      const ended = pending && await act(task, pending, answer);
      if (ended) { reply = ended; break; }
      const next = await plan(task);
      if (!('action' in next)) { reply = next; break; }
      const { turn, status, todos, usage, prompt, label } = next;
      const { tool } = next.action;
      if (prompt && !prompt.automatic) {
        task.pending = next;
        return deliver(task, { turn, status, todos, usage, prompt, tool, label });
      }
      void browser.tabs.sendMessage(scope.tabId, { type: 'agent-progress', documentKey: scope.documentKey,
        taskId: start.taskId, status, turn, todos, tool, label }, { frameId: 0 }).catch(() => {});
      pending = next;
      answer = undefined;
    }
  } catch (error) {
    const known = error instanceof TaskError || error instanceof DocumentReadError || error instanceof BudgetError || error instanceof AccountError;
    trace('task.failed', { tab: task.scope.tabId, tool: pending?.action.tool, reason: task.abort.signal.aborted ? 'interrupted'
      : known ? 'page-operation' : error instanceof SyntaxError ? 'invalid-json' : 'unexpected-response' });
    await cancel(task, 'interrupted');
    return deliver(task, { error: known ? error.message
      : 'Task interrupted. Check the page, provider settings and tool support before retrying.' });
  }
  if (!task.privateTab && 'text' in reply && !reply.transferred) {
    const tab = await browser.tabs.get(task.scope.tabId).catch(() => undefined);
    const turn = task.learning && tab?.incognito === false && (!tab.url || tab.url === task.scope.url) ? {
      source: task.learning, goal: task.goal, destination: task.scope.url, newTab: task.requestedTab,
      tools: task.context.steps.map(step => step.action.tool),
    } : undefined;
    const saved = await recordChat(task.start, task.scope.tabId, reply.text, turn).catch(() => undefined);
    if (!saved) reply.notice = 'Could not save the reply in History.';
    else if ('learned' in saved && saved.learned) reply.notice = 'New local memories to review in Settings → Memories.';
  }
  deliver(task, reply);
  if (!task.privateTab && 'text' in reply && !reply.transferred) void nameChat(task.start, reply.text, task.scope.tabId).catch(() => {});
}

export function installAgent() {
  installHandoffs();
  // A restarted worker has no valid document handles or live approvals.
  const recovered = recoverCheckpoints();
  function interrupt(tabId: number) {
    const task = tasks.get(tabId);
    if (task) void cancel(task, 'interrupted');
  }
  function begin(start: AgentStart, scope: Scope, privateTab: boolean, item?: Continuation): Task {
    const deadline = item?.deadline ?? Date.now() + taskMs;
    const messages = item?.messages ?? start.messages;
    const goal = item?.goal ?? start.messages.at(-1)!.content;
    const task: Task = { start, scope, privateTab, abort: new AbortController(), todos: [], queue: [],
      failures: 0, acted: Date.now(), deadline,
      goal, request: resumeRequest(goal, messages.filter(m => m.role === 'user').map(m => m.content)),
      context: item ? resumedContext(item)
        : { messages: start.messages, browserMode: start.browserMode, steps: [], memories: [] } };
    tasks.set(scope.tabId, task);
    finished.delete(scope.tabId);
    task.timeout = setTimeout(() => {
      if (tasks.get(task.scope.tabId) === task) interrupt(task.scope.tabId);
    }, deadline - Date.now());
    return task;
  }
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.openAiCompatibleProvider) return;
    for (const task of tasks.values()) {
      task.stopped = true;
      interrupt(task.scope.tabId);
    }
  });
  // Removing access cancels in-flight work as well as outstanding reviews. Regranting
  // access must never revive a turn or a task-wide screen grant.
  browser.permissions.onRemoved.addListener(() => {
    for (const task of tasks.values()) if (task.start.browserMode) interrupt(task.scope.tabId);
  });
  function reviewing(task: Task) {
    return task.capture || (task.pending?.prompt && task.pending.prompt.kind !== 'question');
  }
  browser.tabs.onActivated.addListener(({ tabId, windowId }) => {
    for (const task of tasks.values()) {
      if (task.scope.windowId !== windowId || task.scope.tabId === tabId || !reviewing(task)) continue;
      if (task.capture) interrupt(task.scope.tabId);
      else if (task.pending) task.pending.expired = true;
    }
  });
  // Outside a step the page moved on its own: a late redirect, a route change or the user.
  async function relocate(task: Task) {
    const { scope } = task;
    const before = { key: scope.documentKey, url: new URL(scope.url) };
    await new Promise(resolve => setTimeout(resolve, 150));
    const tab = await browser.tabs.get(scope.tabId).catch(() => undefined);
    let here = await ping(scope.tabId);
    for (let i = 0; here === 'busy' && i < 5; i++) here = await ping(scope.tabId);
    if (task.busy || task.abort.signal.aborted) return;
    if (here && here !== 'busy' && here.documentKey === before.key && tab?.status !== 'loading') {
      scope.url = here.url;
      if (new URL(here.url).pathname !== before.url.pathname) task.moved = true;
      trace('page.fragment', { tab: scope.tabId });
      return;
    }
    const captcha = !!task.pending?.captcha;
    const external = !!tab?.url && new URL(tab.url).origin !== before.url.origin;
    if ((task.pending && !captcha) || (external && !captcha && Date.now() - task.acted > 10_000)) {
      trace('page.route', { tab: scope.tabId, reason: 'changed-during-task' });
      interrupt(scope.tabId);
      return;
    }
    const moved = await settle(task);
    if (captcha) {
      task.pending = undefined;
      task.context.observation = undefined;
      void run(task);
    } else if (moved) task.moved = true;
  }
  browser.tabs.onUpdated.addListener((id, change) => {
    const task = tasks.get(id);
    if (!task || !(change.url || change.status === 'loading')) return;
    if (reviewing(task) && (change.status === 'loading' || change.url !== task.scope.url)) return interrupt(id);
    if (task.busy || task.relocating) return;
    task.relocating = relocate(task).catch(() => { if (tasks.get(task.scope.tabId) === task) interrupt(task.scope.tabId); })
      .finally(() => { task.relocating = undefined; });
  });
  browser.tabs.onCreated.addListener(tab => {
    const task = tab.openerTabId === undefined ? undefined : tasks.get(tab.openerTabId);
    if (task?.busy && tab.id && !tab.incognito) task.opened = tab.id;
  });
  browser.tabs.onRemoved.addListener((id) => {
    interrupt(id);
    void browser.storage.session.remove(`agent:${id}`);
  });
  browser.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    const tab = sender.tab;
    if (sender.id !== browser.runtime.id || sender.frameId !== 0 || !tab?.id ||
        !sender.url || !/^https?:\/\//.test(sender.url)) return;
    const parsed = agentRequest.safeParse(message);
    if (!parsed.success) return;
    const request = parsed.data;
    if (request.type === 'remember') {
      if (tab.incognito) { respond({ error: 'Memory is disabled in private tabs.' }); return; }
      void remember(request.text, { url: sender.url, privateTab: tab.incognito }).then(saved =>
        respond(saved ? { text: 'Saved locally in Settings.' } : { error: 'Learning is paused or blocked here.' }),
        () => respond({ error: 'Could not save this memory.' }));
      return true;
    }
    const tabId = tab.id;
    if (!/^https?:\/\//.test(request.pageUrl) || !URL.canParse(request.pageUrl) ||
        new URL(request.pageUrl).origin !== new URL(sender.url).origin) return;
    if (request.pageUrl !== sender.url) trace('page.route', { tab: tabId, reason: 'sender-url-behind-document' });
    const scope = { tabId, windowId: tab.windowId, url: request.pageUrl, documentId: sender.documentId,
      documentKey: request.documentKey };
    let task = tasks.get(tabId);
    let pending: Pending | undefined;
    if (request.type === 'agent-offer' || request.type === 'agent-resume' || request.type === 'agent-discard') {
      const live = tasks.get(tabId) ?? finished.get(tabId);
      if (request.type === 'agent-offer' && live && !tab.incognito &&
          live.start.baseUrl === request.baseUrl && live.start.model === request.model) {
        const { start: { taskId, chatId, messages, voice }, goal, deadline } = live;
        respond({ offer: { taskId, chatId, messages, goal, expires: deadline, running: true, ...(voice && { voice }) } });
        return;
      }
      let resumed: Task | undefined;
      void ordered(async (): Promise<AgentReply | Task> => {
        const item = peek(tabId);
        const unavailable = { error: 'Resume unavailable. Review the destination and settings.' };
        if (!item || tab.incognito || tasks.has(tabId) || item.url !== scope.url ||
            item.windowId !== scope.windowId || ('taskId' in request && request.taskId !== item.taskId)) {
          return request.type === 'agent-offer' ? { offer: null } : unavailable;
        }
        if (request.type === 'agent-discard') {
          await replace(tabId);
          return { text: 'Discarded.' };
        }
        const [settings, destination] = await Promise.all([getProviderSettings(), browser.tabs.get(tabId)]);
        if (!settings || !matches(item, scope, settings) || !matches(item, scope, request) ||
            !destination.active || destination.windowId !== scope.windowId ||
            (destination.url && destination.url !== scope.url) ||
            !await canShareContext()) return unavailable;
        if (request.type === 'agent-offer') {
          trace('handoff.offer', { tab: tabId });
          const { taskId, goal, expires, messages, chatId, redirected } = item;
          return { offer: { taskId, goal, expires, messages, chatId, redirected } };
        }
        if (tasks.has(tabId) || item.expires <= Date.now()) return unavailable;
        trace('handoff.resume', { tab: tabId });
        resumed = begin({ ...request, type: 'agent-start', browserMode: true,
          chatId: item.chatId, messages: item.messages }, scope, false, item);
        await replace(tabId);
        return resumed;
      }).then(result => {
        if (!('abort' in result)) return respond(result);
        result.waiter = { key: request.documentKey, respond };
        void run(result);
      }).catch(error => {
        trace('task.resume', { tab: tabId, reason: error instanceof TaskError ? 'page-operation' : 'resume-failed' });
        if (resumed && tasks.get(tabId) === resumed) interrupt(tabId);
        respond({ error: error instanceof TaskError ? error.message : 'Resume interrupted. Check the page and provider settings.' });
      });
      return true;
    }
    if (request.type === 'agent-attach') {
      const live = task ?? finished.get(tabId);
      if (!live || live.start.taskId !== request.taskId) { respond({ error: 'Task ended. Check History.' }); return; }
      finished.delete(tabId);
      const { outbox } = live;
      live.outbox = undefined;
      if (outbox) { respond(outbox); return; }
      live.waiter = { key: request.documentKey, respond };
      return true;
    }
    if (request.type === 'agent-start') {
      if (task && task.deadline < Date.now()) interrupt(tabId);
      if (tasks.has(tabId)) { respond({ error: 'A task is already running.' }); return; }
      void ordered(() => replace(tabId));
      task = begin(request, scope, tab.incognito);
    } else {
      if (!task || task.start.taskId !== request.taskId || task.scope.documentKey !== scope.documentKey) {
        respond({ error: 'Task interrupted. Check the page before starting again.' });
        return;
      }
      if (request.type === 'agent-quiet') {
        task.start = { ...task.start, voice: undefined };
        respond({ text: 'Typing.' });
        return;
      }
      if (request.type === 'agent-stop') {
        task.stopped = true;
        void cancel(task, 'stopped').then(() => respond({ text: 'Stopped.' }));
        return true;
      }
      if (task.pending?.turn !== request.turn) { respond({ error: 'Expired step.' }); return; }
      if (reviewing(task) && (!tab.active || task.scope.windowId !== scope.windowId || task.scope.url !== scope.url)) {
        interrupt(tabId);
        respond({ error: 'Approval expired. Review the active page before trying again.' });
        return;
      }
      pending = task.pending;
      task.pending = undefined;
    }
    const active = task;
    active.waiter = { key: request.documentKey, respond };
    void recovered.then(async () => {
      if (request.type === 'agent-start' && request.reconnect) {
        const here = await ping(tabId);
        if (!tab.active || !here || here === 'busy' || here.documentKey !== request.documentKey ||
            here.url !== request.pageUrl || !await canRestart(tabId, request.taskId, request.documentKey)) {
          await cancel(active, 'reconnect refused');
          return deliver(active, { error: 'The worker disconnected after planning. Check for changes before retrying.' });
        }
        trace('task.reconnected', { tab: tabId });
      }
      await run(active, pending, request.type === 'agent-next' ? request.answer : undefined);
    });
    return true;
  });
}
