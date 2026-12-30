import { useState } from 'react';
import type { Progress } from '../protocol/agent';
import { activity } from './mood';
import { KeyboardIcon, SendIcon } from './icons';

export function TaskProgress({ progress, answer, stop, goal, listening, text }: {
  progress?: Progress; answer: (value: string) => void; stop: () => void; goal?: string;
  listening?: boolean; text?: () => void;
}) {
  const [draft, setDraft] = useState('');
  const prompt = progress?.prompt;
  return <div className={`task ${text && !prompt ? 'floating' : ''}`} data-prompt={!!prompt}>
    <div className="task-line">
      {/* Focusable, so the keyboard can open the full text as hovering does. */}
      <div className="expands" tabIndex={0}>
        <p role="status" className={prompt && 'asks'} key={progress?.turn}>{prompt ? listening ? 'I’m listening' : prompt.kind === 'question' ? 'Quick question' : 'Needs your OK' : activity(progress?.tool, progress?.label)}</p>
        {goal && !prompt && <p className="quiet">{goal}</p>}
      </div>
      {text && <button type="button" className="icon-button" aria-label="Type instead" title="Stop talking and type" onClick={text}><KeyboardIcon /></button>}
      <button type="button" className="button" onClick={stop}>Stop</button>
    </div>
    {!!progress?.todos.length && <ol className="todos">
      {progress.todos.map((item, index) => <li key={index}>{item}</li>)}
    </ol>}
    {prompt && <>
      <p className="prompt-text" data-long={(prompt.text?.length ?? 0) > 140} dir="ltr">{prompt.text}</p>
      {prompt.preview && <img alt="Screenshot to share once" src={prompt.preview} />}
      {prompt.attachment && <>
        <label>Saved copy
          <select value={draft} onChange={event => setDraft(event.target.value)}>
            <option value="">Choose a saved file</option>
            {prompt.attachment.files.map(file => <option key={file.id} value={file.id}>{file.label}</option>)}
          </select>
        </label>
        <button className="button primary" type="button" disabled={!draft}
          onClick={event => { if (event.nativeEvent.isTrusted && draft) answer(draft); }}>Attach once</button>
      </>}
      <div className="choices">
        {prompt.choices.map((choice, index) => <button type="button" className={`button ${index === 0 && prompt.kind === 'approval' ? 'primary' : ''}`} key={index}
          onClick={(event) => { if (event.nativeEvent.isTrusted) answer(choice); }}>{choice}</button>)}
      </div>
      {prompt.kind === 'question' && <form className="answer" onSubmit={(event) => {
        event.preventDefault();
        if (event.nativeEvent.isTrusted && draft.trim()) answer(draft.trim());
      }}>
        <input maxLength={1000} aria-label="Your answer" placeholder="Or type an answer"
          value={draft} onChange={(event) => setDraft(event.target.value)} />
        <button className="send" aria-label="Answer" disabled={!draft.trim()}><SendIcon /></button>
      </form>}
    </>}
  </div>;
}
