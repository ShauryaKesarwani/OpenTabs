const limit = 200_000;
const signatures: Record<string, number[]> = {
  pdf: [37, 80, 68, 70, 45],
  png: [137, 80, 78, 71, 13, 10, 26, 10],
  jpg: [255, 216, 255],
  jpeg: [255, 216, 255],
  webp: [82, 73, 70, 70],
};

function extension(file: File) {
  return file.name.match(/\.([a-z]+)$/i)?.[1]?.toLowerCase() ?? '';
}

export async function validateFile(file: File): Promise<void> {
  if (!file.size || file.size > 20 * 1024 * 1024) throw Error('Choose a non-empty file up to 20 MiB.');
  if (file.name.length > 255 || /[\x00-\x1f/\\\u202a-\u202e\u2066-\u2069]/u.test(file.name)) {
    throw Error('Rename this file before importing it.');
  }
  const ext = extension(file);
  const header = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  if (ext === 'txt' || ext === 'md') {
    if (header.includes(0)) throw Error('Choose a UTF-8 text file.');
    return;
  }
  if (!Object.hasOwn(signatures, ext)) throw Error('Choose a PDF, PNG, JPEG, WebP, TXT or Markdown file.');
  if (!signatures[ext]!.every((byte, i) => header[i] === byte) ||
      (ext === 'webp' && new TextDecoder().decode(header.slice(8, 12)) !== 'WEBP')) {
    throw Error('File contents do not match the filename.');
  }
}

export async function extractText(file: File): Promise<string> {
  await validateFile(file);
  const ext = extension(file);
  let text: string;
  if (ext === 'pdf') {
    const { pdfText } = await import('./pdf-text');
    text = await pdfText(file, limit);
  } else if (ext === 'txt' || ext === 'md') {
    text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } else throw Error('Images are stored without text recognition.');
  if (text.length > limit) throw Error('Extracted text exceeds 200,000 characters.');
  if (!text.trim()) throw Error('No readable text found. Scans require OCR.');
  return text.trim();
}
