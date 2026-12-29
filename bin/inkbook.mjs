#!/usr/bin/env node
import {convertLocal} from './local.mjs';
const args=process.argv.slice(2);if(!args.length||args.includes('--help')){console.log('inkbook input.pdf output.epub [--title TITLE] [--lang zh-CN] [--columns auto|one|two]\nFor scans: ocrmypdf --skip-text -l eng input.pdf searchable.pdf; then convert searchable.pdf.');process.exit(0)}
const [input,output]=args;const opt=(k,d)=>args.includes(k)?args[args.indexOf(k)+1]:d;
try{console.log(JSON.stringify(await convertLocal({input,output,title:opt('--title'),lang:opt('--lang','en'),columns:opt('--columns','auto')}),null,2))}catch(e){console.error('Inkbook:',e.message);process.exit(1)}
