import fs from 'node:fs/promises';
import path from 'node:path';
import {LocalError} from './jobs.mjs';

export const unsafe = () => new LocalError('UNSAFE_PATH', 'Use stable local files and directories without links.');
export const identity = stat => stat.dev + ':' + stat.ino;

// Only validated paths enter here. Accept the exact root-owned macOS aliases.
export async function resolveFile(base, file) {
  const resolved = path.resolve(base, file);
  const alias = process.platform === 'darwin' && resolved.match(/^\/(tmp|var)\//)?.[1];
  if (!alias) return resolved;
  const name = '/' + alias;
  const stat = await fs.lstat(name);
  if (!stat.isSymbolicLink() || stat.uid !== 0 || await fs.readlink(name) !== 'private/' + alias)
    throw unsafe();
  return '/private' + resolved;
}

export async function checkParents(file) {
  const root = path.parse(file).root;
  let dir = root;
  let stat = await fs.lstat(root, {bigint: true});
  for (const name of path.dirname(file).slice(root.length).split(path.sep)) {
    if (!name) continue;
    dir = path.join(dir, name);
    stat = await fs.lstat(dir, {bigint: true});
    if (!stat.isDirectory()) throw unsafe();
  }
  return identity(stat);
}
