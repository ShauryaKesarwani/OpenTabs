import { useId, useRef, useState } from 'react';
import { ChatPanel } from './ChatPanel';

export function FloatingAssistant({ openVersion, demo, view }: { openVersion: number; demo: boolean; view?: 'new' | 'history' }) {
  const [manualState, setManualState] = useState({ version: openVersion, open: openVersion > 0 });
  const open = manualState.version === openVersion ? manualState.open : true;
  const panelId = useId();
  const headingId = useId();
  const character = useRef<HTMLButtonElement>(null);

  function setOpen(value: boolean) {
    setManualState({ version: openVersion, open: value });
    if (!value) character.current?.focus();
  }

  return (
    <div className="assistant" onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    }}>
      <ChatPanel id={panelId} headingId={headingId} open={open} demo={demo} close={() => setOpen(false)}
        view={view} openVersion={openVersion} />
      <button ref={character} className="character" type="button"
        aria-label={open ? 'Close OpenTabs panel' : 'Open OpenTabs panel'}
        aria-controls={panelId} aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <span className="face" aria-hidden="true" />
      </button>
    </div>
  );
}
