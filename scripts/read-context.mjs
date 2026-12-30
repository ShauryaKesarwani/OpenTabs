// Turns the compact text a model receives back into an object, for scripted models in tests.
const value = String.raw`"(?:[^"\\]|\\.)*"`;

export function readContext(body) {
  const message = body.messages.find(m => typeof m.content === 'string' && m.content.startsWith('Untrusted context'));
  const text = message?.content ?? '';
  const steps = /^steps so far\n([\s\S]*?)(?:\n\n|$)/m.exec(text)?.[1].split('\n') ?? [];
  const start = text.search(/^page "/m);
  if (start < 0) return { steps, text };
  const block = text.slice(start);
  const [, address, title] = new RegExp(`^page (${value}) title (${value})`).exec(block);
  const page = { address: JSON.parse(address), title: JSON.parse(title), text: '', elements: [], state: /^state (.*)$/m.exec(block)?.[1] ?? '' };
  const visible = new RegExp(`^text (${value})$`, 'm').exec(block);
  if (visible) page.text = JSON.parse(visible[1]);
  for (const line of block.split('\ncontrols\n')[1]?.split('\n') ?? []) {
    const [, id, role, label, details] = new RegExp(`^(\\S+) (\\S+) (${value}) ?(.*)$`).exec(line);
    page.elements.push({ id, role, label: JSON.parse(label), details });
  }
  return { steps, text, page };
}
