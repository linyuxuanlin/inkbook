import JSZip from 'jszip';
export const MAX_PDF_BYTES = 100 * 1024 * 1024;
export const MAX_PAGES = 800;
export const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const median=a=>a.length?a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)]:12;
const norm=s=>s.trim().replace(/\d+/g,'#').replace(/\s+/g,' ');
export function pageLines(items,width,height,{columns='auto'}={}){
 const words=items.filter(t=>t.str?.trim()&&t.transform?.length>=6).map(t=>({s:t.str,x:t.transform[4],y:height-t.transform[5],w:Math.abs(t.width)||0,size:Math.hypot(t.transform[2],t.transform[3])||Math.abs(t.height)||12,font:t.fontFamily||t.fontName||''}));
 const normal=median(words.map(w=>w.size)); const left=words.filter(w=>w.x+w.w<width*.49),right=words.filter(w=>w.x>width*.51);
 const two=columns==='two'||(columns==='auto'&&left.length>9&&right.length>9&&(left.length+right.length)/words.length>.8&&Math.abs(median(left.map(w=>w.y))-median(right.map(w=>w.y)))<height*.25);
 function group(a){let rows=[];for(const w of a.sort((a,b)=>a.y-b.y||a.x-b.x)){let r=rows.findLast(r=>Math.abs(r.y-w.y)<Math.max(2,normal*.32));if(!r)rows.push(r={y:w.y,words:[]});r.words.push(w)}return rows.map(r=>{let s='',last=null,gaps=0;let sorted=r.words.sort((a,b)=>a.x-b.x);for(const w of sorted){if(last){const gap=w.x-last.x-last.w; if(gap>normal*2.4){s+='\t';gaps++}else if(gap>normal*.18&&!s.endsWith(' ')&&!w.s.startsWith(' '))s+=' '}s+=w.s;last=w}return {text:s.trim(),y:r.y,x:sorted[0].x,size:median(sorted.map(w=>w.size)),mono:sorted.some(w=>/mono|courier|code/i.test(w.font)),gaps,normal}})}
 if(!two)return {lines:group(words),two:false,normal}; const spanning=words.filter(w=>!left.includes(w)&&!right.includes(w));let top=spanning.filter(w=>w.y<height*.3),rest=spanning.filter(w=>!top.includes(w));return {lines:[...group(top),...group(left),...group(right),...group(rest)],two:true,normal};
}
// Fallback and composition must agree about which lines survive margin removal.
function bodyLines(pages, stripHeaders = true) {
  if (!stripHeaders || pages.length < 3) return pages.map(p => p.lines);
  const margin = (page, line) => line.y < page.height * .08 || line.y > page.height * .92;
  const counts = new Map();
  for (const page of pages) {
    const keys = new Set(page.lines.filter(line => margin(page, line)).map(line => norm(line.text)));
    for (const key of keys) counts.set(key, (counts.get(key) || 0) + 1);
  }
  const threshold = Math.ceil(pages.length * .6);
  return pages.map(page => page.lines.filter(line =>
    !margin(page, line) || counts.get(norm(line.text)) < threshold));
}

export function compose(pages,{stripHeaders=true,title='Untitled',language='en'}={}){
 const content = bodyLines(pages, stripHeaders);
 const emptyPages = [];
 let chapters=[],current=null,body=[],warn=[],textChars=0;
 const close=()=>{if(current){current.blocks=body;chapters.push(current)}body=[]};
 function chapter(name){close();current={name,blocks:[]}}
 chapter(title);
 let para=[],code=[],table=[],codeX=0;function flush(){if(para.length){body.push({type:'p',text:para.join(' ').replace(/([a-z])- ([a-z])/g,'$1$2')});para=[]}if(code.length){body.push({type:'code',text:code.join('\n')});code=[]}if(table.length){body.push({type:'table',rows:table});table=[]}}
 for(let i=0;i<pages.length;i++){const p=pages[i];if(p.two)warn.push('Two-column reading order inferred on page '+(i+1)+'. Verify it.');
 if (!content[i].length) {
   flush();
   emptyPages.push(i + 1);
   body.push(p.image ? {type:'image',data:p.image,page:i+1}
     : {type:'p',text:'[Page '+(i+1)+' contains no extracted body text.]'});
   warn.push('Page '+(i+1)+' contains no extracted body text.');
   continue;
 }
 let prev=null;for(const l of content[i]){if(!l.text)continue;textChars+=l.text.length;
 const heading=l.text.length<130&&(l.size>l.normal*1.35||/^(?:Chapter|Section|第.{1,10}[章节篇])\s*\S/i.test(l.text));if(heading){flush();if(body.length&&l.size>l.normal*1.5)chapter(l.text);else body.push({type:'h',text:l.text});prev=null;continue}
 const isCode=l.mono||/^(?:\s*(?:def |function |class |import |const |let |var |#include|return |if\s*\(|for\s*\(|public |private |printf\(|\{|\}))/u.test(l.text);
 if(isCode){if(para.length||table.length)flush();if(!code.length)codeX=l.x;code.push(' '.repeat(Math.min(20,Math.max(0,Math.round((l.x-codeX)/(l.normal*.6)))) )+l.text);continue}
 if(l.gaps&&l.text.includes('\t')){if(para.length||code.length)flush();table.push(l.text.split('\t'));continue}
 if(code.length||table.length)flush();
 if(prev&&((l.y-prev.y>l.normal*1.8)||(l.y<prev.y-l.normal*2)||(l.x>prev.x+l.normal*1.2)))flush();
 para.push(l.text);prev=l;
 }flush();if(p.image){body.push({type:'image',data:p.image,page:i+1});warn.push('Original page image included for reference on page '+(i+1)+'.')}
 }
 close();return {title,language,chapters:chapters.filter(c=>c.blocks.length),warnings:[...new Set(warn)],textChars,emptyPages,pageCount:pages.length};
}
export async function extractPdf(pdf,{columns='auto',imageFallback=false,renderPage,progress=()=>{},signal}={}){
  const pages = [];
  if (pdf.numPages > MAX_PAGES) throw Error('Maximum 800 pages per conversion. Split larger files first.');
  for (let i = 1; i <= pdf.numPages; i++) {
    if (signal?.aborted) throw Error('Conversion cancelled.');
    const page = await pdf.getPage(i);
    try {
      const {width, height} = page.getViewport({scale: 1});
      const {items, styles} = await page.getTextContent();
      const words = items.map(t => ({...t, fontFamily: styles[t.fontName]?.fontFamily}));
      pages.push({...pageLines(words, width, height, {columns}), height});
      progress(i, pdf.numPages);
    } finally {
      page.cleanup();
    }
  }
  if (imageFallback && renderPage) {
    const content = bodyLines(pages);
    for (const [index, lines] of content.entries()) {
      if (signal?.aborted) throw Error('Conversion cancelled.');
      if (lines.length >= 2) continue;
      const page = await pdf.getPage(index + 1);
      try { pages[index].image = await renderPage(page); }
      finally { page.cleanup(); }
    }
  }
  return pages;
}
export async function makeEpub(doc,{author='',fontSize=1,theme='paper'}={}){
 if(!doc.chapters.length)throw Error('No readable content found.');
 const zip=new JSZip(),id='urn:uuid:'+globalThis.crypto.randomUUID(),now=new Date().toISOString().replace(/\.\d+Z$/,'Z');
 zip.file('mimetype','application/epub+zip',{compression:'STORE'});
 zip.file('META-INF/container.xml','<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
 const css='body { font-family: serif; line-height:1.55; margin: 0.5em; font-size:'+Number(fontSize).toFixed(2)+'em; overflow-wrap:anywhere; } h1,h2 { line-height:1.25; break-after:avoid;} p { margin:.55em 0; text-align:start;} pre {white-space:pre-wrap; overflow-wrap:anywhere; font-family:monospace; border-left:2px solid #777;padding:.5em; font-size:.85em;} table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:.85em} td{border:1px solid #777;padding:.25em;overflow-wrap:anywhere} img{max-width:100%;height:auto} figure{margin:0} figcaption{font-size:.8em}';
 zip.file('EPUB/style.css',css);const manifest=['<item id="css" href="style.css" media-type="text/css"/>','<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'],spine=[],nav=[];
 const shell=(title,body)=>'<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="'+esc(doc.language)+'"><head><title>'+esc(title)+'</title><link rel="stylesheet" href="style.css"/></head><body>'+body+'</body></html>';
 let imageNo=0;doc.chapters.forEach((c,i)=>{let file='chapter-'+(i+1)+'.xhtml',body='<h1>'+esc(c.name)+'</h1>'; for(const b of c.blocks){if(b.type==='image'){const n=++imageNo,path='page-'+n+'.jpg',raw=b.data.split(',').pop();zip.file('EPUB/'+path,raw,{base64:true});manifest.push('<item id="img'+n+'" href="'+path+'" media-type="image/jpeg"/>');body+='<figure><img src="'+path+'" alt="Original page '+b.page+'"/><figcaption>Original page '+b.page+' (image, not reflowable)</figcaption></figure>'}else if(b.type==='table')body+='<table><tbody>'+b.rows.map(r=>'<tr>'+r.map(t=>'<td>'+esc(t)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';else if(b.type==='code')body+='<pre><code>'+esc(b.text)+'</code></pre>';else if(b.type==='h')body+='<h2>'+esc(b.text)+'</h2>';else body+='<p>'+esc(b.text)+'</p>'}
 zip.file('EPUB/'+file,shell(c.name,body));manifest.push('<item id="c'+i+'" href="'+file+'" media-type="application/xhtml+xml"/>');spine.push('<itemref idref="c'+i+'"/>');nav.push('<li><a href="'+file+'">'+esc(c.name)+'</a></li>')});
 zip.file('EPUB/nav.xhtml',shell('Contents','<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>'+nav.join('')+'</ol></nav>'));
 zip.file('EPUB/package.opf','<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">'+id+'</dc:identifier><dc:title>'+esc(doc.title)+'</dc:title><dc:language>'+esc(doc.language)+'</dc:language>'+(author?'<dc:creator>'+esc(author)+'</dc:creator>':'')+'<meta property="dcterms:modified">'+now+'</meta></metadata><manifest>'+manifest.join('')+'</manifest><spine>'+spine.join('')+'</spine></package>');
 return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});
}
