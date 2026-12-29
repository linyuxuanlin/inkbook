#!/usr/bin/env node
import readline from 'node:readline';
import path from 'node:path';
import {convertLocal} from './local.mjs';
const schema={type:'object',properties:{input:{type:'string',description:'Absolute path to a user-authorized local PDF'},output:{type:'string',description:'Absolute path to a new local .epub file; never overwrites'},title:{type:'string'},lang:{type:'string',default:'en'},columns:{type:'string',enum:['auto','one','two'],default:'auto'}},required:['input','output'],additionalProperties:false};
function reply(id,result,error){if(id!==undefined)process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...(error?{error}:{result})})+'\n')}
for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){
 let m;try{m=JSON.parse(line);if(m.method==='initialize'){reply(m.id,{protocolVersion:m.params?.protocolVersion||'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'inkbook',version:'0.1.0'}})}
 else if(m.method==='ping')reply(m.id,{});
 else if(m.method==='tools/list')reply(m.id,{tools:[{name:'convert_pdf_to_epub',description:'Convert an authorized local text-based PDF into reflowable EPUB3; return warnings. No upload and no overwrite.',inputSchema:schema}]});
 else if(m.method==='tools/call'&&m.params?.name==='convert_pdf_to_epub'){try{const a=m.params.arguments;if(!path.isAbsolute(a?.input||'')||!path.isAbsolute(a?.output||''))throw Error('Absolute paths required.');const result=await convertLocal(a);reply(m.id,{content:[{type:'text',text:JSON.stringify(result,null,2)}]})}catch(e){reply(m.id,{isError:true,content:[{type:'text',text:e.message}]})}}
 else if(m.id!==undefined)reply(m.id,null,{code:-32601,message:'Method not found'});
 }catch(e){reply(m?.id??null,null,{code:-32700,message:'Invalid JSON-RPC request'})}
}
