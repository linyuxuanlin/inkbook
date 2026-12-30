import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import test from 'node:test';
import {publicFiles, validatePackage, verifyArchive} from '../scripts/package.mjs';

test('package metadata and public file list agree with the release', validatePackage);

test('archive checks reject extra, missing, duplicate, changed and linked files', t => {
  const dir = mkdtempSync(join(tmpdir(), 'inkbook archive '));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const archive = join(dir, 'test.tgz');
  const names = publicFiles.map(file => 'package/' + file);
  for (const file of publicFiles) {
    const target = join(dir, 'package', file);
    mkdirSync(dirname(target), {recursive: true});
    copyFileSync(file, target);
  }
  function check(files) {
    execFileSync('tar', ['-czf', archive, ...files], {cwd: dir});
    verifyArchive(archive);
  }
  check(names);
  const extra = 'package/unlisted.txt';
  writeFileSync(join(dir, extra), 'unexpected');
  assert.throws(() => check([...names, extra]), /Unexpected/);
  assert.throws(() => check(names.slice(1)), /missing/);
  assert.throws(() => check([...names, names[0]]), /duplicate/);
  const readme = join(dir, 'package/README.md');
  writeFileSync(readme, 'changed');
  assert.throws(() => check(names), /Archive differs from source/);
  rmSync(readme);
  symlinkSync('LICENSE', readme);
  assert.throws(() => check(names), /regular files/);
});
