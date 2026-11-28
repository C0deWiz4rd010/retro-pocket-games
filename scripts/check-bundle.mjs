import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('.vite/manifest.json', dist), 'utf8'));
const visited = new Set();
const files = new Set();

function walk(id) {
  if (visited.has(id)) return;
  visited.add(id);
  const chunk = manifest[id];
  if (!chunk) throw new Error('Missing manifest entry ' + id);
  files.add(chunk.file);
  for (const css of chunk.css ?? []) files.add(css);
  for (const dependency of chunk.imports ?? []) walk(dependency);
}

walk('index.html');
if ([...files].some((file) => /(^|\/)pixi-/.test(file))) {
  throw new Error('The launcher statically depends on PixiJS.');
}
for (const [extension, limit] of [
  ['.js', 60_000],
  ['.css', 13_000],
]) {
  const size = [...files]
    .filter((file) => file.endsWith(extension))
    .reduce((sum, file) => sum + gzipSync(readFileSync(new URL(file, dist))).length, 0);
  console.info(extension + ' entry assets: ' + size + ' / ' + limit + ' gzip bytes');
  if (!size || size > limit) process.exitCode = 1;
}
