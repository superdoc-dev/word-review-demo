import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const names = ['superdoc', '@superdoc/docx-engine'];
for (const name of names) {
  const installed = JSON.parse(await readFile(new URL(`../node_modules/${name}/package.json`, import.meta.url), 'utf8')).version;
  const stable = execFileSync('npm', ['view', name, 'dist-tags.latest', '--fetch-retries=0'], { encoding: 'utf8' }).trim();
  if (installed !== stable) console.log(`::warning::${name} ${installed} is installed. Stable release is ${stable}. Requalify the editor and engine before release.`);
  else console.log(`${name} ${installed} matches the official stable release.`);
}
