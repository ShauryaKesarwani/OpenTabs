import { browser } from 'wxt/browser';
import { attachmentRequest } from '../protocol/attachment';
import { newId } from '../ui/agent-client';

function describe(input: HTMLInputElement) {
  if (!input.isConnected || input.type !== 'file' || input.files?.length ||
      input.matches(':disabled,[webkitdirectory]') || input.closest('[hidden],[inert]') ||
      !input.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
  if (input.form && (!URL.canParse(input.form.action, location.href) ||
      new URL(input.form.action, location.href).origin !== location.origin)) return;
  const label = input.labels?.[0]?.innerText || input.ariaLabel;
  return label?.trim().slice(0, 120);
}

function snapshot() {
  const fields = Array.from(document.querySelectorAll<HTMLInputElement>('input[type=file]'))
    .flatMap((input) => {
      const label = describe(input);
      return label ? [{ input, label, form: input.form, action: input.form?.action }] : [];
    }).slice(0, 10);
  return { ticket: newId(), url: location.href, fields, expires: Date.now() + 300_000 };
}

let pending: ReturnType<typeof snapshot> | undefined;

export async function openLibrary() {
  let current: ReturnType<typeof snapshot> | undefined;
  // An incompatible page widget must not block access to the local library.
  try { current = snapshot(); } catch { current = undefined; }
  pending = current;
  const expire = () => {
    if (pending === current) pending = undefined;
    window.removeEventListener('pagehide', expire);
  };
  window.addEventListener('pagehide', expire, { once: true });
  window.setTimeout(expire, 300_000);
  const result = await browser.runtime.sendMessage(current?.fields.length
    ? { type: 'open-documents', ticket: current.ticket } : { type: 'open-documents' });
  if (result?.opened) return '';
  expire();
  if (result?.privateTab) return 'Documents are disabled in private tabs. Open a regular window.';
  if (!result) throw Error('No response');
  return 'Could not open Documents. Open Settings from the OpenTabs toolbar menu.';
}

// The extension options page is the only authority that can release a file.
export function handleAttachment(message: unknown) {
  const request = attachmentRequest.safeParse(message).data;
  const current = pending;
  if (!request || !current || request.ticket !== current.ticket ||
      current.url !== location.href || Date.now() > current.expires) return;
  if (request.type === 'attachment-targets') {
    return { origin: location.origin, labels: current.fields.map((field) => field.label) };
  }
  pending = undefined;
  const target = current.fields[request.index];
  if (!target || describe(target.input) !== target.label || target.input.form !== target.form ||
      target.input.form?.action !== target.action) return { attached: false };
  const file = new File([Uint8Array.fromBase64(request.bytes)], request.name, { type: request.mime });
  const transfer = new DataTransfer();
  transfer.items.add(file);
  target.input.files = transfer.files;
  target.input.dispatchEvent(new Event('input', { bubbles: true }));
  target.input.dispatchEvent(new Event('change', { bubbles: true }));
  return { attached: target.input.files.length === 1 && target.input.files[0]?.name === file.name &&
    target.input.files[0]?.size === file.size };
}
