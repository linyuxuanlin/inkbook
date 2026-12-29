// Private one-shot child. Never chdir or resolve the relative names below.
// POSIX pins cwd even when its ancestors are renamed. Node has no portable
// conditional unlink, so the directory must still be private and stable.
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {LocalError, publicError} from './jobs.mjs';
import {checkParents, identity, unsafe} from './paths.mjs';

async function publish({file, parent, bytes}) {
  const target = path.basename(file);
  const temp = '.inkbook-' + randomUUID() + '.tmp';
  const stat = name => fs.lstat(name, {bigint: true});
  async function verifyParent() {
    if (identity(await stat('.')) !== parent || await checkParents(file) !== parent) throw unsafe();
  }

  await verifyParent();
  const handle = await fs.open(temp, 'wx', 0o600);
  let linked = false;
  let staged = true;
  try {
    const id = identity(await handle.stat({bigint: true}));
    async function verify(name, links) {
      const entry = await stat(name);
      if (identity(entry) !== id || !entry.isFile() || entry.nlink !== links) throw unsafe();
    }
    // Use the still-open inode for ownership checks, even on rollback. Never
    // follow an absolute parent path to remove an entry after substitution.
    async function removeOwn(name) {
      if (identity(await stat(name)) === id) await fs.unlink(name);
    }
    try {
      await verifyParent();
      await verify(temp, 1n);
      await handle.writeFile(bytes);
      await handle.sync();
      await verifyParent();
      await verify(temp, 1n);
      await fs.link(temp, target);
      linked = true;
      await verifyParent();
      await verify(target, 2n);
      await verify(temp, 2n);
      await fs.unlink(temp);
      staged = false;
      await verify(target, 1n);
      await verifyParent();
    } catch (error) {
      try {
        if (linked) await removeOwn(target);
      } finally {
        if (staged) await removeOwn(temp);
      }
      throw error;
    }
  } finally {
    await handle.close();
  }
}

process.once('message', async job => {
  try {
    await publish(job);
    process.send({ok: true});
  } catch (error) {
    if (error.code === 'EEXIST') error = new LocalError('OUTPUT_EXISTS', 'Output exists. Choose a new .epub path.');
    if (!(error instanceof LocalError))
      error = new LocalError('OUTPUT_WRITE', 'Cannot save EPUB. Check permissions, space and hard link support.');
    process.send({error: publicError(error)});
  }
});
