import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getAssistantVisibility, setAssistantVisibility } from '../../src/settings/assistant-visibility';
import { ProviderSettingsForm } from './ProviderSettingsForm';
import { AssistantSettings } from './AssistantSettings';
import { ThemeSettings } from './ThemeSettings';
import { SkillSettings } from './SkillSettings';
import { MemorySettings } from './MemorySettings';
import { DocumentSettings } from './DocumentSettings';
import { OnboardingGuide } from './OnboardingGuide';
import { Grant } from './Grant';
import type { Access } from '../../src/settings/browser-context';
import { Permissions } from '../popup/Permissions';
import { Reminders } from './Reminders';
import { themePage } from '../../src/settings/theme';
import './style.css';

const sections = {
  onboarding: 'Setup guide', providers: 'Providers', stt: 'Voice', appearance: 'Appearance', assistant: 'Assistant',
  skills: 'Skills', memory: 'Memories', documents: 'Documents', general: 'General',
};

function Settings() {
  const [active, setActive] = useState('onboarding');
  const [visible, setVisible] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('Loading settings…');

  useEffect(() => {
    const scrollToSection = () => {
      const id = location.hash.slice(1).split('/')[0];
      const target = id && document.getElementById(id);
      if (!target) return;
      target.scrollIntoView({ behavior: 'instant' });
      setActive(['memories', 'import-preferences'].includes(id) ? 'memory' : id === 'site-access' ? 'general' : id);
    };
    const update = () => {
      const current = Object.keys(sections).filter(id => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 130);
      setActive(window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1 ? 'general' : current.at(-1) ?? 'onboarding');
    };
    scrollToSection();
    window.addEventListener('hashchange', scrollToSection);
    window.addEventListener('scroll', update, { passive: true });
    void getAssistantVisibility().then((value) => {
      setVisible(value);
      setStatus('');
    }).catch(() => setStatus('Could not load settings. Reload this tab to try again.'));
    return () => {
      window.removeEventListener('hashchange', scrollToSection);
      window.removeEventListener('scroll', update);
    };
  }, []);

  async function save(nextValue: boolean) {
    setSaving(true);
    setStatus('Saving…');
    try {
      await setAssistantVisibility(nextValue);
      setVisible(nextValue);
      setStatus('Saved. Refresh the test page to apply.');
    } catch {
      setStatus('Could not save the setting. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="settings-layout">
      <aside>
        <div className="brand"><img src="/icons/blob-48.png" width="36" height="36" alt="" />OpenTabs</div>
        <nav aria-label="Settings">
          {Object.entries(sections)
            .map(([id, label]) => <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}
              onClick={() => setActive(id)}>{label}</a>)}
        </nav>
      </aside>
      <main>
        <h1>Settings</h1>
        <OnboardingGuide />
        <div id="providers"><ProviderSettingsForm /></div>
        <div id="appearance"><ThemeSettings /></div>
        <div id="assistant"><AssistantSettings /></div>
        <div id="skills"><SkillSettings /></div>
        <div id="memory"><div id="memories"><MemorySettings /></div></div>
        <div id="documents"><DocumentSettings /></div>
        <section id="general">
          <h2>General</h2>
          <div id="site-access"><Permissions openAfterGrant={false} /></div>
          <Reminders />
          <label className="check">
            <input type="checkbox" checked={visible === true} disabled={visible === null || saving}
              onChange={(event) => void save(event.currentTarget.checked)} />
            Show the floating character on the test page
          </label>
          <p role="status">{status}</p>
        </section>
      </main>
    </div>
  );
}

themePage();
const root = document.getElementById('root');
if (!root) {
  throw new Error('OpenTabs settings root is missing.');
}
const [, kind, site] = /^#grant-(page|tabs|sites|screen)(?:\/(.+))?$/.exec(location.hash) ?? [];
const origin = site && decodeURIComponent(site);
createRoot(root).render(kind
  ? <Grant kind={kind as Access} site={origin && /^https?:/.test(origin) && URL.canParse(origin) ? origin : undefined} /> : <Settings />);
