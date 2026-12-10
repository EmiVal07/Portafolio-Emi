// Reads the text of a PDF in the browser with pdfjs-dist.
// Sending text to Gemini is much faster than sending the whole PDF, which keeps
// the document analysis inside the 30-second limit of the Netlify Function.

const MAX_PAGES = 40;
const MAX_CHARS = 28_000;

/** Returns the PDF text, or an empty string when it cannot be read (for example, a scanned PDF). */
export async function extractPdfText(file: File): Promise<string> {
  try {
    const pdfjsLib = await import('pdfjs-dist');
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
    }
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({ data }).promise;
    const pageTexts: string[] = [];
    let total = 0;
    for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, MAX_PAGES); pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) {
        pageTexts.push(text);
        total += text.length;
      }
      if (total >= MAX_CHARS) break;
    }
    await pdf.cleanup?.();
    return pageTexts.join('\n\n').slice(0, MAX_CHARS);
  } catch {
    return '';
  }
}
