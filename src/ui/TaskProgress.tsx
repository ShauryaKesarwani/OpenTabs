import { useState } from 'react';
import type { Progress } from '../protocol/agent';

export function TaskProgress({ progress, answer, stop }: {
  progress?: Progress; answer: (value: string) => void; stop: () => void;
}) {
  const [draft, setDraft] = useState('');
  const prompt = progress?.prompt;
  return <div className="grid gap-2 rounded-lg bg-slate-800 p-3">
    <div className="flex items-center justify-between">
      <p role="status">{progress?.status ?? 'Waiting for reply…'}</p>
      <button type="button" className="chat-button" onClick={stop}>Stop</button>
    </div>
    {!!progress?.todos.length && <ol className="list-inside list-decimal text-slate-200">
      {progress.todos.map((item, index) => <li key={index}>{item}</li>)}
    </ol>}
    {prompt && <>
      <strong>{prompt.kind === 'question' ? 'Question from model' : 'Review browser action'}</strong>
      <p className="max-h-40 overflow-auto whitespace-pre-wrap wrap-anywhere" dir="ltr">{prompt.text}</p>
      {prompt.preview && <img className="max-h-56 w-full object-contain" alt="Screenshot to share once" src={prompt.preview} />}
      {prompt.attachment && <>
        <label>Saved copy
          <select className="block w-full rounded bg-slate-950 p-2" value={draft}
            onChange={event => setDraft(event.target.value)}>
            <option value="">Choose a saved file</option>
            {prompt.attachment.files.map(file => <option key={file.id} value={file.id}>{file.label}</option>)}
          </select>
        </label>
        <button className="chat-button" type="button" disabled={!draft}
          onClick={event => { if (event.nativeEvent.isTrusted && draft) answer(draft); }}>Attach once</button>
      </>}
      <div className="flex flex-wrap gap-2">
        {prompt.choices.map((choice, index) => <button type="button" className="chat-button" key={index}
          onClick={(event) => { if (event.nativeEvent.isTrusted) answer(choice); }}>{choice}</button>)}
      </div>
      {prompt.kind === 'question' && <form className="grid gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (event.nativeEvent.isTrusted && draft.trim()) answer(draft.trim());
      }}>
        <input className="rounded border border-slate-500 p-2" maxLength={1000} aria-label="Your answer"
          value={draft} onChange={(event) => setDraft(event.target.value)} />
        <button className="chat-button" disabled={!draft.trim()}>Answer</button>
      </form>}
    </>}
  </div>;
}
