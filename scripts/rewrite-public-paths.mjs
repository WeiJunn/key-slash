import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = path.resolve('dist');
const rootAssetPattern =
  /(["'`])\/(sprites|assets)\/|url\((\s*)\/(sprites|assets)\//g;
let rewrittenFiles = 0;

export function rewritePublicAssetPaths(source) {
  return source.replace(
    rootAssetPattern,
    (match, quote, quotedType, whitespace, urlType) => {
      if (quote) return `${quote}${quotedType}/`;
      return `url(${whitespace}${urlType}/`;
    },
  );
}

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(filePath);
      continue;
    }
    if (!/\.(js|css|html)$/.test(entry.name)) continue;

    const source = await readFile(filePath, 'utf8');
    const output = rewritePublicAssetPaths(source);
    if (output === source) continue;

    await writeFile(filePath, output);
    rewrittenFiles += 1;
  }
}

async function main() {
  await walk(distDir);
  console.log(`Rewrote public asset paths for relative hosting in ${rewrittenFiles} file(s).`);
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  await main();
}
