import { cp, mkdir, readFile } from 'node:fs/promises';

const engine = new URL('../node_modules/@superdoc/docx-engine/', import.meta.url);
const editor = new URL('../node_modules/superdoc/', import.meta.url);
const { version } = JSON.parse(await readFile(new URL('package.json', engine), 'utf8'));
const installed = JSON.parse(await readFile(new URL('package.json', editor), 'utf8'));

if (installed.dependencies['@superdoc/docx-engine'] !== version) {
  throw new Error('The installed engine differs from the selected editor dependency.');
}

const notices = new URL('../dist/licenses/', import.meta.url);
await mkdir(notices, { recursive: true });
await Promise.all([
  cp(new URL('NOTICE', editor), new URL('SuperDoc-NOTICE.txt', notices)),
  cp(new URL('LICENSE', editor), new URL('SuperDoc-LICENSE.txt', notices)),
  cp(new URL('DOCX-ENGINE-LICENSE.md', engine), new URL('DOCX-ENGINE-LICENSE.md', notices)),
  cp(new URL('NOTICE.md', engine), new URL('DOCX-ENGINE-NOTICE.md', notices)),
  cp(new URL('THIRD_PARTY_NOTICES', engine), new URL('THIRD_PARTY_NOTICES', notices), { recursive: true }),
]);
