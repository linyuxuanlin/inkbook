// Loaded only by the race tests. Substitute real directory entries at the
// filesystem call boundary, without relying on timing or production hooks.
import fs from 'node:fs/promises';
import path from 'node:path';

const {RACE_DIR: dir, RACE_STEP: step} = process.env;
const publisher = process.argv[1]?.endsWith('/publish.mjs');
const old = dir + '.original';
const other = dir + '.replacement';
const replace = async () => {
  await fs.rename(dir, old);
  await fs.rename(other, dir);
};

if (publisher && ['open', 'link', 'unlink'].includes(step)) {
  const original = fs[step];
  let swapped = false;
  fs[step] = async (name, ...args) => {
    if (!swapped && path.basename(name).startsWith('.inkbook-')) {
      swapped = true;
      await fs.writeFile(path.join(other, path.basename(name)), 'unrelated');
      await replace();
    }
    return original(name, ...args);
  };
} else if (publisher && ['temp', 'target'].includes(step)) {
  const link = fs.link;
  fs.link = async (temp, target) => {
    await link(temp, target);
    const name = step === 'temp' ? temp : target;
    await fs.unlink(name);
    await fs.writeFile(name, 'unrelated');
  };
} else if (!publisher && step === 'preflight') {
  const open = fs.open;
  fs.open = async (name, ...args) => {
    const handle = await open(name, ...args);
    if (name === dir) await replace();
    return handle;
  };
}
