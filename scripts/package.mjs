import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import pkg from '../package.json' with {type: 'json'};

// Keep this independent of npm's "files" and its automatically included files.
const runtime = [
  'bin/inkbook.mjs', 'bin/mcp.mjs', 'bin/local.mjs', 'bin/paths.mjs',
  'bin/publish.mjs', 'bin/convert.mjs', 'bin/jobs.mjs', 'src/core.mjs',
  'public/ai-tool.json', 'public/llms.txt',
];
export const publicFiles = [...runtime, 'package.json', 'README.md', 'LICENSE'];
export const archiveName = `${pkg.name}-${pkg.version}.tgz`;
export const tag = 'v' + pkg.version;
export const sha256 = data => createHash('sha256').update(data).digest('hex');

export function validatePackage() {
  assert.equal(pkg.name, 'inkbook-reflow');
  assert.equal(pkg.private, true);
  assert.match(pkg.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, 'Expected a stable release version');
  assert.deepEqual(pkg.files.toSorted(), runtime.toSorted(), 'Review changes to the public file list');
  assert.deepEqual(pkg.bin, {inkbook: 'bin/inkbook.mjs', 'inkbook-mcp': 'bin/mcp.mjs'});
  const lock = JSON.parse(readFileSync('package-lock.json'));
  for (const entry of [lock, lock.packages['']]) {
    assert.equal(entry.name, pkg.name);
    assert.equal(entry.version, pkg.version, 'Stale package-lock.json version');
  }
  const spec = JSON.parse(readFileSync('public/ai-tool.json'));
  assert.equal(spec.version, pkg.version, 'Stale ai-tool.json version');
  assert.equal(spec.releases, 'https://github.com/linyuxuanlin/inkbook/releases');
  assert.ok(spec.interfaces.cli.installation.includes('./' + archiveName), 'Stale CLI installation command');
}

export function npm(cwd, ...args) {
  const flags = ['--offline', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'];
  return execFileSync(process.execPath, [process.env.npm_execpath, ...flags, ...args], {cwd, encoding: 'utf8'}).trim();
}

export function verifyArchive(archive) {
  const tar = (...args) => execFileSync('tar', args, {env: {...process.env, LC_ALL: 'C'}});
  const names = tar('-tzf', archive).toString().replace(/\n$/, '').split('\n');
  assert.deepEqual(names.sort(), publicFiles.map(file => 'package/' + file).sort(),
    'Unexpected, duplicate or missing npm package files');
  const entries = tar('-tvzf', archive).toString().trimEnd().split('\n');
  assert.ok(entries.length === names.length && entries.every(line => line.startsWith('-')),
    'Only regular files are permitted');
  // Inspect the actual bytes without extracting any archive paths onto disk.
  for (const file of publicFiles) {
    assert.equal(sha256(tar('-xOzf', archive, 'package/' + file)), sha256(readFileSync(file)),
      'Archive differs from source: ' + file);
  }
}
