/**
 * Minimal Cloudflare Worker serving static Vite assets from dist/ under /personality-bench/
 * (as well as root / on staging workers.dev previews), with AI Markdown content negotiation
 * (Accept: text/markdown -> llms-full.txt) and Link alternate discovery headers.
 */
interface Env {
  ASSETS: {
    fetch(request: Request | URL): Promise<Response>;
  };
}

const PREFIX = '/personality-bench';

function wantsMarkdown(request: Request): boolean {
  const accept = (request.headers.get('accept') ?? '').toLowerCase();
  if (!accept.includes('text/markdown')) return false;
  // Only serve Markdown directly when the client explicitly prefers Markdown over HTML.
  if (!accept.includes('text/html')) return true;
  return accept.indexOf('text/markdown') < accept.indexOf('text/html');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Ensure trailing slash on bare /personality-bench so relative ./assets and ./data paths resolve
    if (url.pathname === PREFIX) {
      url.pathname = `${PREFIX}/`;
      return Response.redirect(url.toString(), 301);
    }

    const underPrefix = url.pathname.startsWith(`${PREFIX}/`);
    const assetPath = underPrefix ? url.pathname.slice(PREFIX.length) || '/' : url.pathname;

    // Content negotiation for AI agents requesting Markdown directly at the page URL
    if ((assetPath === '/' || assetPath === '/index.html') && wantsMarkdown(request)) {
      const mdUrl = new URL(request.url);
      mdUrl.pathname = '/llms-full.txt';
      const mdRes = await env.ASSETS.fetch(new Request(mdUrl.toString(), request));
      const headers = new Headers(mdRes.headers);
      headers.set('content-type', 'text/markdown; charset=utf-8');
      headers.set('vary', 'Accept');
      return new Response(mdRes.body, { status: mdRes.status, headers });
    }

    const targetUrl = new URL(request.url);
    targetUrl.pathname = assetPath;
    const res = await env.ASSETS.fetch(new Request(targetUrl.toString(), request));

    const headers = new Headers(res.headers);

    // Serve llms*.txt as text/markdown and advertise llms.txt on HTML responses
    if (assetPath === '/llms.txt' || assetPath === '/llms-full.txt') {
      headers.set('content-type', 'text/markdown; charset=utf-8');
      headers.set('cache-control', 'public, max-age=300, stale-while-revalidate=3600');
      return new Response(res.body, { status: res.status, headers });
    }

    if (assetPath === '/' || assetPath === '/index.html') {
      const base = underPrefix ? `${url.origin}${PREFIX}/` : `${url.origin}/`;
      headers.append('link', `<${base}llms.txt>; rel="alternate"; type="text/markdown"`);
      headers.append('vary', 'Accept');
      headers.set('cache-control', 'public, max-age=300, stale-while-revalidate=3600');
      return new Response(res.body, { status: res.status, headers });
    }

    if (assetPath.startsWith('/assets/')) {
      headers.set('cache-control', 'public, max-age=31536000, immutable');
      return new Response(res.body, { status: res.status, headers });
    }

    if (assetPath.startsWith('/portraits/') && !assetPath.endsWith('/manifest.json')) {
      headers.set('cache-control', 'public, max-age=2592000, stale-while-revalidate=86400');
      return new Response(res.body, { status: res.status, headers });
    }

    if (assetPath.startsWith('/data/') || assetPath.endsWith('/manifest.json')) {
      headers.set('cache-control', 'public, max-age=300, stale-while-revalidate=3600');
      return new Response(res.body, { status: res.status, headers });
    }

    return res;
  },
};
