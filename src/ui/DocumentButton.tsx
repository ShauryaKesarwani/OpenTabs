import { useState } from 'react';
import { openLibrary } from '../browser/attachment';

export function DocumentButton() {
  const [failed, setFailed] = useState(false);
  return <div>
    <button type="button" className="chat-button" onClick={(event) => {
      if (!event.nativeEvent.isTrusted) return;
      setFailed(false);
      void openLibrary().catch(() => setFailed(true));
    }}>Add files / Documents</button>
    {failed && <p role="alert">Could not open Documents. Try Settings in a regular window.</p>}
  </div>;
}
