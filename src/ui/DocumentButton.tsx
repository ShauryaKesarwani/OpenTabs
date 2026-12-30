import { openLibrary } from '../browser/attachment';
import { FileIcon } from './icons';

export function DocumentButton({ onError }: { onError: (error: string) => void }) {
  return <button type="button" className="icon-button" aria-label="Add files / Documents" title="Files" onClick={(event) => {
    if (!event.nativeEvent.isTrusted) return;
    onError('');
    void openLibrary().then(onError, () => onError('OpenTabs disconnected. Refresh this page and reopen the assistant.'));
  }}><FileIcon /></button>;
}
