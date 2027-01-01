import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { demoFields } from '../../src/protocol/demo-form';
import {
  finishOnboardingStep, onboardingCursorKey, onboardingKeys, onboardingSteps, readOnboarding, type OnboardingStep,
} from '../../src/settings/onboarding';

const steps: Record<OnboardingStep, { label: string; title: string; description: string; links?: [string, string][] }> = {
  provider: {
    label: 'Provider', title: 'Connect a provider',
    description: 'Choose a chat service or enter a compatible API URL. The browser may ask OpenTabs to access that endpoint so it can look up models and send requests. OpenTabs stores keys in this browser profile and uses them to authenticate requests to their endpoints.',
    links: [['#providers', 'Open provider settings']],
  },
  assistant: {
    label: 'Voice and shortcut', title: 'Choose voice or chat and set your shortcut',
    description: 'Pick what opens first and keep right Ctrl or record a shortcut. Voice input uses a transcription model and asks for microphone access when you start listening.',
    links: [['#assistant', 'Set opening mode and shortcut'], ['#stt', 'Set up voice input']],
  },
  access: {
    label: 'Site access', title: 'Choose where OpenTabs can work',
    description: 'Use Open assistant from the toolbar on the current page. Optional site access enables the shortcut and lets tasks continue across sites. Tab access lets OpenTabs find open tabs by title and site.',
    links: [['#site-access', 'Review optional access']],
  },
  import: {
    label: 'Import', title: 'Bring preferences from another assistant',
    description: 'Ask ChatGPT or Claude for a summary of your preferences. Choose which lines to save and whether your chat provider can use them. You can also paste a summary for review.',
    links: [['#import-preferences', 'Open preference import']],
  },
  sample: {
    label: 'Sample', title: 'Try a sample task',
    description: 'Fill two practice fields with made-up details. This example stays on this page and works before you connect a provider.',
  },
  privacy: {
    label: 'Learning', title: 'Review privacy, learning and personality',
    description: 'OpenTabs learns recognized chat preferences on your device by default. Learned notes stay private until you share them. Review learning controls and choose how OpenTabs responds in memory settings.',
    links: [['#memory', 'Open memory settings']],
  },
  documents: {
    label: 'Documents', title: 'Choose how to keep documents',
    description: 'Review local storage choices before adding a file. You choose which documents can supply excerpts to your provider. Attaching a saved file requires a separate review of the site and field.',
    links: [['#documents', 'Open Documents']],
  },
};

function SampleTask() {
  const fields = useRef<HTMLFieldSetElement>(null);
  const [status, setStatus] = useState('');

  function fill() {
    const inputs = fields.current?.querySelectorAll('input');
    if (!inputs || inputs.length !== demoFields.length) return;
    demoFields.forEach(({ value }, index) => { inputs.item(index).value = value; });
    setStatus(demoFields.every(({ value }, index) => inputs.item(index).value === value)
      ? 'Both practice fields were filled and checked.' : 'Could not verify both practice fields.');
  }

  return <fieldset ref={fields} className="space-y-2" aria-label="Practice fields">
    {demoFields.map(({ id, label }) => <label key={id} className="grid gap-1">
      {label}
      <input type={id === 'demo-email' ? 'email' : 'text'} readOnly />
    </label>)}
    <button type="button" onClick={fill}>Fill sample form</button>
    <p role="status">{status}</p>
  </fieldset>;
}

export function OnboardingGuide() {
  const [saved, setSaved] = useState<Record<string, unknown>>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const progress = readOnboarding(saved ?? {});
  const { cursor } = progress;

  useEffect(() => {
    let mounted = true;
    let pendingUpdates: Record<string, unknown> | undefined = {};
    const changed: Parameters<typeof browser.storage.local.onChanged.addListener>[0] = (changes) => {
      const updates: Record<string, unknown> = {};
      for (const key of onboardingKeys) if (changes[key]) updates[key] = changes[key].newValue;
      if (!Object.keys(updates).length) return;
      if (pendingUpdates) Object.assign(pendingUpdates, updates);
      else setSaved(previous => ({ ...previous, ...updates }));
    };
    browser.storage.local.onChanged.addListener(changed);
    void browser.storage.local.get(onboardingKeys).then(initial => {
      if (!mounted) return;
      setSaved({ ...initial, ...pendingUpdates });
      pendingUpdates = undefined;
    }).catch(() => { if (mounted) setError('Could not load setup progress. Reload Settings to try again.'); });
    return () => {
      mounted = false;
      browser.storage.local.onChanged.removeListener(changed);
    };
  }, []);

  async function save(updates: Record<string, unknown>) {
    setSaving(true);
    setError('');
    try {
      await browser.storage.local.set(updates);
    } catch {
      setError('Could not save setup progress. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return <section id="onboarding" aria-labelledby="onboarding-heading" className="setup-guide space-y-3">
    <h2 id="onboarding-heading">Setup guide</h2>
    {saved && <>
      <p>Choose any step. Your progress is saved in this browser profile.</p>
      <ol className="row" aria-label="Setup steps">
        {onboardingSteps.map(step => <li key={step}>
          <button type="button" aria-current={cursor === step ? 'step' : undefined} disabled={saving}
            onClick={() => void save({ [onboardingCursorKey]: step })}>
            {steps[step].label}{progress.steps[step] && <> <small>{progress.steps[step]}</small></>}
          </button>
        </li>)}
      </ol>
      <div className="space-y-3">
        <h3 aria-live="polite">{cursor === 'summary' ? 'You reached the end of setup' : steps[cursor].title}</h3>
        {cursor === 'summary' ? <p>Reopen any step above to review it or return to a skipped step.</p> : <>
          <p>{steps[cursor].description}</p>
          {steps[cursor].links && <div className="row">
            {steps[cursor].links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          </div>}
          {cursor === 'sample' && <SampleTask />}
          <div className="row">
            <button type="button" className="primary" disabled={saving}
              onClick={() => void save(finishOnboardingStep(progress, cursor, 'reviewed'))}>Continue</button>
            <button type="button" disabled={saving}
              onClick={() => void save(finishOnboardingStep(progress, cursor, 'skipped'))}>Skip for now</button>
          </div>
        </>}
      </div>
    </>}
    {!saved && !error && <p role="status">Loading setup progress…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
