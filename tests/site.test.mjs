import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import JSZip from 'jszip';
import { renderPage } from '../src/site.mjs';
import { extractPdf, compose, makeEpub } from '../src/core.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const origin = 'https://inkbook.wiki-power.com';
const releases = 'https://github.com/linyuxuanlin/inkbook/releases';

test('public pages have canonical metadata and matching converter controls', async () => {
  const sitemap = await read('public/sitemap.xml');
  const app = await read('src/app.mjs');
  const ids = [...app.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]);
  for (const name of ['index', 'zh', 'guide', 'quality']) {
    const filename = name + '.html';
    const html = renderPage(await read(filename), { filename });
    const url = origin + '/' + (name === 'index' ? '' : name);
    assert.ok(html.includes(`rel="canonical" href="${url}"`));
    assert.ok(html.includes(`href="${releases}"`));
    assert.doesNotMatch(html, /\/releases\/(latest\/)?download\//);
    assert.ok(sitemap.includes(`<loc>${url}</loc>`));
    assert.equal(html.match(/<h1\b/g)?.length, 1);
    const schema = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]);
    assert.equal(schema.url, url);
    const pageIds = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(pageIds.length, new Set(pageIds).size);
    if (name === 'index' || name === 'zh') {
      assert.equal(schema['@type'], 'SoftwareApplication');
      assert.equal(schema.softwareVersion, JSON.parse(await read('package.json')).version);
      assert.ok(html.includes('hreflang="zh-CN"'));
      for (const id of ids) assert.ok(pageIds.includes(id), filename + ' missing ' + id);
      assert.ok(html.includes('100 MB') && html.includes('800'));
    }
  }
});

test('the downloadable sample reflows into two navigable sections with code and table', async () => {
  const data = new Uint8Array(await readFile(new URL('../public/sample.pdf', import.meta.url)));
  const pdf = await getDocument({ data, verbosity: 0 }).promise;
  try {
    const doc = compose(await extractPdf(pdf), { title: 'Inkbook sample' });
    assert.equal(doc.chapters.length, 2);
    assert.ok(doc.warnings.some(warning => warning.includes('Two-column')));
    const zip = await JSZip.loadAsync(await makeEpub(doc, { fontSize: 1.15 }));
    assert.equal(await zip.file('mimetype').async('string'), 'application/epub+zip');
    const first = await zip.file('EPUB/chapter-1.xhtml').async('string');
    assert.match(first, /<pre><code>.*return result;/s);
    assert.match(first, /<td>Sample rate<\/td><td>12<\/td><td>MHz<\/td>/);
    assert.match(await zip.file('EPUB/nav.xhtml').async('string'), /chapter-2.xhtml/);
    assert.match(await zip.file('EPUB/style.css').async('string'), /1.15em/);
  } finally {
    await pdf.destroy();
  }
});

test('image-only PDF uses the optional page renderer and packages the image', async () => {
  const { PDFDocument } = await import('pdf-lib');
  const input = await PDFDocument.create();
  input.addPage([240, 320]).drawRectangle({ x: 10, y: 10, width: 120, height: 160 });
  const pdf = await getDocument({ data: await input.save(), verbosity: 0 }).promise;
  try {
    const [page] = await extractPdf(pdf);
    assert.equal(page.image, undefined);
    // The browser supplies the JPEG. Use a sentinel here to test the handoff to ZIP.
    const pages = await extractPdf(pdf, {
      imageFallback: true,
      renderPage: async () => 'data:image/jpeg;base64,/9j/2Q==',
    });
    const doc = compose(pages);
    assert.equal(doc.textChars, 0);
    assert.equal(doc.chapters[0].blocks[0].type, 'image');
    const zip = await JSZip.loadAsync(await makeEpub(doc));
    assert.equal(await zip.file('EPUB/page-1.jpg').async('base64'), '/9j/2Q==');
    assert.match(await zip.file('EPUB/chapter-1.xhtml').async('string'), /src="page-1.jpg"/);
  } finally {
    await pdf.destroy();
  }
});

test('oversized and cancelled conversions stop before extraction', async () => {
  await assert.rejects(extractPdf({ numPages: 801 }), /800 pages/);
  await assert.rejects(extractPdf({ numPages: 1 }, { signal: AbortSignal.abort() }), /cancelled/);
});

test('agent discovery and guide examples agree with the installed tools', async () => {
  const spec = JSON.parse(await read('public/ai-tool.json'));
  const pkg = JSON.parse(await read('package.json'));
  const {cli, mcp} = spec.interfaces;
  const archive = pkg.name + '-' + pkg.version + '.tgz';
  const tag = 'v' + pkg.version;
  assert.equal(pkg.version, spec.version);
  assert.equal(spec.releases, releases);
  assert.ok(cli.requirements.includes(pkg.engines.node));
  for (const item of [tag, archive, 'shasum -a 256 -c SHA256SUMS', 'npm pack'])
    assert.ok(cli.package.includes(item), 'CLI package instructions missing ' + item);
  assert.ok(cli.installation.includes('./' + archive));
  for (const flag of ['--include=optional', '--ignore-scripts', '--no-audit', '--no-fund']) assert.ok(cli.installation.includes(flag));
  assert.ok(cli.requirements.includes('@napi-rs/canvas'));
  assert.equal(cli.smokeTest.sample, 'https://inkbook.wiki-power.com/sample.pdf');
  assert.ok((await read('README.md')).includes('npm run release:prepare -- ' + tag));
  assert.deepEqual(mcp.tools, ['convert_pdf_to_epub', 'convert_pdf_to_epub_batch']);
  assert.equal(pkg.bin[mcp.command], 'bin/mcp.mjs');
  assert.equal(pkg.bin[cli.command.split(' ')[0]], 'bin/inkbook.mjs');
  const {validateBatch, validateJob, MAX_JOBS, MAX_MANIFEST} = await import('../bin/jobs.mjs');
  const {MAX_PDF_BYTES, MAX_PAGES} = await import('../src/core.mjs');
  assert.equal(spec.limits.maxBytesPerPdf, MAX_PDF_BYTES);
  assert.equal(spec.limits.maxPagesPerPdf, MAX_PAGES);
  assert.equal(spec.limits.maxManifestBytes, MAX_MANIFEST);
  assert.equal(spec.limits.maxJobs, MAX_JOBS);
  validateBatch(cli.manifest, false);
  validateBatch(mcp.examples.convert_pdf_to_epub_batch, true);
  validateJob(mcp.examples.convert_pdf_to_epub, true);
  for (const page of ['guide.html', 'README.md', 'public/llms.txt']) {
    const text = await read(page);
    for (const command of [releases, tag, 'shasum -a 256 -c SHA256SUMS', 'npm pack', ...cli.installation.split(' && '),
      cli.smokeTest.command, '@napi-rs/canvas', cli.batch, ...mcp.tools, mcp.absoluteConfigCommand, '100 MB', '800 pages'])
      assert.ok(text.includes(command), page + ' missing ' + command);
    assert.doesNotMatch(text, /\/releases\/(latest\/)?download\//);
    for (const filename of text.match(/inkbook-reflow-[\w.-]+\.tgz/g)) assert.equal(filename, archive);
    const examples = [...text.matchAll(/(?:<pre><code>|```json\n)({[\s\S]*?})(?:<\/code><\/pre>|\n```)/g)];
    assert.deepEqual(examples.map(match => JSON.parse(match[1])),
      [cli.manifest, mcp.config, mcp.examples.convert_pdf_to_epub_batch], page);
  }
});

test('mixed PDF keeps both raster pages after removing two repeated footer lines', async () => {
  const {mixedScan} = await import('./sample.mjs');
  const pdf = await getDocument({data: await mixedScan(), verbosity: 0}).promise;
  try {
    const rendered = [];
    const pages = await extractPdf(pdf, {
      imageFallback: true,
      renderPage: async page => {
        rendered.push(page.pageNumber);
        const viewport = page.getViewport({scale: 1});
        const {canvas, context} = pdf.canvasFactory.create(viewport.width, viewport.height);
        await page.render({canvasContext: context, viewport}).promise;
        assert.equal(context.getImageData(150, 200, 1, 1).data[0], 0);
        return canvas.toDataURL('image/jpeg', .85);
      },
    });
    assert.deepEqual(pages.map(page => page.lines.length), [4, 2, 2]);
    assert.deepEqual(rendered, [2, 3]);
    const doc = compose(pages);
    assert.deepEqual(doc.emptyPages, [2, 3]);
    assert.deepEqual(doc.chapters.flatMap(c => c.blocks.filter(b => b.type === 'image').map(b => b.page)), [2, 3]);
    const zip = await JSZip.loadAsync(await makeEpub(doc));
    const chapter = await zip.file('EPUB/chapter-1.xhtml').async('string');
    assert.match(chapter, /Introduction.*Original page 2.*Original page 3/s);
    assert.doesNotMatch(chapter, /Annual report/);
    assert.equal(zip.file(/\.jpg$/).length, 2);
    assert.deepEqual(compose(pages, {stripHeaders: false}).emptyPages, []);
  } finally { await pdf.destroy(); }
});
