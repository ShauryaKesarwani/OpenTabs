import { useEffect, useState } from 'react';
import { profileFacts } from '../../src/documents/profile';
import { saveDocument, type DocumentInfo } from '../../src/documents';
import { extractText, validateFile } from '../../src/memory/extract';

export interface Selection {
  file: File;
  handle?: FileSystemFileHandle;
}

export function fileDetails(file: Pick<File, 'type' | 'size' | 'name'>) {
  const type = file.type || file.name.split('.').pop()?.toUpperCase();
  return `${type} · ${file.size.toLocaleString()} bytes`;
}

interface PreviewProps {
  selection: Selection;
  remaining: number;
  onFinish: (saved: boolean) => void;
  onCancel: () => void;
}

export function DocumentPreview({ selection: { file, handle }, remaining, onFinish, onCancel }: PreviewProps) {
  const [resume, setResume] = useState(false);
  const [valid, setValid] = useState(false);
  const [image, setImage] = useState('');
  const [mode, setMode] = useState<DocumentInfo['mode']>();
  const [location, setLocation] = useState('');
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canExtract = /\.(pdf|txt|md)$/i.test(file.name);

  useEffect(() => {
    let active = true;
    let url = '';
    void validateFile(file).then(() => {
      if (!active) return;
      if (/\.(png|jpe?g|webp)$/i.test(file.name)) {
        url = URL.createObjectURL(file);
        setImage(url);
      }
      setValid(true);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Cannot read this file.');
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  async function readText() {
    setReading(true);
    setError('');
    try {
      setText(await extractText(file));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Text extraction failed.');
    } finally {
      setReading(false);
    }
  }

  async function save() {
    if (!mode || !valid || (mode === 'text' && !text)) return;
    setSaving(true);
    setError('');
    try {
      await saveDocument(file, {
        mode, resume: resume && !!text, text: mode === 'reference' ? '' : text,
        ...(mode === 'reference' && handle && { handle }),
        ...(mode === 'reference' && location.trim() && { location: location.trim() }),
      });
      onFinish(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this document.');
      setSaving(false);
    }
  }

  return (
    <fieldset className="min-w-0 space-y-2 text-sm" disabled={saving}>
      <legend className="px-1 font-semibold">Preview {remaining > 1 && `(${remaining} pending)`}</legend>
      <p className="wrap-anywhere"><bdi className="font-semibold">{file.name}</bdi><br />{fileDetails(file)}</p>
      {image && <img src={image} className="max-h-48 max-w-full" alt={`Preview of ${file.name}`} />}
      {!valid && !error && <p role="status">Checking file…</p>}
      {valid && <fieldset disabled={reading} className="grid min-w-0 gap-2">
        <legend className="mb-1 font-medium">What should OpenTabs keep?</legend>
        <label><input type="radio" name="storage" checked={mode === 'copy'}
          onChange={() => {
            setMode('copy');
            setError('');
          }} /> A copy in this browser</label>
        <label><input type="radio" name="storage" checked={mode === 'reference'}
          onChange={() => {
            setMode('reference');
            setText('');
            setError('');
          }} /> A reference (local metadata only)</label>
        {mode === 'reference' && <div className="space-y-2 pl-5">
          <p>{handle ? 'OpenTabs will save a file link. Your browser may ask for access again.'
            : 'No file link is available. Reselect the original to verify it later.'}</p>
          <label className="grid gap-1">Local location note (optional)
            <input className="min-w-0" value={location}
              placeholder="e.g. Documents / Travel" onChange={(event) => setLocation(event.currentTarget.value)} />
          </label>
        </div>}
        {canExtract && <>
          <label><input type="radio" name="storage" checked={mode === 'text'}
            onChange={() => {
              setMode('text');
              if (!text) void readText();
            }} /> Extracted text only</label>
          {mode === 'copy' && <label className="pt-2">
            <input type="checkbox" checked={!!text || reading}
              onChange={(event) => event.currentTarget.checked ? void readText() : setText('')} />
            {' '}Extract and keep text for search
          </label>}
          {mode === 'text' && !text && !reading &&
            <button className="justify-self-start underline" onClick={() => void readText()}>Retry extraction</button>}
          {reading && <p role="status">Extracting text locally…</p>}
          {text && profileFacts(text).length > 0 && <label className="block">
            <input type="checkbox" checked={resume} onChange={event => setResume(event.currentTarget.checked)} />
            {' '}This is my resume. Save these reviewed USERINFO fields with the document.
            Only matching fields and the source summary can be shared after I enable sharing.
            <span className="block">{profileFacts(text).map(f => f.field + ' — ' + f.value).join(' · ')}</span>
          </label>}
          {text && <label className="grid gap-1">Text to save
            <textarea readOnly rows={6} className="min-w-0" value={text} />
          </label>}
        </>}
      </fieldset>}
      {error && <p role="alert" className="wrap-anywhere">{error}</p>}
      <div className="flex flex-wrap items-center gap-4">
        {valid && <button className="primary"
          disabled={!mode || reading || (mode === 'text' && !text)} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save document'}
        </button>}
        {remaining > 1 && <button className="underline" onClick={() => onFinish(false)}>Skip file</button>}
        <button className="underline" onClick={onCancel}>{remaining > 1 ? 'Cancel all' : 'Cancel'}</button>
      </div>
    </fieldset>
  );
}
