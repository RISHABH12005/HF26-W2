import type { Source } from "./tools";

export async function readPdf(file: File): Promise<Source> {
  if (file.size > 10_000_000) throw Error("Choose a PDF up to 10 MB.");
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const task = pdf.getDocument({data: await file.arrayBuffer()});
  try {
    const doc = await task.promise;
    const limit = 60000;
    let text = "", page = 1;
    for (; page <= Math.min(doc.numPages, 100) && text.length < limit; page++) {
      const part = await doc.getPage(page);
      const content = await part.getTextContent();
      const line = content.items.map(i => "str" in i ? i.str : "").join(" ").trim();
      if (line) text += "Page " + page + "\n" + line + "\n\n";
      part.cleanup();
    }
    if (!text) throw Error("No text found. Use companion OCR below for scanned PDFs.");
    return {kind:"file", label:file.name, id:crypto.randomUUID(), text:text.slice(0,limit),
      truncated:page <= doc.numPages || text.length > limit};
  } finally {
    await task.destroy();
  }
}
