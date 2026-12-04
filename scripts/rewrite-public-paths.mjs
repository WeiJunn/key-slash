import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const distDir = path.resolve('dist');
const rootAssetPattern = /(["'`])\/(sprites|assets)\//g;
let rewrittenFiles = 0;

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(filePath);
      continue;
    }
    if (!/\.(js|css|html)$/.test(entry.name)) continue;

    const source = await readFile(filePath, 'utf8');
    const output = source.replace(rootAssetPattern, '$1$2/');
    if (output === source) continue;

    await writeFile(filePath, output);
    rewrittenFiles += 1;
  }
}

await walk(distDir);
console.log(`Rewrote public asset paths for relative hosting in ${rewrittenFiles} file(s).`);
