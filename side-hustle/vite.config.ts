import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const pdfRoot = dirname(require.resolve("pdfjs-dist/package.json"));
function pdfAssets(): Plugin {
  // PDF.js requests these resources by their original filename. Bundle them on the
  // same origin; no external font/CDN requests or document uploads are needed.
  const files = new Map<string,string>();
  for (const directory of ["cmaps","standard_fonts","wasm","iccs"]) {
    for (const entry of readdirSync(join(pdfRoot,directory),{withFileTypes:true})) {
      if(entry.isFile())files.set("pdf-assets/"+directory+"/"+entry.name,join(pdfRoot,directory,entry.name));
    }
  }
  return {
    name:"local-pdf-assets",
    generateBundle(){for(const [fileName,path] of files)this.emitFile({type:"asset",fileName,source:readFileSync(path)});},
    configureServer(server){server.middlewares.use((req,res,next)=>{
      const file=files.get((req.url||"").split("?")[0].replace(/^\//,""));
      if(!file)return next();
      res.setHeader("Content-Type",file.endsWith(".wasm")?"application/wasm":file.endsWith(".js")?"text/javascript":"application/octet-stream");
      res.end(readFileSync(file));
    });}
  };
}
export default defineConfig({plugins:[react(),pdfAssets()],server:{host:"0.0.0.0"}});
