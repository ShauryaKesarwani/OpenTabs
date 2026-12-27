import { Readability } from '@mozilla/readability';

// Build a detached, text-only document from already filtered paragraphs.
// Never clone live markup, event handlers, hidden content or remote resources.
export function articleText(blocks: string[]) {
  const doc = document.implementation.createHTMLDocument('');
  for (const text of blocks.slice(0, 3000)) {
    const p = doc.createElement('p');
    p.textContent = text + '\n';
    doc.body.append(p);
  }
  const article = new Readability(doc, { serializer: node => node.textContent, disableJSONLD: true }).parse();
  return article?.textContent?.trim() || blocks.join(' ');
}
