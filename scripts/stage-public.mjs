import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const origin = 'https://viclaw.superdoc.dev';
const source = 'https://github.com/superdoc-dev/word-review-demo';
const build = new URL('../dist/', import.meta.url);
const output = new URL('../dist-public/', import.meta.url);
const share = '/art/redline-desk-share.png';
const shareAlt = 'Redline Desk finds Seller in a fictional Word agreement and shows Transferor as a tracked replacement, beside the Laser Cat illustration.';
const analyticsReady = process.env.REDLINE_ENABLE_DEMO_ANALYTICS === '1';
const description = 'Review Word agreements in your browser. Try tracked changes, comments and Laser Cat Mode on a fictional deal.';
const previous = process.env.REDLINE_PREVIOUS_PUBLIC_DIST && resolve(process.env.REDLINE_PREVIOUS_PUBLIC_DIST);
if (previous === resolve(fileURLToPath(output))) throw new Error('Keep the previous public build in a separate directory');

function replaceRequired(html, original, replacement) {
  if (!html.includes(original)) throw new Error('The public assembly could not find ' + original);
  return html.replaceAll(original, replacement);
}

const read = (path) => readFile(new URL(path, build), 'utf8');
async function write(path, content) {
  await mkdir(new URL('./', new URL(path, output)), { recursive: true });
  await writeFile(new URL(path, output), content);
}

function page(html, path, index = true) {
  if (index) html = replaceRequired(html, '<meta name="robots" content="noindex, nofollow">', '');
  if (!html.includes(source)) throw new Error('The public source link is missing from ' + path);
  const metadata = [
    `<link rel="canonical" href="${origin}${path}">`,
    ...(path === '/sample/' && analyticsReady ? ['<meta name="redline-demo-analytics" content="enabled">'] : []),
    ...(path === '/open/' ? [] : [
      '<meta property="og:type" content="website">',
      '<meta property="og:title" content="Redline Desk · Review Word agreements">',
      `<meta property="og:description" content="${description}">`,
      `<meta property="og:url" content="${origin}${path}">`,
      `<meta property="og:image" content="${origin}${share}">`,
      '<meta property="og:image:width" content="2400">',
      '<meta property="og:image:height" content="1260">',
      `<meta property="og:image:alt" content="${shareAlt}">`,
      '<meta name="twitter:card" content="summary_large_image">',
      `<meta name="twitter:image" content="${origin}${share}">`,
      `<meta name="twitter:image:alt" content="${shareAlt}">`,
    ]),
    ...(path !== '/' ? [] : [
      `<script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Redline Desk',
        url: origin + '/',
        description,
        operatingSystem: 'Web browser',
        publisher: {'@type': 'Organization', name: 'SuperDoc', url: 'https://www.superdoc.dev/'},
      })}</script>`,
    ]),
  ].join('\n');
  return replaceRequired(html, '</head>', metadata + '\n</head>');
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const path of [
  'assets/', 'fonts/', 'fixtures/', 'licenses/', 'startup.js', 'review/style.css', 'favicon.ico', 'favicon.svg',
  'art/cat-press.jpg', 'art/cat-press-small.jpg', 'art/share.png', share.slice(1),
]) {
  await cp(new URL(path, build), new URL(path, output), { recursive: true });
}
if (previous) {
  const assets = new URL('assets/', output);
  const current = new Set(await readdir(assets));
  const archived = join(previous, 'assets');
  for (const entry of await readdir(archived, { withFileTypes: true })) {
    if (entry.isFile() && /^[\w.-]+-[\w-]{8,}\.[\w]+$/.test(entry.name) && !current.has(entry.name)) {
      await cp(join(archived, entry.name), new URL(entry.name, assets), { force: false, errorOnExist: true });
    }
  }
}

let landing = await read('review/index.html');
landing = replaceRequired(landing, 'Try Redline Desk · Private review', 'Redline Desk · Review Word agreements');
landing = replaceRequired(landing, '<span class="label">Private preview</span>', '');
landing = replaceRequired(landing, 'class="button" href="/"', 'class="button" href="/sample/"');
await write('index.html', page(landing, '/'));

const editor = (html) => replaceRequired(html, 'href="/review/" aria-label="Redline Desk home"', 'href="/" aria-label="Redline Desk home"');
await write('sample/index.html', page(editor(await read('index.html')), '/sample/'));
const open = replaceRequired(editor(await read('open/index.html')), 'href="/">Open sample', 'href="/sample/">Open sample');
await write('open/index.html', page(open, '/open/', false));

const guide = await read('guide.md');
await write('guide.md', guide + `\n[Open the sample agreement](${origin}/sample/)\n`);
await write('llms.txt', `# Redline Desk\n\n> ${description}\n\n- [Sample agreement](${origin}/sample/)\n- [Review guide](${origin}/guide.md)\n- [Source code](${source})\n- [SuperDoc Documentation](https://docs.superdoc.dev/)\n`);
await write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /open/\nSitemap: ${origin}/sitemap.xml\n`);
await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${origin}/</loc></url>\n  <url><loc>${origin}/sample/</loc></url>\n</urlset>\n`);
