import {defineConfig} from 'vite';
import {cpSync} from 'node:fs';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const pdf=resolve(require.resolve('pdfjs-dist/package.json'),'..');
const resources=['cmaps','standard_fonts','wasm'];
export default defineConfig({plugins:[{name:'local-pdfjs-resources',configureServer(server){server.middlewares.use((req,res,next)=>{const m=req.url?.match(/^\/pdf-resources\/(cmaps|standard_fonts|wasm)\/([^/?]+)$/);if(!m)return next();import('node:fs').then(fs=>{const file=resolve(pdf,m[1],m[2]);if(!file.startsWith(resolve(pdf,m[1])+'/')||!fs.existsSync(file))return next();res.setHeader('Content-Type',m[2].endsWith('.wasm')?'application/wasm':'application/octet-stream');fs.createReadStream(file).pipe(res)})})},closeBundle(){for(const dir of resources)cpSync(resolve(pdf,dir),resolve('dist/pdf-resources',dir),{recursive:true})}}]});
