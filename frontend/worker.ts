/**
 * Cloudflare Worker for https://auctum-atlas.com (Auctum.atlas.gcp.edition)
 *
 * - Proxies /api/*, /socket.io/*, and /uploads/* to the Cloud Run backend (`API_ORIGIN`)
 * - Serves Vite SPA static assets via `env.ASSETS` with SPA fallback to index.html
 * - Sets Permissions-Policy allowing geolocation=(self) & camera=(self) for AUCTUM · SCOUT
 */
interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  API_ORIGIN: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    // 1. Proxy backend API, Socket.IO, and uploaded evidence files to Cloud Run
    if (
      pathname.startsWith('/api/') ||
      pathname === '/api' ||
      pathname.startsWith('/socket.io/') ||
      pathname.startsWith('/uploads/')
    ) {
      const origin = (env.API_ORIGIN || 'https://auctum-atlas-api-17004002350.us-central1.run.app').replace(/\/$/, '');
      const targetUrl = `${origin}${pathname}${url.search}`;

      const headers = new Headers(request.headers);
      headers.set('X-Forwarded-Host', url.host);
      headers.set('X-Forwarded-Proto', 'https');
      headers.delete('host');

      const init: RequestInit = {
        method: request.method,
        headers,
        redirect: 'manual',
      };
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        init.body = request.body;
      }

      const upstream = await fetch(targetUrl, init);
      const outHeaders = new Headers(upstream.headers);
      outHeaders.set('X-Auctum-Edge', 'cloudflare-worker');
      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: outHeaders,
      });
    }

    // 2. Serve static asset or SPA fallback
    let assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status === 404 && !pathname.includes('.')) {
      const spaRequest = new Request(`${url.origin}/index.html`, request);
      assetResponse = await env.ASSETS.fetch(spaRequest);
    }

    const headers = new Headers(assetResponse.headers);
    headers.set('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (pathname === '/sw.js' || pathname === '/index.html' || !pathname.includes('.')) {
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    }

    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};
