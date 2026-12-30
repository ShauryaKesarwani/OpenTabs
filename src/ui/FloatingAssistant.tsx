import { useId, useRef, useState } from 'react';
import { ChatPanel } from './ChatPanel';

export function FloatingAssistant({ hide, openVersion, demo, view, restored }: {
  hide: () => void; openVersion: number; demo: boolean; view?: 'new' | 'history'; restored: boolean;
}) {
  const [manualState, setManualState] = useState({ version: openVersion, open: openVersion > 0 });
  const open = manualState.version === openVersion ? manualState.open : true;
  const id = useId();
  const character = useRef<HTMLButtonElement>(null);

  function setOpen(value: boolean) {
    setManualState({ version: openVersion, open: value });
    if (!value) character.current?.focus({ preventScroll: true });
  }

  return <ChatPanel hide={hide} id={id} open={open} setOpen={setOpen} demo={demo} view={view} openVersion={openVersion}
    restored={restored} character={character} />;
}
