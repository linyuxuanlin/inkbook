// Each job owns its PDF.js state. Only the parent can publish the finished EPUB.
import {parentPort, workerData} from 'node:worker_threads';
import {createRequire} from 'node:module';
import path from 'node:path';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {MAX_PAGES, extractPdf, compose, makeEpub} from '../src/core.mjs';
import {LocalError, publicError} from './jobs.mjs';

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
