import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {execFile, spawnSync} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {PDFDocument} from 'pdf-lib';
import JSZip from 'jszip';
import {XMLValidator} from 'fast-xml-parser';
import pkg from '../package.json' with {type: 'json'};
import {sample, mixedScan} from './sample.mjs';

const installed = process.env.INKBOOK_PACK_BIN;
const cli = installed ? 'inkbook' : path.resolve('bin/inkbook.mjs');
const server = installed ? 'inkbook-mcp' : path.resolve('bin/mcp.mjs');
const env = installed ? {...process.env, PATH: installed + path.delimiter + process.env.PATH} : process.env;
const root = await fs.realpath(await fs.mkdtemp(path.join(tmpdir(), 'inkbook jobs ')));
const dir = path.join(root, 'files');
const file = name => path.join(dir, name);
const job = (input, output, options) => ({input, output, ...options});
const absolute = ({input, output, ...options}) => job(file(input), file(output), options);
const sha = data => createHash('sha256').update(data).digest('hex');
let sampleHash;
const missing = name => assert.rejects(fs.stat(file(name)), {code: 'ENOENT'});
const options = {env, cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 4 * 1024 * 1024};

before(async () => {
  await fs.mkdir(dir);
  const paper = await sample();
  sampleHash = sha(paper);
  await fs.writeFile(file('paper 书.pdf'), paper);
  await fs.writeFile(file('broken.pdf'), '%PDF-1.7\nprivate payload\n%%EOF');
  await fs.writeFile(file('keep.epub'), 'untouched');
  const pdf = await PDFDocument.create();
  pdf.addPage().drawRectangle({width: 30, height: 50});
  await fs.writeFile(file('scan.pdf'), await pdf.save());
  for (let i = 1; i < 801; i++) pdf.addPage();
  await fs.writeFile(file('long.pdf'), await pdf.save());
  await fs.writeFile(file('large.pdf'), '');
  await fs.truncate(file('large.pdf'), 100 * 1024 * 1024 + 1);
});
after(() => fs.rm(root, {recursive: true, force: true}));

function run(command, args, status = 0, input) {
  const result = spawnSync(command, args, {...options, input});
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stdout + result.stderr);
  assert.equal(result.stderr, '');
  assert.doesNotMatch(result.stdout, /private payload|synthetic document|Error: |node_modules\/pdfjs/);
  return result.stdout;
}

async function batch(value, status, name = 'jobs.json') {
  await fs.writeFile(file(name), typeof value === 'string' ? value : JSON.stringify(value));
  return JSON.parse(run(cli, ['batch', path.relative(root, file(name))], status));
}

const rpc = (id, method, params) => ({jsonrpc: '2.0', id, method, params});
const batchTool = 'convert_pdf_to_epub_batch';
const singleTool = 'convert_pdf_to_epub';
const call = (id, args, name = batchTool) => rpc(id, 'tools/call', {name, arguments: args});
function mcp(messages, config = {command: server, args: []}) {
  const input = messages.map(m => typeof m === 'string' ? m : JSON.stringify(m)).join('\n') + '\n';
  const responses = run(config.command, config.args, 0, input).trim().split('\n').map(JSON.parse);
  for (const response of responses) {
    assert.equal(response.jsonrpc, '2.0');
    if (response.result?.content)
      assert.deepEqual(response.result.structuredContent, JSON.parse(response.result.content[0].text));
  }
  return responses;
}

function mixed(prefix) {
  const out = name => prefix + name + '.epub';
  return [
    job('broken.pdf', out('broken')),
    job('paper 书.pdf', out('good'), {title: 'A & B', lang: 'zh-CN'}),
    job('paper 书.pdf', 'keep.epub'),
    job('scan.pdf', out('scan')),
    job('long.pdf', out('long')),
    job('large.pdf', out('large')),
    job('missing.pdf', out('missing')),
    job('paper 书.pdf', out('collision')),
    job('paper 书.pdf', './' + out('Collision')),
    job('paper 书.pdf', out('last'), {columns: 'one'}),
  ];
}

async function verifyMixed(report, jobs) {
  assert.deepEqual([report.total, report.succeeded, report.failed], [10, 2, 8]);
  const codes = ['INVALID_PDF', null, 'OUTPUT_EXISTS', 'NO_TEXT', 'PAGE_LIMIT', 'SIZE_LIMIT',
    'INPUT_READ', 'OUTPUT_COLLISION', 'OUTPUT_COLLISION', null];
  assert.equal(report.results.length, jobs.length);
  for (const [index, result] of report.results.entries()) {
    const {input, output} = jobs[index];
    assert.equal(result.index, index);
    assert.equal(result.input, input);
    if (codes[index]) {
      assert.equal(result.status, 'error');
      assert.equal(result.error.code, codes[index]);
      assert.ok(result.error.message);
      assert.equal(result.output, output);
      if (index !== 2) await missing(path.basename(output));
      continue;
    }
    assert.equal(result.status, 'success');
    assert.equal(result.output, path.resolve(dir, output));
    assert.equal(result.pages, 2);
    assert.ok(result.textChars > 0 && result.chapters > 0);
    const bytes = await fs.readFile(result.output);
    assert.equal(result.outputSha256, sha(bytes));
    assert.equal(result.inputSha256, sampleHash);
    assert.equal(sha(await fs.readFile(file('paper 书.pdf'))), sampleHash);
    const zip = await JSZip.loadAsync(bytes, {checkCRC32: true});
    assert.equal(await zip.file('mimetype').async('string'), 'application/epub+zip');
    for (const name of Object.keys(zip.files).filter(n => /\.(xml|xhtml|opf)$/.test(n)))
      assert.equal(XMLValidator.validate(await zip.file(name).async('string')), true, name);
    assert.match(await zip.file('EPUB/chapter-1.xhtml').async('string'), /return result;/);
    if (index === 1) {
      assert.match(result.warnings.join(' '), /Two-column/);
      assert.match(await zip.file('EPUB/package.opf').async('string'), /A &amp; B.*zh-CN/);
    } else assert.deepEqual(result.warnings, []);
  }
  assert.equal(await fs.readFile(file('keep.epub'), 'utf8'), 'untouched');
  assert.ok(!(await fs.readdir(dir)).some(name => name.startsWith('.inkbook-')));
}

test('CLI resolves manifest paths independently of cwd, keeps partial success and retries safely', async () => {
  assert.match(run(cli, ['--help']), /inkbook mcp-config/);
  const jobs = mixed('cli');
  const report = await batch({jobs}, 1);
  await verifyMixed(report, jobs);
  const retry = await batch({jobs}, 1);
  assert.equal(retry.succeeded, 0);
  assert.equal(retry.results[1].error.code, 'OUTPUT_EXISTS');
  assert.equal(sha(await fs.readFile(file('cligood.epub'))), report.results[1].outputSha256);
  const fixed = await batch({jobs: [job('paper 书.pdf', 'clibroken.epub')]}, 0);
  assert.equal(fixed.succeeded, 1);
  assert.equal(JSON.parse(run(cli, [file('paper 书.pdf'), file('single.epub'), '--title', 'Test'])).pages, 2);
});

test('CLI rejects missing, oversized and malformed manifests before writing', async () => {
  for (const args of [[], ['missing.json'], ['ftp://example.org/x.json'], ['a.json', 'b.json']]) {
    const error = JSON.parse(run(cli, ['batch', ...args], 2)).error;
    assert.ok(error.code && !error.message.includes(root));
  }
  const valid = job('paper 书.pdf', 'unwritten.epub');
  for (const value of ['{', null, [], {jobs: []}, {jobs: Array(26).fill(valid)}, {jobs: [valid], glob: '*'},
    ...[null, {...valid, extra: true}, {...valid, lang: []}, {...valid, columns: 'many'},
      {...valid, title: 0}, {...valid, input: 'https://example.org/x.pdf'}, {...valid, output: 'same.pdf'}]
      .map(item => ({jobs: [valid, item]}))]) {
    const {error} = await batch(value, 2);
    assert.ok(error.code);
    assert.ok(!JSON.stringify(error).includes(root));
  }
  assert.equal((await batch(' '.repeat(262145), 2)).error.code, 'MANIFEST_LIMIT');
  await missing('unwritten.epub');
});

test('MCP initializes, lists strict schemas, runs mixed jobs, and supports a separate absolute config', async () => {
  const jobs = mixed('mcp').map(absolute);
  const responses = mcp([
    rpc(1, 'initialize', {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'test', version: '1'}}),
    rpc(undefined, 'notifications/initialized'), rpc(2, 'tools/list'), call(3, {jobs}), rpc(4, 'ping'),
  ]);
  assert.deepEqual(responses.map(r => r.id), [1, 2, 3, 4]);
  assert.equal(responses[0].result.protocolVersion, '2025-06-18');
  assert.equal(responses[0].result.serverInfo.version, pkg.version);
  const {tools} = responses[1].result;
  assert.deepEqual(tools.map(t => t.name), [singleTool, batchTool]);
  assert.equal(tools[1].inputSchema.additionalProperties, false);
  assert.deepEqual(tools[1].inputSchema.properties.jobs.items, tools[0].inputSchema);
  assert.equal(responses[2].result.isError, true);
  await verifyMixed(responses[2].result.structuredContent, jobs);
  const config = JSON.parse(run(cli, ['mcp-config'])).mcpServers.inkbook;
  const [single, batch] = mcp([
    call(1, absolute(job('paper 书.pdf', 'mcp-single.epub')), singleTool),
    call(2, {jobs: [absolute(job('paper 书.pdf', 'mcp-fixed.epub'))]}),
  ], config);
  assert.equal(single.result.structuredContent.pages, 2);
  assert.equal(batch.result.isError, false);
  assert.equal(batch.result.structuredContent.succeeded, 1);
});

test('MCP rejects invalid requests and notifications without writes, then recovers', async () => {
  const valid = absolute(job('paper 书.pdf', 'forbidden.epub'));
  const invalid = [null, {}, {jobs: []}, {jobs: Array(26).fill(valid)}, {jobs: [valid], extra: 1},
    ...[{title: ''}, {lang: null}, {columns: 3}, {input: 'relative.pdf'}, {output: 'relative.epub'},
      {input: '//remote/share/a.pdf'}, {output: file('x.txt')}, {extra: 'unexpected'}]
      .map(fields => ({jobs: [valid, {...valid, ...fields}]}))];
  const [parse, oversized, unknown, ...rest] = mcp(['{', 'x'.repeat(1048577), call(1, {}, 'unknown'),
    call(undefined, {jobs: [valid]}), call(2, {...valid, title: {}}, singleTool),
    ...invalid.map((args, i) => call(i + 3, args)), rpc('live', 'ping')]);
  assert.deepEqual([parse.error.code, oversized.error.code, unknown.error.code], [-32700, -32700, -32602]);
  assert.equal(rest.pop().id, 'live');
  assert.equal(rest.length, invalid.length + 1);
  for (const {result} of rest) {
    assert.equal(result.isError, true);
    assert.ok(result.structuredContent.error.code);
    assert.ok(!JSON.stringify(result).includes(root));
  }
  await missing('forbidden.epub');
});

test('links, non-files and missing directories fail closed', async () => {
  await fs.symlink(file('paper 书.pdf'), file('alias.pdf'));
  await fs.symlink(dir, file('alias'));
  await fs.symlink(file('target.epub'), file('link.epub'));
  await fs.mkdir(file('folder.pdf'));
  await fs.copyFile(file('paper 书.pdf'), file('original.pdf'));
  await fs.link(file('original.pdf'), file('hard.pdf'));
  const jobs = ['alias.pdf', 'alias/paper 书.pdf', 'folder.pdf', 'hard.pdf'].map((input, i) => job(input, i + '.epub'));
  jobs.push(...['alias/new.epub', 'link.epub', 'missing/new.epub'].map(output => job('paper 书.pdf', output)));
  const report = await batch({jobs}, 1);
  assert.equal(report.failed, jobs.length);
  assert.deepEqual(report.results.map(r => r.error.code),
    [...Array(5).fill('UNSAFE_PATH'), 'OUTPUT_EXISTS', 'OUTPUT_DIRECTORY']);
  await fs.symlink(file('jobs.json'), file('alias.json'));
  assert.equal(JSON.parse(run(cli, ['batch', file('alias.json')], 2)).error.code, 'UNSAFE_PATH');
  await missing('target.epub');
  await missing('new.epub');
});

test('concurrent CLI processes publish one complete file exclusively', async () => {
  const args = [file('paper 书.pdf'), file('race.epub')];
  const results = await Promise.allSettled([1, 2].map(() => promisify(execFile)(cli, args, options)));
  assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
  assert.match(results.find(r => r.reason).reason.stderr, /exists/);
  assert.equal(JSON.parse(results.find(r => r.value).value.stdout).outputSha256, sha(await fs.readFile(args[1])));
});

test('original manifest and job paths reject erased components before any job runs', async () => {
  const good = job('./paper 书.pdf', './never.epub');
  await fs.symlink(file('paper 书.pdf'), file('file-link'));
  await fs.writeFile(file('paths.json'), JSON.stringify({jobs: [good]}));
  for (const prefix of ['file-link/../', 'paper 书.pdf/../', 'missing/../', './/', '././']) {
    const invalid = JSON.parse(run(cli, ['batch', 'files/' + prefix + 'paths.json'], 2));
    assert.equal(invalid.error.code, 'INVALID_PATH');
    for (const bad of [job(prefix + 'paper 书.pdf', 'other.epub'), job('paper 书.pdf', prefix + 'other.epub')]) {
      const report = await batch({jobs: [good, bad]}, 2);
      assert.equal(report.error.code, 'INVALID_PATH');
    }
  }
  await missing('never.epub');
  await missing('other.epub');
  assert.equal(JSON.parse(run(cli, ['./files/paper 书.pdf', './files/plain.epub'])).pages, 2);
  assert.equal((await batch({jobs: [job('./paper 书.pdf', './relative.epub')]}, 0)).succeeded, 1);
});

test('MCP validates metadata before dispatch and ignores tool notifications', async () => {
  const args = absolute(job('paper 书.pdf', 'meta.epub'));
  const invalid = [false, null, [], 0, 'bad'].map((_meta, i) =>
    rpc(i, 'tools/call', {name: singleTool, arguments: args, _meta}));
  invalid.push(rpc(5, 'tools/call', {name: batchTool, arguments: {jobs: [args]}, _meta: false}));
  const replies = mcp([...invalid, call(undefined, args, singleTool), call(undefined, {jobs: [args]}),
    rpc(6, 'tools/call', {name: singleTool, arguments: {...args, output: file('valid-meta.epub')}, _meta: {}})]);
  assert.equal(replies.length, invalid.length + 1);
  assert.equal(replies.pop().result.isError, false);
  for (const reply of replies) assert.equal(reply.error.code, -32602);
  await missing('meta.epub');
});

test('CLI and MCP fail mixed scans with page numbers, retaining genuine blank pages', async () => {
  await fs.writeFile(file('mixed.pdf'), await mixedScan());
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Readable text', {x: 80, y: 500});
  pdf.addPage();
  await fs.writeFile(file('blank.pdf'), await pdf.save());
  pdf.addPage().drawRectangle({x: 20, y: 80, width: 50, height: 80});
  await fs.writeFile(file('vector.pdf'), await pdf.save());
  const scan = job('mixed.pdf', 'mixed.epub');
  const {results} = await batch({jobs: [scan, job('blank.pdf', 'blank.epub'), job('vector.pdf', 'vector.epub')]}, 1);
  assert.equal(results[0].error.code, 'NO_TEXT');
  assert.match(results[0].error.message, /Image pages without extracted body text: 2, 3\./);
  assert.equal(results[1].status, 'success');
  assert.match(results[1].warnings.join(' '), /Page 2 contains no extracted body text/);
  assert.match(results[2].error.message, /Pages without extracted body text that may contain graphics: 3\./);
  const [reply] = mcp([call(1, absolute(scan), singleTool)]);
  assert.equal(reply.result.isError, true);
  assert.deepEqual(reply.result.structuredContent.error, results[0].error);
  await missing('mixed.epub');
  await missing('vector.epub');
});

test('publisher rejects parent and file substitutions and cleans only its own entries', async t => {
  for (const step of ['preflight', 'open', 'link', 'unlink', 'temp', 'target']) {
    await t.test(step, async () => {
      const dest = file('race-' + step);
      const old = dest + '.original';
      const other = dest + '.replacement';
      await fs.mkdir(dest);
      await fs.mkdir(other);
      const preload = new URL('./publish-race.mjs', import.meta.url).href;
      const result = spawnSync(cli, [file('paper 书.pdf'), path.join(dest, 'book.epub')], {
        ...options, env: {...env, NODE_OPTIONS: '--import=' + preload, RACE_DIR: dest, RACE_STEP: step},
      });
      assert.ifError(result.error);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /stable local files/);
      if (step !== 'temp' && step !== 'target') assert.deepEqual(await fs.readdir(old), []);
      const entries = await fs.readdir(dest);
      if (step === 'preflight') return assert.deepEqual(entries, []);
      assert.equal(entries.length, 1);
      if (step === 'target') assert.equal(entries[0], 'book.epub');
      else assert.match(entries[0], /^\.inkbook-.*\.tmp$/);
      assert.equal(await fs.readFile(path.join(dest, entries[0]), 'utf8'), 'unrelated');
    });
  }
});

test('invalid spellings never reach filesystem inspection or open', async t => {
  const local = installed ? path.resolve(installed, '../inkbook-reflow/bin/local.mjs') : path.resolve('bin/local.mjs');
  const {convertLocal, convertManifest} = await import(local);
  const inspect = t.mock.method(fs, 'lstat', () => assert.fail('unexpected path inspection'));
  const open = t.mock.method(fs, 'open', () => assert.fail('unexpected file open'));
  const invalid = {code: 'INVALID_PATH'};
  await assert.rejects(convertManifest('node_modules/.bin/vite/../../../package.json'), invalid);
  await assert.rejects(convertLocal(job('files/missing/../paper.pdf', 'book.epub')), invalid);
  await assert.rejects(convertLocal(job('paper.pdf', 'files/./book.epub')), invalid);
  await assert.rejects(convertLocal(job(file('paper 书.pdf'), dir + '//book.epub'), {absolute: true}), invalid);
  assert.equal(inspect.mock.callCount(), 0);
  assert.equal(open.mock.callCount(), 0);
});

test('macOS accepts only the trusted system temp alias', {skip: process.platform !== 'darwin'}, async () => {
  const temp = await fs.mkdtemp('/tmp/inkbook-alias-');
  try {
    const input = temp + '/input.pdf';
    const output = temp + '/book.epub';
    await fs.copyFile(file('paper 书.pdf'), input);
    await fs.writeFile(temp + '/jobs.json', JSON.stringify({jobs: [job('./input.pdf', './book.epub')]}));
    const report = JSON.parse(run(cli, ['batch', temp + '/jobs.json']));
    assert.equal(report.results[0].output, output);
    assert.equal(sha(await fs.readFile(output)), report.results[0].outputSha256);
    await fs.symlink(temp, temp + '/tmp');
    assert.equal(JSON.parse(run(cli, ['batch', temp + '/tmp/jobs.json'], 2)).error.code, 'UNSAFE_PATH');
    assert.equal(JSON.parse(run(cli, ['batch', temp + '/tmp/../jobs.json'], 2)).error.code, 'INVALID_PATH');
  } finally {
    await fs.rm(temp, {recursive: true, force: true});
  }
});
