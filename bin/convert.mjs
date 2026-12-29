// Each job owns its PDF.js state. The parent controls publication of the finished EPUB.
import {parentPort, workerData} from 'node:worker_threads';
import {createRequire} from 'node:module';
import path from 'node:path';
import {getDocument, OPS} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {MAX_PAGES, extractPdf, compose, makeEpub} from '../src/core.mjs';
import {LocalError, publicError} from './jobs.mjs';

// Inspect only pages left without body text. An empty operator list is
// evidence of a blank page. Other drawing operations may be outlines,
// annotations or unsupported content, so don't assume they are scans.
const imageOps = new Set(Object.entries(OPS).filter(([name]) => /^paint.*Image/.test(name)).map(([, id]) => id));

async function checkMissingPages(pdf, numbers) {
  const images = [], unknown = [];
  for (const number of numbers) {
    const page = await pdf.getPage(number);
    try {
      const {fnArray} = await page.getOperatorList();
      if (fnArray.some(op => imageOps.has(op))) images.push(number);
      else if (fnArray.length) unknown.push(number);
    } catch {
      unknown.push(number);
    } finally {
      page.cleanup();
    }
  }
  const reasons = [];
  if (images.length) reasons.push('Image pages without extracted body text: ' + images.join(', ') + '.');
  if (unknown.length) reasons.push('Pages without extracted body text that may contain graphics: ' + unknown.join(', ') + '.');
  if (reasons.length) throw new LocalError('NO_TEXT', reasons.join(' ') + ' Review the PDF or keep page images in the browser.');
}

async function convert({data, title, lang = 'en', columns = 'auto'}) {
  const resources = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const task = getDocument({
    data, useSystemFonts: true, isEvalSupported: false, verbosity: 0, useWorkerFetch: false,
    cMapUrl: resources + '/cmaps/', cMapPacked: true,
    standardFontDataUrl: resources + '/standard_fonts/', wasmUrl: resources + '/wasm/',
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PAGES) throw new LocalError('PAGE_LIMIT', 'Maximum 800 pages. Split the PDF first.');
    const pages = await extractPdf(pdf, {columns});
    const doc = compose(pages, {title, language: lang});
    await checkMissingPages(pdf, doc.emptyPages);
    if (!doc.textChars) throw new LocalError('NO_TEXT', 'No readable text. Run offline OCR first.');
    return {
      bytes: await makeEpub(doc), pages: doc.pageCount, chapters: doc.chapters.length,
      textChars: doc.textChars, warnings: doc.warnings,
    };
  } catch (error) {
    if (error instanceof LocalError) throw error;
    if (error.name === 'PasswordException') throw new LocalError('PASSWORD_REQUIRED', 'Choose an unlocked PDF.');
    throw new LocalError('INVALID_PDF', 'Could not convert this PDF. Check for corruption or unsupported content.');
  } finally {
    await task.destroy();
  }
}

try {
  const result = await convert(workerData);
  parentPort.postMessage(result, [result.bytes.buffer]);
} catch (error) {
  parentPort.postMessage({error: publicError(error)});
}
