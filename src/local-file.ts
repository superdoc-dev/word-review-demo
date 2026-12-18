import { strFromU8, unzipSync } from 'fflate';

const MB = 1024 ** 2;
const inspectParts = new Set(['[Content_Types].xml', 'word/document.xml', 'word/settings.xml']);

export async function inspectLocalDocument(file: File) {
  if (!/\.docx$/i.test(file.name)) throw new Error('Choose a Word document with a .docx extension.');
  if (file.size > 25 * MB) throw new Error('Choose a DOCX under 25 MB.');

  let parts: ReturnType<typeof unzipSync>;
  try {
    let total = 0;
    let entries = 0;
    parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter(entry) {
        if (++entries > 4000 || (total += entry.originalSize) > 160 * MB) {
          throw new Error('The Word package is too large.');
        }
        return inspectParts.has(entry.name);
      },
    });
  } catch {
    throw new Error('This Word file could not be read. It may be damaged, encrypted, or too large.');
  }

  if (!parts['word/document.xml'] || !parts['[Content_Types].xml']) {
    throw new Error('This file does not contain a Word document.');
  }

  const parser = new DOMParser();
  const root = parser.parseFromString(strFromU8(parts['word/document.xml']), 'application/xml');
  if (root.documentElement.localName !== 'document' || root.querySelector('parsererror')) {
    throw new Error('The document content is damaged.');
  }

  const settings = parts['word/settings.xml'];
  if (!settings) return { protectedDocument: false };
  const parsed = parser.parseFromString(strFromU8(settings), 'application/xml');
  const protectedDocument = [...parsed.getElementsByTagNameNS('*', 'documentProtection')].some((tag) =>
    [...tag.attributes].some((attr) => attr.localName === 'enforcement' && /^(1|true|on)$/i.test(attr.value)),
  );
  return { protectedDocument };
}
