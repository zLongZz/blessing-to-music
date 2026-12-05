#!/usr/bin/env node
import { readFile } from 'node:fs/promises';

if (process.argv.length === 3 && process.argv[2] === '--version') {
  const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
  console.log(pkg.version);
} else {
  await import('./research/text-to-music-cli.mjs');
}
