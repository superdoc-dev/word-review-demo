import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const editor = JSON.parse(readFileSync(new URL('node_modules/superdoc/package.json', import.meta.url), 'utf8'));
const engine = editor.dependencies['@superdoc/docx-engine'];

export default defineConfig({
  define: {
    __EDITOR_VERSION__: JSON.stringify(editor.version),
    __ENGINE_VERSION__: JSON.stringify(engine),
  },
  plugins: [{
    name: 'redline-desk-html',
    transformIndexHtml(html, { path }) {
      let shell = readFileSync(new URL('src/shell.html', import.meta.url), 'utf8');
      if (path.startsWith('/open/')) {
        shell = shell
          .replace('Northstar acquisition.docx</h1>', 'Your document</h1>')
          .replace('href="/open/">Open DOCX', 'href="/">Open sample')
          .replace('Northstar acquisition.docx', 'No document open')
          .replace('Opening sample…', 'No document open')
          .replace('id="open-box" hidden', 'id="open-box"')
          .replace('id="reset" type="button"', 'id="reset" type="button" hidden');
      }
      return html.replace('<!-- workspace-shell -->', shell);
    },
  }],
  resolve: { dedupe: ['superdoc'] },
  build: {
    rollupOptions: {
      input: { sample: resolve('index.html'), local: resolve('open/index.html') },
    },
  },
});
