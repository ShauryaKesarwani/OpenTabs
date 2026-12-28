import { browser } from 'wxt/browser';
import { agentRequest, type AgentReply, type AgentStart, type Progress } from '../protocol/agent';
import { agentProvider } from '../providers/agent';
import { getProviderSettings } from '../settings/provider';
import { canShareContext, ensureAccess } from '../settings/browser-context';
import { browserExecutor, StaleTarget, TaskError, type Scope } from '../browser/agent-executor';
import { remember, relevantMemories } from '../memory';
import { completedSteps, nextDecision, type Context, type Decision } from './loop';
import { checkpoint as save, recoverCheckpoints } from './checkpoint';
import { matches, resumedContext, type Continuation } from './continuation';
import { installHandoffs, ordered, peek, replace } from './handoffs';
import { follow } from '../browser/panel-session';
import { openPanel } from '../browser/open-panel';
import { recordChat } from './chats';

type Pending = Extract<Decision, { action: unknown }> & Progress;
type Task = {
  start: AgentStart;
  goal: string;
  scope: Scope;
  context: Context;
  abort: AbortController;
  pending?: Pending;
  todos: string[];
  deadline: number;
  privateTab: boolean;
  stopped?: boolean;
  refreshed?: boolean;
  timeout?: ReturnType<typeof setTimeout>;
};
const tasks = new Map<number, Task>();

function checkpoint(task: Task, state: string) {
  return save(task.scope.tabId, task.start.taskId, completedSteps(task.context), state);
}

function cancel(task: Task, reason: string) {
  clearTimeout(task.timeout);
  task.abort.abort();
  if (tasks.get(task.scope.tabId) !== task) return Promise.resolve();
  tasks.delete(task.scope.tabId);
  return checkpoint(task, reason);
}

async function advance(task: Task, pending?: Pending, answer?: string): Promise<AgentReply> {
  const { context, start, scope, abort } = task;
  const signal = abort.signal;
  if (Date.now() > task.deadline) throw new Error('Expired task');
  const settings = await getProviderSettings();
  signal.throwIfAborted();
  if (!settings || settings.baseUrl !== start.baseUrl || settings.model !== start.model) {
    throw new TaskError('Provider changed. Reopen the panel before continuing.');
  }
  if (!pending && !task.privateTab && !task.refreshed) await recordChat(start, scope.tabId);
  if (start.browserMode && !(pending ? await canShareContext() : await ensureAccess('page', signal))) {
    await cancel(task, 'no permission');
    return { error: 'Page sharing was not granted. No further actions were taken.' };
  }
  const executor = browserExecutor(scope, signal);
  if (pending) {
    if ((pending.prompt?.kind === 'approval' && answer === 'Decline') ||
        (pending.prompt?.kind === 'attachment' && answer === 'Decline')) {
      await cancel(task, 'declined');
      return { text: 'Action declined. Task stopped.' };
    }
    if (pending.prompt && !answer?.trim()) throw new Error('Missing answer');
    const { action, id } = pending;
    await checkpoint(task, `before:${action.tool}`);
    signal.throwIfAborted();
    if (action.tool === 'navigate' || action.tool === 'switch_tab' || action.tool === 'search') {
      return ordered(async () => {
        if (action.tool === 'switch_tab' && tasks.has(action.tabId)) throw new Error('Destination busy');
        const target = await executor.execute(action, pending.prompt, answer);
        // The initiating document may already have unloaded. Only a successful browser
        // dispatch can create a handoff; never replay an uncertain navigation.
        if (!target || !('tabId' in target) || typeof target.tabId !== 'number' ||
            !('url' in target) || typeof target.url !== 'string' || task.stopped) throw new Error('Stopped');
        if (!task.privateTab && (target.tabId === scope.tabId || !tasks.has(target.tabId))) {
          await follow(target.tabId, start.chatId);
          await replace(target.tabId, {
            auto: answer === 'Allow & continue',
            tabId: target.tabId, url: target.url, windowId: scope.windowId,
            arriving: action.tool !== 'switch_tab', action, id, taskId: crypto.randomUUID(),
            previousTools: [...(context.previousTools ?? []), ...context.steps.map(step => step.action.tool)],
            chatId: start.chatId, messages: start.messages, goal: task.goal,
            model: start.model, baseUrl: start.baseUrl,
            deadline: task.deadline, expires: Math.min(task.deadline, Date.now() + 120000),
          });
          if (task.stopped) await replace(target.tabId);
          // A tab with an already open panel may have checked before the handoff existed.
          else if (action.tool === 'switch_tab') void openPanel(target.tabId, undefined, target.url);
        }
        await cancel(task, 'navigation requested');
        return { transferred: !task.privateTab, text: task.privateTab ? 'Navigation requested. Task ended in private browsing.'
          : 'Continued in the destination tab. If the panel is hidden, open OpenTabs from the toolbar.' };
      });
    }
    const result = await executor.execute(action, pending.prompt, answer);
    signal.throwIfAborted();
    if (['click', 'type', 'select', 'attach', 'scroll', 'wait', 'read'].includes(action.tool)) {
      // Keep one live snapshot, not a sequence of expired element handles.
      context.observation = action.tool === 'read'
        ? { origin: new URL(scope.url).origin, currentPage: result }
        : await executor.observe();
    }
    context.steps.push({ action, id, result: action.tool === 'read' ? { refreshed: true } : result });
    if (action.tool === 'todos') task.todos = action.items;
    if (action.tool === 'ask' && answer) {
      start.messages = [...start.messages.slice(-13), { role: 'assistant', content: action.question }, { role: 'user', content: answer }];
      if (!task.privateTab) await recordChat(start, scope.tabId);
    }
  } else {
    await checkpoint(task, 'started');
    if (start.browserMode) context.observation = await executor.observe();
  }
  signal.throwIfAborted();
  await checkpoint(task, 'deciding');
  // A user can delete a source or revoke sharing while a tool waits for confirmation.
  const [current, memories, recentTabs] = await Promise.all([
    getProviderSettings(),
    task.privateTab ? [] : relevantMemories(task.goal),
    start.browserMode && !task.privateTab ? executor.recentTabs() : undefined,
  ]);
  context.recentTabs = recentTabs;
  context.memories = memories;
  if (!current || current.baseUrl !== settings.baseUrl || current.model !== settings.model ||
      current.apiKey !== settings.apiKey || (start.browserMode && !await canShareContext())) {
    throw new Error('Settings changed');
  }
  const decision = await nextDecision(context, agentProvider(settings), signal);
  if ('text' in decision) {
    await cancel(task, 'finished');
    return { ...decision, usage: context.usage };
  }
  if ((decision.action.tool === 'tabs' || decision.action.tool === 'switch_tab') &&
      !await ensureAccess('tabs', signal)) {
    await cancel(task, 'no permission');
    return { error: 'Tab lookup cancelled. Tab access was not granted.' };
  }
  if (decision.action.tool === 'attach' && task.privateTab) throw new TaskError('Documents are disabled in private tabs.');
  let prompt: Progress['prompt'];
  try {
    prompt = await executor.prompt(decision.action);
  } catch (error) {
    // Only refresh a failed description. Never retry an action after approval or dispatch.
    if (!(error instanceof StaleTarget) || task.refreshed) throw error;
    task.refreshed = true;
    context.steps.push({ ...decision, result: { executed: false, reason: 'Target changed. Use fresh IDs.' } });
    return advance(task);
  }
  signal.throwIfAborted();
  const progress = { turn: crypto.randomUUID(), prompt, todos: task.todos, usage: context.usage,
    status: `Step ${completedSteps(context) + 1} · ${decision.action.tool}` };
  task.pending = { ...decision, ...progress };
  await checkpoint(task, prompt ? 'awaiting user' : 'ready');
  return progress;
}

async function runTurn(task: Task, pending?: Pending, answer?: string): Promise<AgentReply> {
  const reply = await advance(task, pending, answer);
  if (task.privateTab || !('text' in reply) || reply.transferred) return reply;
  const saved = await recordChat(task.start, task.scope.tabId, reply.text).catch(() => undefined);
  if (!saved) reply.notice = 'Could not save the reply in History.';
  else if (saved.learned) reply.notice = 'New local preferences to review in Settings → Memories.';
  return reply;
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
    const deadline = item?.deadline ?? Date.now() + 240000;
    const task: Task = { start, scope, privateTab, abort: new AbortController(), todos: [], deadline,
      goal: item?.goal ?? start.messages.at(-1)!.content,
      context: item ? resumedContext(item)
        : { messages: start.messages, browserMode: start.browserMode, steps: [], memories: [] } };
    tasks.set(scope.tabId, task);
    task.timeout = setTimeout(() => {
      if (tasks.get(scope.tabId) === task) interrupt(scope.tabId);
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
  browser.tabs.onUpdated.addListener((id, change) => {
    if (change.status === 'loading' || change.url) interrupt(id);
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
      void remember(request.text).then(() => respond({ text: 'Saved locally in Settings.' }),
        () => respond({ error: 'Could not save this memory.' }));
      return true;
    }
    const tabId = tab.id;
    const scope = { tabId, windowId: tab.windowId, url: sender.url, documentId: sender.documentId,
      documentKey: request.documentKey };
    let task = tasks.get(tabId);
    let pending: Pending | undefined;
    if (request.type === 'agent-offer' || request.type === 'agent-resume' || request.type === 'agent-discard') {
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
          const { taskId, goal, expires, messages, chatId, auto, redirected } = item;
          return { offer: { taskId, goal, expires, messages, chatId, auto, redirected } };
        }
        if (tasks.has(tabId) || item.expires <= Date.now()) return unavailable;
        resumed = begin({ ...request, type: 'agent-start', browserMode: true,
          chatId: item.chatId, messages: item.messages }, scope, false, item);
        await replace(tabId);
        return resumed;
      }).then(result => 'abort' in result ? runTurn(result) : result).then(respond, error => {
        if (resumed && tasks.get(tabId) === resumed) interrupt(tabId);
        respond({ error: error instanceof TaskError ? error.message : 'Resume interrupted. Check the page and provider settings.' });
      });
      return true;
    }
    if (request.type === 'agent-start') {
      if (task && task.deadline < Date.now()) interrupt(tabId);
      if (tasks.has(tabId)) { respond({ error: 'A task is already running.' }); return; }
      void ordered(() => replace(tabId));
      task = begin(request, scope, tab.incognito);
    } else {
      if (!task || task.start.taskId !== request.taskId || task.scope.documentKey !== scope.documentKey ||
          task.scope.url !== scope.url || task.scope.documentId !== scope.documentId) {
        respond({ error: 'Task interrupted. Check the page before starting again.' });
        return;
      }
      if (request.type === 'agent-stop') {
        task.stopped = true;
        void cancel(task, 'stopped').then(() => respond({ text: 'Stopped.' }));
        return true;
      }
      if (task.pending?.turn !== request.turn) { respond({ error: 'Expired step.' }); return; }
      pending = task.pending;
      task.pending = undefined;
    }
    const active = task;
    void recovered.then(() => runTurn(active, pending, request.type === 'agent-next' ? request.answer : undefined)).then(respond, error => {
      if (tasks.get(tabId) === active) interrupt(tabId);
      respond({ error: error instanceof TaskError ? error.message : 'Task interrupted. Check the page, provider settings and tool support before retrying.' });
    });
    return true;
  });
}
