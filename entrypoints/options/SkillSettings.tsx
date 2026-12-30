import { useEffect, useState } from 'react';
import { getInstructions, getSkills, maxInstructions, saveInstructions, saveSkills } from '../../src/skills';
import { formatSkill, maxSkills, parseSites, parseSkill, type Skill } from '../../src/skills/format';

const blank = { name: '', description: '', sites: [], instructions: '' };

function SkillEditor({ value, save, cancel }: { value: Omit<Skill, 'id' | 'enabled'>; save: (value: Omit<Skill, 'id' | 'enabled'>) => void; cancel: () => void }) {
  const [draft, setDraft] = useState(value);
  const [sites, setSites] = useState(value.sites.join(', '));
  return <form className="skill-editor" onSubmit={event => { event.preventDefault(); save({ name: draft.name, description: draft.description, instructions: draft.instructions, sites: parseSites(sites) }); }}>
    <label>Name<input required maxLength={60} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
    <label>When to use it<input maxLength={300} placeholder="Order groceries, compare supermarket prices" value={draft.description}
      onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>
    <label>Sites (optional)<input placeholder="example.com, shop.example.com/cart" value={sites} onChange={event => setSites(event.target.value)} /></label>
    <label>Instructions<textarea required rows={7} maxLength={4000} value={draft.instructions}
      onChange={event => setDraft({ ...draft, instructions: event.target.value })} /></label>
    <div className="row"><button className="primary">Save skill</button><button type="button" onClick={cancel}>Cancel</button></div>
  </form>;
}

export function SkillSettings() {
  const [instructions, setInstructions] = useState('');
  const [skills, setSkills] = useState<Skill[]>([]);
  // An index edits that skill, -1 adds one.
  const [editing, setEditing] = useState<{ index: number; value: Omit<Skill, 'id' | 'enabled'> }>();
  const [status, setStatus] = useState('');

  useEffect(() => {
    void Promise.all([getInstructions(), getSkills()]).then(([text, list]) => { setInstructions(text); setSkills(list); },
      () => setStatus('Could not load skills. Reload this tab.'));
  }, []);

  async function store(next: Skill[], message = '') {
    try {
      await saveSkills(next);
      setSkills(next);
      setEditing(undefined);
      setStatus(message);
    } catch { setStatus('Could not save this skill. Check that every field is filled in.'); }
  }

  async function read(file?: File) {
    if (!file) return;
    try {
      if (file.size > 20_000) throw Error();
      // Shown in the editor first. Nothing is active before Save.
      setEditing({ index: -1, value: parseSkill(await file.text()) });
      setStatus('Read it before you save. A skill guides OpenTabs on your behalf.');
    } catch { setStatus('This file is not a usable skill. It needs instructions of up to 4,000 characters.'); }
  }

  function download(item: Skill) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([formatSkill(item)], { type: 'text/markdown' }));
    link.download = `${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'skill'}.SKILL.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return <section aria-labelledby="skills-heading">
    <h2 id="skills-heading">Instructions and skills</h2>
    <label className="stack">Custom instructions
      <textarea rows={4} maxLength={maxInstructions} value={instructions} placeholder="Keep answers short. Show prices in rupees. Prefer official sites."
        onChange={event => setInstructions(event.target.value)}
        onBlur={() => void saveInstructions(instructions).then(() => setStatus('Instructions saved.'), () => setStatus('Could not save the instructions.'))} />
    </label>
    <p>Sent to your chat provider with every request.</p>
    <h3>Skills</h3>
    <p>A skill teaches OpenTabs one kind of job or one site. It joins a request when you are on its site or ask for what it does. Skills cannot approve actions.</p>
    <ul className="skills">{skills.map((item, index) => editing?.index === index ? <li key={item.id}>
      <SkillEditor value={editing.value} cancel={() => setEditing(undefined)}
        save={value => void store(skills.map((other, i) => i === index ? { ...other, ...value } : other), 'Skill saved.')} />
    </li> : <li key={item.id}>
      <label className="check"><input type="checkbox" checked={item.enabled} aria-label={`Use ${item.name}`}
        onChange={event => void store(skills.map((other, i) => i === index ? { ...other, enabled: event.target.checked } : other))} />
        <span><strong>{item.name}</strong><small>{item.description || item.sites.join(', ')}</small></span></label>
      <button type="button" className="text" onClick={() => setEditing({ index, value: item })}>Edit</button>
      <button type="button" className="text" onClick={() => download(item)}>Export</button>
      <button type="button" className="text" onClick={() => void store(skills.filter((_, i) => i !== index), `${item.name} deleted.`)}>Delete</button>
    </li>)}</ul>
    {editing?.index === -1 ? <SkillEditor value={editing.value} cancel={() => setEditing(undefined)}
      save={value => void store([...skills, { ...value, id: crypto.randomUUID(), enabled: true }], 'Skill added.')} />
      : <div className="row">
        <button type="button" disabled={skills.length >= maxSkills} onClick={() => { setStatus(''); setEditing({ index: -1, value: blank }); }}>New skill</button>
        <label className="file-button">Import SKILL.md<input type="file" accept=".md,text/markdown,text/plain" disabled={skills.length >= maxSkills}
          onChange={event => { void read(event.target.files?.[0]); event.target.value = ''; }} /></label>
      </div>}
    {status && <p role="status">{status}</p>}
  </section>;
}
