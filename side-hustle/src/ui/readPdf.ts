import type { Source } from "./tools";

export async function readPdf(file: File, signal?:AbortSignal): Promise<Source> {
  if (file.size > 10_000_000) throw Error("Choose a PDF up to 10 MB.");
  signal?.throwIfAborted();
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const data=await file.arrayBuffer();
  signal?.throwIfAborted();
  const root=import.meta.env.BASE_URL+"pdf-assets/";
  const task = pdf.getDocument({data,cMapUrl:root+"cmaps/",cMapPacked:true,standardFontDataUrl:root+"standard_fonts/",wasmUrl:root+"wasm/",iccUrl:root+"iccs/"});
  const abort=()=>{void task.destroy().catch(()=>{});};
  signal?.addEventListener("abort",abort,{once:true});
  try {
    const doc = await task.promise;
    const limit = 60000;
    let text = "", page = 1;
    for (; page <= Math.min(doc.numPages, 100) && text.length < limit; page++) {
      signal?.throwIfAborted();
      const part = await doc.getPage(page);
      const content = await part.getTextContent();
      const line = content.items.map(i => "str" in i ? i.str : "").join(" ").trim();
      if (line) text += "Page " + page + "\n" + line + "\n\n";
      part.cleanup();
    }
    if (!text) throw Error("No text found. Use companion OCR below for scanned PDFs.");
    return {kind:"file", label:file.name, id:crypto.randomUUID(), text:text.slice(0,limit),
      truncated:page <= doc.numPages || text.length > limit};
  } catch(error){
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener("abort",abort);
    await task.destroy();
  }
}
