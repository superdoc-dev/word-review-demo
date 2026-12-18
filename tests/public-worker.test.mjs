import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import worker from '../worker/public.js';

const folder = new URL('../dist-public/', import.meta.url);
const domain = 'https://viclaw.superdoc.dev';
const environment = {
  ASSETS: {
    async fetch(request) {
      const path = new URL(request.url).pathname.slice(1);
      const name = path.endsWith('/') || !path ? path + 'index.html' : path;
      try {
        const file = await readFile(new URL(name, folder));
        const headers = name.endsWith('.html') ? { 'Content-Type': 'text/html' } : {};
        return new Response(request.method === 'HEAD' ? null : file, { headers });
      } catch {
        return new Response('Not found', { status: 404 });
      }
    },
  },
};
const fetchPath = (path, init) => worker.fetch(new Request(domain + path, init), environment);

test('builds anonymous, navigable public routes without invitation assets', async () => {
  const publicHome = await fetchPath('/');
  const html = await publicHome.text();
  assert.equal(publicHome.status, 200);
  assert.match(html, /href="\/sample\/"/);
  assert.match(html, /property="og:image" content="https:\/\/viclaw\.superdoc\.dev\/art\/redline-desk-share\.png"/);
  assert.match(html, /name="twitter:image" content="https:\/\/viclaw\.superdoc\.dev\/art\/redline-desk-share\.png"/);
  assert.match(html, /rel="icon" href="\/favicon\.svg"/);
  assert.match(html, /github\.com\/superdoc-dev\/word-review-demo/);
  assert.doesNotMatch(html, /noindex|Private preview/);
  const sample = await fetchPath('/sample/');
  const sampleHtml = await sample.text();
  assert.match(sampleHtml, /body data-workspace="sample"/);
  assert.match(sampleHtml, /property="og:image" content="https:\/\/viclaw\.superdoc\.dev\/art\/redline-desk-share\.png"/);
  assert.match(sampleHtml, /rel="icon" href="\/favicon\.ico"/);
  assert.match(sample.headers.get('Content-Security-Policy'), /frame-src https:\/\/www\.superdoc\.dev/);
  const local = await fetchPath('/open/');
  assert.match(await local.text(), /body data-workspace="local"/);
  assert.equal(local.headers.get('X-Robots-Tag'), 'noindex');
  assert.doesNotMatch(local.headers.get('Content-Security-Policy'), /frame-src/);
  for (const path of ['/invite/', '/invite/accept.js', '/invite/session', '/anything-else']) {
    assert.equal((await fetchPath(path)).status, 404);
  }
  assert.equal((await fetchPath('/sample/', { method: 'POST', body: 'file' })).status, 405);
  assert.equal((await fetchPath('/review/')).headers.get('Location'), '/');
  for (const asset of ['/favicon.ico', '/favicon.svg', '/art/redline-desk-share.png', '/art/share.png']) {
    assert.equal((await fetchPath(asset, { method: 'HEAD' })).status, 200);
  }
});

test('revalidates HTML and only gives immutable caching to hashed assets', async () => {
  const files = await readdir(new URL('assets/', folder));
  const filename = files.find(name => /^main-[\w-]{8,}\.js$/.test(name));
  assert.ok(filename);
  const asset = await fetchPath('/assets/' + filename, { method: 'HEAD' });
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('Cache-Control'), /immutable/);
  assert.equal((await fetchPath('/startup.js')).headers.get('Cache-Control'), 'no-cache');
  for (const path of ['/', '/sample/', '/open/']) {
    assert.equal((await fetchPath(path)).headers.get('Cache-Control'), 'public, no-cache, no-transform');
  }
  assert.equal((await fetchPath('/assets/missing-abcdefgh.js')).headers.get('Cache-Control'), 'no-cache');
});
