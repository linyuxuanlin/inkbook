import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {access, constants, mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {archiveName, npm, sha256, validatePackage, verifyArchive} from '../scripts/package.mjs';

assert.ok(process.argv.length <= 3, 'Usage: npm run test:pack -- [archive.tgz]');
validatePackage();
const temp = await mkdtemp(path.join(tmpdir(), 'inkbook package '));
try {
  const input = process.argv[2];
  const archive = input ? path.resolve(input) : path.join(temp, archiveName);
  if (!input) assert.equal(npm('.', 'pack', '--pack-destination', temp), archiveName);
  const digest = sha256(await readFile(archive));
  verifyArchive(archive);
  const sums = path.join(path.dirname(archive), 'SHA256SUMS');
  if (input) {
    const expected = await readFile(sums, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (expected !== undefined) assert.equal(expected, digest + '  ' + path.basename(archive) + '\n', 'Invalid SHA256SUMS');
  }
  const prefix = path.join(temp, 'inkbook-tools');
  console.log('Installing and testing ' + path.basename(archive) + ' offline');
  npm(temp, 'install', '--prefix', prefix, archive);
  const bin = path.join(prefix, 'node_modules', '.bin');
  for (const name of ['inkbook', 'inkbook-mcp']) await access(path.join(bin, name), constants.X_OK);
  execFileSync(process.execPath, ['--test', 'tests/local.test.mjs'], {
    stdio: 'inherit',
    env: {...process.env, INKBOOK_PACK_BIN: bin},
  });
  assert.equal(sha256(await readFile(archive)), digest, 'Archive changed during testing');
  console.log('Verified ' + path.basename(archive) + '  SHA-256 ' + digest);
} finally {
  await rm(temp, {recursive: true, force: true});
}
