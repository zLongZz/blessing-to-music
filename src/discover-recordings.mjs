import { realpath, stat, readdir, lstat } from 'node:fs/promises';
import { join, relative, extname } from 'node:path';
const GIB = 1024 ** 3;
const AUDIO_EXTENSIONS = new Set(['.wav', '.wave', '.m4a', '.mp3', '.aac', '.aif', '.aiff', '.caf', '.flac', '.mp4']);

export async function discoverRecordings(source) {
  const root = await realpath(source);
  if (!(await stat(root)).isDirectory()) throw new Error('--source must be a directory');
  const files = [];
  const skipped = [];
  const walk = async folder => {
    const entries = (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      const path = join(folder, entry.name);
      const relativePath = relative(root, path);
      if (entry.isSymbolicLink()) { skipped.push({ relativePath, reason: 'symlink-not-followed' }); continue; }
      if (entry.name.startsWith('.')) { skipped.push({ relativePath, reason: 'hidden-entry' }); continue; }
      if (entry.isDirectory()) { await walk(path); continue; }
      if (!entry.isFile() || !AUDIO_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        skipped.push({ relativePath, reason: 'unsupported-entry' }); continue;
      }
      const info = await lstat(path);
      if (info.size === 0 || info.size > 2 * GIB) {
        skipped.push({ relativePath, reason: 'empty-or-over-2GiB' }); continue;
      }
      files.push({ path, relativePath, bytes: info.size, mtimeMs: info.mtimeMs });
    }
  };
  await walk(root);
  return { root, files, skipped };
}
