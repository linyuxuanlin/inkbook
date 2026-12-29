import {execFileSync} from 'node:child_process';
import {access, constants, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const temp = await mkdtemp(path.join(tmpdir(), 'inkbook package '));
try {
  const npm = (...args) => execFileSync(process.execPath,
    [process.env.npm_execpath, '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...args],
    {encoding: 'utf8'});
  const archive = npm('pack', '--silent', '--pack-destination', temp).trim();
  const prefix = path.join(temp, 'inkbook-tools');
  npm('install', '--prefix', prefix, path.join(temp, archive));
  const bin = path.join(prefix, 'node_modules', '.bin');
  for (const name of ['inkbook', 'inkbook-mcp']) await access(path.join(bin, name), constants.X_OK);
  execFileSync(process.execPath, ['--test', 'tests/local.test.mjs'], {
    stdio: 'inherit',
    env: {...process.env, INKBOOK_PACK_BIN: bin},
  });
} finally {
  await rm(temp, {recursive: true, force: true});
}
