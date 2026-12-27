import { useState } from 'react';
import { openLibrary } from '../browser/attachment';

export function DocumentButton() {
  const [error, setError] = useState('');
  return <div>
    <button type="button" className="chat-button" onClick={(event) => {
      if (!event.nativeEvent.isTrusted) return;
      setError('');
      void openLibrary().then(setError, () => setError('OpenTabs disconnected. Refresh this page and reopen the assistant.'));
    }}>Add files / Documents</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
