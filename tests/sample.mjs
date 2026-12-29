import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import fs from 'node:fs/promises';
export async function sample(){
 const d=await PDFDocument.create(),font=await d.embedFont(StandardFonts.Helvetica),bold=await d.embedFont(StandardFonts.HelveticaBold),mono=await d.embedFont(StandardFonts.Courier);let p=d.addPage([595,842]);const line=(t,x,y,size=12,f=font)=>p.drawText(t,{x,y,size,font:f,color:rgb(0,0,0)});
 line('Chapter 1: Signals and Notes',45,780,25,bold);line('This is an original synthetic document for EPUB testing.',45,735);line('Reading order is important for compact e-ink devices.',45,716);line('The simple code example uses monospace text.',45,687);line('const result = 42;',45,655,12,mono);line('if (result > 0) {',45,635,12,mono);line('return result;',61,615,12,mono);line('}',45,595,12,mono);
 line('Parameter',45,535);line('Value',250,535);line('Unit',400,535);line('Sample rate',45,515);line('12',250,515);line('MHz',400,515);line('Resolution',45,495);line('8',250,495);line('bit',400,495);
 p=d.addPage([595,842]);line('Chapter 2: Two Columns',45,780,25,bold);for(let i=0;i<13;i++){line('Left column sentence '+(i+1)+'.',45,740-i*22);line('Right column sentence '+(i+1)+'.',330,740-i*22)}d.setTitle('Inkbook synthetic example');return d.save();
}
if(import.meta.url===new URL('file://'+process.argv[1]).href)await fs.writeFile('public/sample.pdf',await sample());

// Two independent footer lines defeat a raw line-count fallback. Only the
// introduction has body text. The other pages contain embedded raster data.
export async function mixedScan() {
  const pdf = await PDFDocument.create();
  const image = await pdf.embedPng('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=');
  for (let number = 1; number <= 3; number++) {
    const page = pdf.addPage([300, 400]);
    if (number === 1) {
      page.drawText('Introduction', {x: 20, y: 300, size: 16});
      page.drawText('This page has readable text.', {x: 20, y: 250, size: 12});
    } else {
      page.drawImage(image, {x: 20, y: 40, width: 260, height: 310});
    }
    page.drawText('Annual report', {x: 10, y: 20, size: 8});
    page.drawText('Page ' + number, {x: 10, y: 8, size: 8});
  }
  return pdf.save();
}
