/**
 * Minimal Cloudflare Worker serving static Vite assets from dist/ under /personality-bench/
 * (as well as root / on staging workers.dev previews).
 */
interface Env {
  ASSETS: {
    fetch(request: Request | URL): Promise<Response>;
  };
}

const PREFIX = '/personality-bench';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Ensure trailing slash on bare /personality-bench so relative ./assets and ./data paths resolve
    if (url.pathname === PREFIX) {
      url.pathname = `${PREFIX}/`;
      return Response.redirect(url.toString(), 301);
    }

    // Strip the mounted subfolder prefix before fetching from static assets
    if (url.pathname.startsWith(`${PREFIX}/`)) {
      const stripped = new URL(request.url);
      stripped.pathname = url.pathname.slice(PREFIX.length) || '/';
      return env.ASSETS.fetch(new Request(stripped.toString(), request));
    }

    return env.ASSETS.fetch(request);
  },
};
