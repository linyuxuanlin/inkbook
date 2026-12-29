import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import fs from 'node:fs/promises';
export async function sample(){
 const d=await PDFDocument.create(),font=await d.embedFont(StandardFonts.Helvetica),bold=await d.embedFont(StandardFonts.HelveticaBold),mono=await d.embedFont(StandardFonts.Courier);let p=d.addPage([595,842]);const line=(t,x,y,size=12,f=font)=>p.drawText(t,{x,y,size,font:f,color:rgb(0,0,0)});
 line('Chapter 1: Signals and Notes',45,780,25,bold);line('This is an original synthetic document for EPUB testing.',45,735);line('Reading order is important for compact e-ink devices.',45,716);line('The simple code example uses monospace text.',45,687);line('const result = 42;',45,655,12,mono);line('if (result > 0) {',45,635,12,mono);line('return result;',61,615,12,mono);line('}',45,595,12,mono);
 line('Parameter',45,535);line('Value',250,535);line('Unit',400,535);line('Sample rate',45,515);line('12',250,515);line('MHz',400,515);line('Resolution',45,495);line('8',250,495);line('bit',400,495);
 p=d.addPage([595,842]);line('Chapter 2: Two Columns',45,780,25,bold);for(let i=0;i<13;i++){line('Left column sentence '+(i+1)+'.',45,740-i*22);line('Right column sentence '+(i+1)+'.',330,740-i*22)}d.setTitle('Inkbook synthetic example');return d.save();
}
if(import.meta.url===new URL('file://'+process.argv[1]).href)await fs.writeFile('public/sample.pdf',await sample());
