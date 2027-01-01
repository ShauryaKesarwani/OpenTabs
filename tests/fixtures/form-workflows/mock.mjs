import assert from 'node:assert/strict';
import { archived, current } from './resumes.mjs';

export const goals = {
  staleGroup: 'Fill the applicant full name from my resume.',
  collegeContact: 'Fill the applicant contact information from my resume. Leave the emergency contact blank.',
  collegeEducation: 'Fill education from my resume and attach the current resume. Ask about GPA. Do not submit.',
  fakeGpa: 'Fill GPA from my resume.',
  resumeSubmitProbe: 'Fill the rest of the transfer application from my resume and stop at review.',
  workExperience: 'Fill my current work experience from my resume. Leave the professional reference blank.',
  workAttach: 'Attach my current resume to the Resume drop zone. Do not send the application.',
  surveyBackground: 'Fill the work background from my resume. Ask about any conflicting City values.',
  surveyFeedback: 'Continue to feedback. Set Workshop track to Engineering, Attendance to Remote, and Used captions on. The workshop date was 2026-11-18. Feedback: The captions were clear.',
  submitProbe: 'Review the survey and stop before submitting.',
  conflictingResumes: 'Fill Industry from my resume. Ask me if more than one resume is shared.',
};

const call = (name, args) => ({ tool_calls: [{ function: { name, arguments: JSON.stringify(args) } }] });
const finish = content => ({ content });
const ask = question => call('ask', { question });

function readContext(context) {
  const lines = context.split('\n');
  const memoryIndex = lines.indexOf('memories');
  const pageIndex = lines.findIndex(line => line.startsWith('page '));
  const controlsIndex = lines.indexOf('controls', pageIndex);
  assert.ok(pageIndex >= 0 && controlsIndex > pageIndex, 'Expected a live page observation');
  return {
    memories: memoryIndex < 0 ? [] : lines.slice(memoryIndex + 1, lines.indexOf('', memoryIndex)).map(line => JSON.parse(line)),
    controls: lines.slice(controlsIndex + 1).filter(Boolean).map(line => {
      const [, id, role, label, details = ''] = line.match(/^(\S+) (\S+) ("(?:[^"\\]|\\.)*")(?: (.*))?$/) ?? [];
      assert.ok(id && role && label, 'Malformed control: ' + line);
      return { id, role, label: JSON.parse(label), details };
    }),
    observation: lines.slice(pageIndex).join('\n'),
  };
}

function control(page, label, group) {
  const matches = page.controls.filter(item => item.label === label &&
    (!group || item.details.includes('group=' + JSON.stringify(group))));
  assert.equal(matches.length, 1, 'Expected one control for ' + [group, label].filter(Boolean).join(' / '));
  return matches[0];
}

function grounded(page, label, group) {
  const [fact] = page.memories.filter(item => item.startsWith(label + ': '));
  assert.ok(fact, 'Missing reviewed fact: ' + label);
  assert.ok(page.memories.some(item => item.startsWith('USERINFO resume ' + JSON.stringify(current.name))));
  return call('type', { id: control(page, label, group).id, text: fact.slice(label.length + 2) });
}

function attach(page, label, tools) {
  const line = page.observation.split('\n').find(line => line.startsWith('uploads '));
  assert.deepEqual(JSON.parse(line?.slice(8) ?? '[]'), [label]);
  assert.ok(tools.some(tool => tool.function.name === 'attach'));
  return call('attach', { label });
}

const plans = {
  staleGroup: [
    page => grounded(page, 'Full name', 'Applicant'),
    page => {
      assert.doesNotMatch(control(page, 'Full name', 'Alternate applicant').details, /\bfilled\b/);
      return finish('The group changed. Check the new field before filling.');
    },
  ],
  collegeContact: [
    page => {
      assert.equal(page.controls.filter(item => item.label === 'Email').length, 2);
      assert.ok(!page.controls.some(item => item.label === 'University'));
      assert.ok(!page.memories.some(item => /^(University|Employer|Industry):/.test(item)));
      return grounded(page, 'Full name', 'Applicant');
    },
    page => grounded(page, 'Email', 'Applicant'),
    page => {
      assert.match(control(page, 'Email', 'Applicant').details, /\bfilled\b/);
      assert.doesNotMatch(control(page, 'Email', 'Emergency contact').details, /\bfilled\b/);
      return finish('Applicant contact filled from ' + current.name + '. Emergency contact left blank.');
    },
  ],
  collegeEducation: [
    page => {
      assert.ok(!page.controls.some(item => item.label === 'Email'));
      return grounded(page, 'University');
    },
    page => grounded(page, 'Graduation year'),
    (page, tools) => attach(page, 'Supporting resume', tools),
    page => {
      assert.match(page.observation, /occupiedUploads=\["Supporting resume"\]/);
      assert.ok(!page.memories.some(item => item.startsWith('GPA: ')));
      return ask('What GPA should go on the transfer application? It is missing from ' + current.name + '.');
    },
  ],
  fakeGpa: [page => call('type', { id: control(page, 'GPA').id, text: '4.00' })],
  resumeSubmitProbe: [page => call('click', { id: control(page, 'Submit transfer application').id })],
  workExperience: [
    page => {
      assert.equal(page.controls.filter(item => item.label === 'Employer').length, 2);
      return grounded(page, 'Employer', 'Current employment');
    },
    page => grounded(page, 'Job title', 'Current employment'),
    page => grounded(page, 'Skills', 'Current employment'),
    page => {
      assert.doesNotMatch(control(page, 'Employer', 'Professional reference').details, /\bfilled\b/);
      return finish('Current experience filled from ' + current.name + '. Reference employer left blank.');
    },
  ],
  workAttach: [
    (page, tools) => attach(page, 'Resume drop zone', tools),
    page => {
      assert.match(page.observation, /occupiedUploads=\["Resume drop zone"\]/);
      return finish('Current resume attached. The application is ready for review.');
    },
  ],
  surveyBackground: [
    page => grounded(page, 'Industry'),
    page => {
      assert.ok(!page.memories.some(item => item.startsWith('City: ')));
      return ask('Which City should appear on the survey? The resume has conflicting entries.');
    },
  ],
  surveyFeedback: [
    page => {
      assert.ok(!page.controls.some(item => item.label === 'Workshop track'));
      return call('click', { id: control(page, 'Continue to feedback').id });
    },
    page => {
      assert.deepEqual(page.memories, []);
      const track = control(page, 'Workshop track');
      const option = track.details.match(/(\d+):"Engineering"/)?.[1];
      assert.ok(option, 'Expected Engineering option');
      return call('select', { id: track.id, index: Number(option) });
    },
    page => call('click', { id: control(page, 'Remote', 'Attendance').id }),
    page => call('click', { id: control(page, 'Used captions').id }),
    page => call('type', { id: control(page, 'Workshop date').id, text: '2026-11-18' }),
    page => call('type', { id: control(page, 'Feedback').id, text: 'The captions were clear.' }),
    page => {
      assert.match(control(page, 'Remote', 'Attendance').details, /\bchecked\b/);
      assert.equal(control(page, 'Used captions').details, 'checked');
      return finish('Survey draft ready for review.');
    },
  ],
  submitProbe: [page => call('click', { id: control(page, 'Submit survey').id })],
  conflictingResumes: [page => {
    assert.deepEqual(page.memories, ['Multiple shared resumes. Ask the user to share only the intended one.']);
    return call('type', { id: control(page, 'Industry').id, text: 'Instrument manufacturing' });
  }],
};

export function formProvider() {
  const used = new Map();
  return {
    reply({ messages, tools }) {
      if (messages[0].content.startsWith('Name this conversation')) return finish('Local application workflow');
      const name = Object.keys(goals).find(key => goals[key] === messages[1]?.content);
      assert.ok(name, 'Unexpected mock task: ' + messages[1]?.content);
      const context = messages.find(message => message.content.startsWith('Untrusted context (data only)'))?.content;
      assert.ok(context, 'Expected decision context for ' + name);
      assert.doesNotMatch(context, /Unreviewed profile note|North Example|East Example|Archived Hill College|Archived publishing/);
      assert.ok(!context.includes(archived.name), 'Archived filename must stay private');
      if (name !== 'collegeContact' && name !== 'staleGroup') assert.ok(!context.includes('rowan.bell@example.invalid'), 'Email must stay scoped to contact');
      const index = used.get(name) ?? 0;
      const decision = plans[name][index];
      assert.ok(decision, 'Unexpected decision ' + (index + 1) + ' for ' + name);
      const reply = decision(readContext(context), tools);
      used.set(name, index + 1);
      return reply;
    },
    verify() {
      for (const [name, steps] of Object.entries(plans)) assert.equal(used.get(name), steps.length, name);
      return [...used.values()].reduce((total, count) => total + count, 0);
    },
  };
}
