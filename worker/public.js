const appPolicy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' blob: data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const headers = new Headers({
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': pathname === '/sample/'
        ? appPolicy + '; frame-src https://www.superdoc.dev'
        : appPolicy,
    });
    if (/^\/open(?:\/|$)/.test(pathname)) headers.set('X-Robots-Tag', 'noindex');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      headers.set('Allow', 'GET, HEAD');
      return new Response('Method not allowed.', { status: 405, headers });
    }
    if (pathname === '/review' || pathname === '/review/') {
      headers.set('Location', '/');
      return new Response(null, { status: 308, headers });
    }
    const asset = await env.ASSETS.fetch(request);
    if (asset.headers.get('Content-Type')?.startsWith('text/html')) {
      // Keep zone-wide script injection out of the editor and its consent boundary.
      headers.set('Cache-Control', 'public, no-cache, no-transform');
    }
    if (asset.ok && /^\/assets\/[^/]+-[\w-]{8,}\.[\w]+$/.test(pathname)) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }
    const response = new Response(asset.body, asset);
    for (const [name, value] of headers) response.headers.set(name, value);
    return response;
  },
};
