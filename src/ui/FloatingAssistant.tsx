import { useId, useState } from 'react';

export function FloatingAssistant() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const headingId = useId();

  return (
    <div className="assistant" onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    }}>
      <section className="panel" id={panelId} aria-labelledby={headingId} hidden={!open}>
        <h2 id={headingId}>OpenTabs</h2>
        <p>The assistant is attached to this test page.</p>
      </section>
      <button
        className="character"
        type="button"
        aria-label={open ? 'Close OpenTabs panel' : 'Open OpenTabs panel'}
        aria-controls={panelId}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="face" aria-hidden="true" />
      </button>
    </div>
  );
}
