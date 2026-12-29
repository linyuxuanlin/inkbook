import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const pdfResources=path.dirname(require.resolve('pdfjs-dist/package.json'));
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {extractPdf,compose,makeEpub} from '../src/core.mjs';
export async function convertLocal({input,output,title,lang='en',columns='auto'}){
 if(typeof input!=='string'||typeof output!=='string'||!input||!output)throw Error('Input and output paths required.');
 if(path.resolve(input)===path.resolve(output)||path.extname(output).toLowerCase()!=='.epub')throw Error('Output must be a separate .epub file.');
 if(!['auto','one','two'].includes(columns))throw Error('Invalid column mode.');
 const st=await fs.stat(input);if(!st.isFile()||st.size>100*1024*1024)throw Error('Input must be a PDF file under 100 MB.');
 const data=new Uint8Array(await fs.readFile(input)),pdf=await getDocument({data,useSystemFonts:true,isEvalSupported:false,verbosity:0,cMapUrl:pdfResources+'/cmaps/',cMapPacked:true,standardFontDataUrl:pdfResources+'/standard_fonts/',wasmUrl:pdfResources+'/wasm/'}).promise;
 try{const pages=await extractPdf(pdf,{columns}),doc=compose(pages,{title:title||path.basename(input,path.extname(input)),language:lang});if(!doc.textChars)throw Error('No text layer. Use OCRmyPDF offline first.');
  await fs.writeFile(output,await makeEpub(doc),{flag:'wx'});
  return {output:path.resolve(output),pages:doc.pageCount,chapters:doc.chapters.length,textChars:doc.textChars,warnings:doc.warnings};
 }finally{await pdf.destroy()}
}
