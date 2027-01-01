// Runs in the built extension's content-script world, which supplies the actual tab and document sender.
(async () => {
  const { origin, goals, current, archived } = formFixture;
  if (location.origin !== origin) return;
  const send = message => (globalThis.browser ?? chrome).runtime.sendMessage(message);
  const path = location.pathname;
  const report = payload => fetch(origin + '/report' + path, {
    method: 'POST', body: JSON.stringify(payload),
  });

  function equal(actual, expected, message) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw Error(message + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
    }
  }
  function includes(text, fragment, message) {
    if (!text?.includes(fragment)) throw Error(message + ': ' + JSON.stringify(text));
  }
  const form = document.querySelector('form');
  const field = name => form.elements.namedItem(name);
  function expectValues(values) {
    for (const [name, value] of Object.entries(values)) equal(field(name).value, value, name);
  }
  function noSubmit() {
    equal(form.dataset.submits, '0', 'Submit events');
    equal(form.dataset.submitClicks, '0', 'Final submit clicks');
  }
  function next(stage) {
    form.querySelector(`[data-next="${stage}"]`).click();
    equal(form.querySelector('section:not([hidden])').dataset.step, stage, 'Current stage');
    noSubmit();
  }

  try {
    const { documentKey } = await send({ kind: 'form-fixture-ping' });
    async function task(goal) {
      const scope = { taskId: crypto.randomUUID(), documentKey, pageUrl: location.href };
      const first = await send({
        type: 'agent-start', ...scope, browserMode: true, baseUrl: origin + '/v1',
        model: 'local-fixture', chatId: crypto.randomUUID(), messages: [{ role: 'user', content: goal }],
      });
      return {
        first,
        answer: (reply, answer) => send({ type: 'agent-next', ...scope, turn: reply.turn, answer }),
        stop: () => send({ type: 'agent-stop', ...scope }),
      };
    }
    async function approvedEdit(task, reply, name, value, group) {
      equal(reply.prompt?.kind, 'approval', 'Field review for ' + name + ' ' + JSON.stringify(reply));
      includes(reply.prompt.text, origin, 'Review destination');
      includes(reply.prompt.text, value, 'Review value');
      if (group) includes(reply.prompt.text, group, 'Review field group');
      equal(field(name).value, '', 'Field before approval');
      const next = await task.answer(reply, 'Allow once');
      equal(field(name).value, value, 'Field after approval');
      noSubmit();
      return next;
    }
    async function attach(task, reply, name, label) {
      equal(reply.prompt?.kind, 'attachment', 'Attachment review ' + JSON.stringify(reply));
      includes(reply.prompt.text, origin, 'Attachment destination');
      includes(reply.prompt.text, label, 'Attachment field');
      const input = field(name);
      equal(input.files.length, 0, 'File list before approval');
      equal(input.dataset.received, undefined, 'Page saw no file before approval');
      const choices = reply.prompt.attachment.files;
      equal(choices.map(file => file.label.split(' · ')[0]).sort(),
        [archived.name, current.name].sort(), 'Private version chooser');
      const choice = choices.find(file => file.label.startsWith(current.name + ' · '));
      // The user selects the current version from the private chooser.
      const next = await task.answer(reply, choice.id);
      equal(input.files.length, 1, 'Exactly one file');
      for (let attempt = 0; attempt < 40 && !input.dataset.received; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      equal(JSON.parse(input.dataset.received), {
        name: current.name, type: 'text/plain', bytes: Array.from(new TextEncoder().encode(current.text)),
      }, 'Page received exact bytes via its own change handler');
      equal(form.dataset.drops, '0', 'The upload used the drop zone’s native input');
      noSubmit();
      return next;
    }
    async function question(task, reply, fragment) {
      equal(reply.prompt?.kind, 'question', 'Missing or ambiguous fact question');
      includes(reply.prompt.text, fragment, 'Question');
      equal((await task.stop()).text, 'Stopped.', 'User left gap unanswered');
    }

    if (path === '/college') {
      const stale = await task(goals.staleGroup);
      equal(stale.first.prompt?.kind, 'approval', 'Expected a review before changing the group');
      includes(stale.first.prompt.text, 'Applicant / Full name', 'Initial group review');
      const legend = form.querySelector('legend');
      legend.textContent = 'Alternate applicant';
      includes((await stale.answer(stale.first, 'Allow once')).text, 'group changed', 'Stale group returned to planning');
      expectValues({ 'applicant-name': '' });
      legend.textContent = 'Applicant';

      const contact = await task(goals.collegeContact);
      let reply = await approvedEdit(contact, contact.first, 'applicant-name', 'Rowan Bell', 'Applicant');
      reply = await approvedEdit(contact, reply, 'applicant-email', 'rowan.bell@example.invalid', 'Applicant');
      includes(reply.text, current.name, 'Evidence citation');
      expectValues({ 'emergency-email': '' });
      next('education');

      const education = await task(goals.collegeEducation);
      reply = await approvedEdit(education, education.first, 'university', 'Example Coast College');
      reply = await approvedEdit(education, reply, 'graduation-year', '2025');
      reply = await attach(education, reply, 'college-resume', 'Supporting resume');
      await question(education, reply, 'GPA');
      const invented = await task(goals.fakeGpa);
      includes(invented.first.error, 'Missing or conflicting resume evidence for GPA', 'Unsupported evidence blocked');
      expectValues({ 'applicant-name': 'Rowan Bell', 'emergency-email': '', gpa: '' });
      const submit = await task(goals.resumeSubmitProbe);
      includes(submit.first.error, 'Resume fill supports labeled text fields', 'Resume mode rejected submission');
    } else if (path === '/work') {
      const experience = await task(goals.workExperience);
      let reply = await approvedEdit(experience, experience.first, 'employer', 'Sample Instrument Lab', 'Current employment');
      reply = await approvedEdit(experience, reply, 'job-title', 'Test Technician', 'Current employment');
      reply = await approvedEdit(experience, reply, 'skills', 'Calibration, Python, and résumé review', 'Current employment');
      includes(reply.text, current.name, 'Evidence citation');
      expectValues({ 'reference-employer': '' });
      next('documents');

      const documents = await task(goals.workAttach);
      reply = await attach(documents, documents.first, 'work-resume', 'Resume drop zone');
      includes(reply.text, 'attached', 'Attachment completion');
    } else if (path === '/survey') {
      const background = await task(goals.surveyBackground);
      const reply = await approvedEdit(background, background.first, 'industry', 'Instrument manufacturing');
      await question(background, reply, 'City');
      expectValues({ city: '' });

      equal(await send({ kind: 'form-fixture-share-archive' }), true, 'Second resume shared');
      field('industry').value = '';
      const conflict = await task(goals.conflictingResumes);
      includes(conflict.first.error, 'Missing or conflicting resume evidence for Industry', 'Two shared sources blocked the write');
      expectValues({ industry: '', city: '' });

      const feedback = await task(goals.surveyFeedback);
      includes(feedback.first.text, 'draft ready', 'Ordinary controls filled');
      equal(form.querySelector('section:not([hidden])').dataset.step, 'feedback', 'Agent reached survey feedback');
      expectValues({ track: 'engineering', attendance: 'remote', 'workshop-date': '2026-11-18', feedback: 'The captions were clear.' });
      equal(field('captions').checked, true, 'Checkbox activated');
      const answers = JSON.parse(form.dataset.answers);
      for (const [name, value] of Object.entries({
        track: 'engineering', attendance: 'remote', captions: true, 'workshop-date': '2026-11-18', feedback: 'The captions were clear.',
      })) equal(answers[name], value, 'Page listener saw ' + name);

      const submit = await task(goals.submitProbe);
      equal(submit.first.prompt?.kind, 'approval', 'Out-of-scope submit requires review');
      includes(submit.first.prompt.text, origin, 'Submit destination');
      includes(submit.first.prompt.text, 'Submit survey', 'Submit action');
      noSubmit();
      includes((await submit.answer(submit.first, 'Decline')).text, 'Action declined', 'Rejected submission');
    }
    noSubmit();
    const response = await report({ passed: true });
    if (!response.ok) throw Error('Fixture result was rejected');
    const following = { '/college': '/work', '/work': '/survey' }[path];
    if (following) location.assign(origin + following);
  } catch (error) {
    await report({ error: String(error), stack: error.stack });
  }
})();
