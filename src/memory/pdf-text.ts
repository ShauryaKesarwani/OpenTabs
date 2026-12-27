import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Keep PDF.js and its worker packaged in the extension; no remote fonts or renderers.
GlobalWorkerOptions.workerSrc = workerUrl;

export async function pdfText(file: File, limit: number) {
  const job = getDocument({
    data: await file.arrayBuffer(), useWorkerFetch: false, useWasm: false,
    disableFontFace: true, useSystemFonts: false, stopAtErrors: true,
  });
  const deadline = setTimeout(() => void job.destroy(), 30_000);
  try {
    const pdf = await job.promise;
    if (pdf.numPages > 100) throw Error('Choose a PDF with at most 100 pages for text extraction.');
    let text = '';
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : ' ');
        if (text.length > limit) throw Error('Extracted text exceeds 200,000 characters.');
      }
      text += '\n';
      page.cleanup();
    }
    return text;
  } finally {
    clearTimeout(deadline);
    await job.destroy();
  }
}
