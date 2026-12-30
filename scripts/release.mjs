import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {archiveName, npm, publicFiles, sha256, tag, validatePackage} from './package.mjs';

const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trim();
function checkSource(commit) {
  assert.equal(git('rev-parse', 'HEAD'), commit, 'HEAD changed during preparation');
  assert.ok(!git('status', '--porcelain', '--untracked-files=all'), 'Commit changes before preparing a release');
  if (git('tag', '--list', tag)) {
    assert.equal(git('rev-parse', 'refs/tags/' + tag + '^{commit}'), commit, tag + ' already points elsewhere');
  }
}

let temp;
try {
  const commit = git('rev-parse', '--verify', 'HEAD');
  checkSource(commit);
  validatePackage();
  assert.ok(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === tag),
    'Expected release tag ' + tag);
  const destination = join('release', tag);
  mkdirSync('release', {recursive: true});
  assert.ok(lstatSync('release').isDirectory(), 'Use a local release directory without links');
  assert.ok(!lstatSync(destination, {throwIfNoEntry: false}), destination + ' exists. Move it aside before rebuilding.');
  console.log(`Preparing ${tag} from ${commit}`);
  temp = mkdtempSync('release/.prepare-');
  // Never copy the working directory, ignored files or symlink targets.
  const source = join(temp, 'source');
  const assets = join(temp, 'assets');
  mkdirSync(assets);
  for (const file of publicFiles) {
    const [mode, type, oid] = git('ls-tree', commit, '--', file).split(/[ \t]/);
    assert.ok(type === 'blob' && ['100644', '100755'].includes(mode), 'Expected a committed file: ' + file);
    const target = join(source, file);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, execFileSync('git', ['cat-file', 'blob', oid]), {mode: parseInt(mode, 8) & 0o777});
  }
  execFileSync(process.execPath, ['--test', 'tests/site.test.mjs'], {stdio: 'inherit'});
  const archive = join(assets, archiveName);
  assert.equal(npm(source, 'pack', '--pack-destination', '../assets'), archiveName);
  const sums = sha256(readFileSync(archive)) + '  ' + archiveName + '\n';
  writeFileSync(join(assets, 'SHA256SUMS'), sums);
  execFileSync(process.execPath, ['tests/pack.mjs', archive], {stdio: 'inherit'});
  checkSource(commit);
  assert.deepEqual(readdirSync(assets).sort(), ['SHA256SUMS', archiveName]);
  renameSync(assets, destination);
  console.log(`Prepared ${destination}/ from ${commit}\n${sums}Nothing uploaded.`);
} catch (error) {
  console.error('Release preparation failed. ' + error.message);
  process.exitCode = 1;
} finally {
  if (temp) rmSync(temp, {recursive: true, force: true});
}
