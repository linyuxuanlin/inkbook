import fs, {constants} from 'node:fs/promises';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {MAX_PDF_BYTES} from '../src/core.mjs';
import {LocalError, publicError, validateJob, validateBatch, validatePath, MAX_MANIFEST} from './jobs.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const existing = () => new LocalError('OUTPUT_EXISTS', 'Output exists. Choose a new .epub path.');
const unsafe = () => new LocalError('UNSAFE_PATH', 'Use regular local files and directories without links.');

// macOS exposes its temporary directories through these system aliases.
function resolveFile(base, file) {
  const resolved = path.resolve(base, file);
  return process.platform === 'darwin' ? resolved.replace(/^\/(tmp|var)\//, '/private/$1/') : resolved;
}

async function checkParents(file) {
  const root = path.parse(file).root;
  let dir = root;
  for (const name of path.dirname(file).slice(root.length).split(path.sep)) {
    dir = path.join(dir, name);
    if (!(await fs.lstat(dir)).isDirectory()) throw unsafe();
  }
}

async function readLocal(file, manifest = false) {
  const max = manifest ? MAX_MANIFEST : MAX_PDF_BYTES;
  const check = stat => {
    if (!stat.isFile() || stat.nlink !== 1) throw unsafe();
    if (stat.size > max) throw manifest
      ? new LocalError('MANIFEST_LIMIT', 'Maximum manifest size is 256 KiB.')
      : new LocalError('SIZE_LIMIT', 'Maximum 100 MB. Split the PDF first.');
  };
  try {
    await checkParents(file);
    const initial = await fs.lstat(file);
    check(initial);
    const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await handle.stat();
      check(stat);
      if (stat.dev !== initial.dev || stat.ino !== initial.ino) throw unsafe();
      // Bound the read even if a file grows while it is open.
      const bytes = new Uint8Array(stat.size);
      let offset = 0;
      while (offset < bytes.length) {
        const {bytesRead} = await handle.read(bytes, offset, bytes.length - offset);
        if (!bytesRead) throw unsafe();
        offset += bytesRead;
      }
      const end = await handle.stat();
      if (end.size !== stat.size || end.ctimeMs !== stat.ctimeMs) throw unsafe();
      return bytes;
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof LocalError) throw error;
    throw manifest ? new LocalError('MANIFEST_READ', 'Cannot read the manifest. Check the path and permissions.')
      : new LocalError('INPUT_READ', 'Cannot read the PDF. Check the path and permissions.');
  }
}

async function checkOutput(file) {
  try { await checkParents(file); }
  catch (error) {
    if (error instanceof LocalError) throw error;
    throw new LocalError('OUTPUT_DIRECTORY', 'Choose an existing, accessible output directory.');
  }
  try { await fs.lstat(file); }
  catch (error) {
    if (error.code === 'ENOENT') return;
    throw new LocalError('OUTPUT_ACCESS', 'Cannot check the output location.');
  }
  throw existing();
}

async function publish(file, bytes, warnings) {
  const temp = path.join(path.dirname(file), '.inkbook-' + randomUUID() + '.tmp');
  let created = false;
  try {
    await checkParents(file);
    const handle = await fs.open(temp, 'wx', 0o600);
    created = true;
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    // A same-directory hard link publishes complete bytes only if the name is free.
    await fs.link(temp, file);
  } catch (error) {
    if (error.code === 'EEXIST') throw existing();
    if (error instanceof LocalError) throw error;
    throw new LocalError('OUTPUT_WRITE', 'Cannot save EPUB. Check permissions, space and hard link support.');
  } finally {
    if (created) {
      try { await fs.unlink(temp); }
      catch { warnings.push('Could not remove the temporary file in the output directory.'); }
    }
  }
}

async function convert(data, {title, lang, columns, input}) {
  const worker = new Worker(new URL('./convert.mjs', import.meta.url), {
    workerData: {data, title: title ?? path.parse(input).name, lang, columns},
    transferList: [data.buffer], stdout: true, stderr: true,
    resourceLimits: {maxOldGenerationSizeMb: 512},
  });
  worker.stdout.resume();
  worker.stderr.resume();
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new LocalError('TIMEOUT', 'Conversion exceeded 120 seconds. Split the PDF first.')), 120_000);
      worker.once('error', () => reject(new LocalError('WORKER_ERROR', 'Check Node.js, installed dependencies and available memory.')));
      worker.once('exit', () => reject(new LocalError('WORKER_EXIT', 'Conversion stopped before completion.')));
      worker.once('message', result => {
        if (result.error) reject(new LocalError(result.error.code, result.error.message));
        else resolve(result);
      });
    });
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

async function runJob(job, base) {
  const input = resolveFile(base, job.input);
  const output = resolveFile(base, job.output);
  await checkOutput(output);
  const data = await readLocal(input);
  if (!Buffer.from(data.buffer, 0, Math.min(data.length, 1024)).includes('%PDF-'))
    throw new LocalError('INVALID_PDF', 'Missing PDF header. Check the input file.');
  const inputSha256 = hash(data);
  const {bytes, ...stats} = await convert(data, job);
  const outputSha256 = hash(bytes);
  await publish(output, bytes, stats.warnings);
  return {output: path.resolve(base, job.output), ...stats, inputSha256, outputSha256};
}

export async function convertLocal(job, {absolute = false} = {}) {
  validateJob(job, absolute);
  return runJob(job, process.cwd());
}

export async function convertBatch(batch, {absolute = false, base = process.cwd()} = {}) {
  validateBatch(batch, absolute);
  const targets = batch.jobs.map(job => resolveFile(base, job.output).normalize('NFC').toLowerCase());
  const seen = new Set();
  const duplicates = new Set();
  for (const target of targets) {
    if (seen.has(target)) duplicates.add(target);
    seen.add(target);
  }
  const results = [];
  let succeeded = 0;
  for (const [index, job] of batch.jobs.entries()) {
    const item = {index, input: job.input, output: job.output};
    try {
      if (duplicates.has(targets[index]))
        throw new LocalError('OUTPUT_COLLISION', 'Multiple jobs target this output. Use distinct paths.');
      const result = await runJob(job, base);
      results.push({...item, ...result, status: 'success'});
      succeeded++;
    } catch (error) {
      results.push({...item, status: 'error', error: publicError(error)});
    }
  }
  return {total: results.length, succeeded, failed: results.length - succeeded, results};
}

export async function convertManifest(file) {
  validatePath(file, '.json');
  const manifest = path.resolve(file);
  const data = await readLocal(resolveFile(process.cwd(), file), true);
  let batch;
  try { batch = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(data)); }
  catch { throw new LocalError('INVALID_JSON', 'Expected a UTF-8 JSON manifest.'); }
  return convertBatch(batch, {base: path.dirname(manifest)});
}
