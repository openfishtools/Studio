/**
 * Cloudflare Worker Entrypoint with Static Assets & API Routing
 */
import { onRequestPost as handleSharePost, onRequestOptions as handleShareOptions } from './functions/api/share.js';
import { onRequestGet as handleProjectGet, onRequestOptions as handleProjectOptions } from './functions/api/project.js';

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchWithIsolationHeaders(assets, req) {
  const res = await assets.fetch(req);
  const headers = new Headers(res.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers
  });
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const pathname = url.pathname;
      // Strip trailing slash for routing (/editor/ behaves like /editor).
      // Original request URL is preserved for static asset fetches.
      const routePath = (pathname.length > 1 && pathname.endsWith('/'))
        ? pathname.replace(/\/+$/, '')
        : pathname;

      // 0. Android App Links Verification (/.well-known/assetlinks.json)
      if (routePath === '/.well-known/assetlinks.json') {
        return new Response(JSON.stringify([
          {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
              namespace: 'android_app',
              package_name: 'com.cutefishaep.ofts',
              sha256_cert_fingerprints: [
                'DE:AA:A6:FE:B0:AB:A1:64:88:21:0A:FC:E5:60:78:9D:B8:F8:F8:D8:66:44:40:A2:49:20:AD:24:36:79:D6:8F'
              ]
            }
          }
        ]), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'public, max-age=3600'
          }
        });
      }

      // Security: block direct access to .env, dotfiles, storage, server internals, and build scripts
      if (
        routePath === '/.env' || routePath.startsWith('/.env') || routePath.includes('/.env') || routePath.startsWith('/.') ||
        routePath === '/storage' || routePath.startsWith('/storage') ||
        routePath === '/scripts' || routePath.startsWith('/scripts') ||
        routePath === '/server.js' || routePath === '/package.json' || routePath === '/package-lock.json' ||
        routePath === '/wrangler.jsonc'
      ) {
        return new Response('403 Forbidden', { status: 403, headers: { 'Content-Type': 'text/plain' } });
      }

      // 1. API: /api/share
      if (routePath === '/api/share') {
        if (request.method === 'POST') {
          return handleSharePost({ request, env, params: {}, waitUntil: ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : () => {} });
        }
        if (request.method === 'OPTIONS') {
          return handleShareOptions ? handleShareOptions({ request, env }) : new Response(null, { status: 204 });
        }
      }

      // 2. API: /api/project
      if (routePath === '/api/project') {
        if (request.method === 'GET' || request.method === 'HEAD') {
          return handleProjectGet({ request, env, params: {}, waitUntil: ctx && ctx.waitUntil ? ctx.waitUntil.bind(ctx) : () => {} });
        }
        if (request.method === 'OPTIONS') {
          return handleProjectOptions ? handleProjectOptions({ request, env }) : new Response(null, { status: 204 });
        }
      }

      const assets = env.ASSETS || env.__STATIC_CONTENT;
      if (!assets) {
        return new Response('Assets binding not available', { status: 500 });
      }

      // 4. Clean URLs: /desktop -> /desktop.html, /editor -> /editor.html
      if (routePath === '/' || routePath === '/index') {
        return fetchWithIsolationHeaders(assets, new Request(new URL('/index.html', request.url), request));
      }
      if (routePath === '/desktop') {
        return fetchWithIsolationHeaders(assets, new Request(new URL('/desktop.html', request.url), request));
      }
      if (routePath === '/editor') {
        return fetchWithIsolationHeaders(assets, new Request(new URL('/editor.html', request.url), request));
      }
      if (routePath === '/privacy') {
        return fetchWithIsolationHeaders(assets, new Request(new URL('/privacy.html', request.url), request));
      }
      if (routePath === '/terms') {
        return fetchWithIsolationHeaders(assets, new Request(new URL('/terms.html', request.url), request));
      }

      // 5. Shortlink support: e.g. /1, /project-id -> /index.html with dynamic OpenGraph meta tags
      const cleanPath = routePath.replace(/^\/+|\/+$/g, '');
      if (/^[a-zA-Z0-9_-]+$/.test(cleanPath) && !cleanPath.includes('.') && cleanPath !== 'api') {
        const indexRes = await assets.fetch(new Request(new URL('/index.html', request.url), request));
        let html = await indexRes.text();

        // Fetch project metadata from KV to inject rich social preview tags
        const kv = env.PROJECTS_KV;
        let project = null;
        if (kv) {
          try {
            const raw = await kv.get(cleanPath);
            if (raw) project = JSON.parse(raw);
          } catch (_) {}
        }

        if (project) {
          const origin = url.origin;
          const projectName = escapeHtmlAttr(project.name || 'Untitled Project');
          const specs = escapeHtmlAttr(project.specs || '');
          const size = escapeHtmlAttr(project.size || '');
          const aspect = escapeHtmlAttr(project.aspectRatio || '');
          const desc = [specs, size, aspect].filter(Boolean).join(' • ');
          const thumbUrl = `${origin}/api/project?id=${encodeURIComponent(cleanPath)}&thumb=1`;
          const shareUrl = `${origin}/${encodeURIComponent(cleanPath)}`;

          const ogTags = `
    <!-- Essential OpenGraph & App Links Metadata -->
    <title>${projectName}</title>
    <meta name="description" content="${desc}">
    <meta property="og:site_name" content="FishTools Studio">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${shareUrl}">
    <meta property="og:title" content="${projectName}">
    <meta property="og:description" content="${desc}">
    <meta property="og:image" content="${thumbUrl}">
    <meta property="og:image:secure_url" content="${thumbUrl}">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:image:width" content="600">
    <meta property="og:image:height" content="600">
    <meta property="al:android:url" content="ofts://import/${cleanPath}">
    <meta property="al:android:package" content="com.cutefishaep.ofts">
    <meta property="al:android:app_name" content="FishTools Studio">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${projectName}">
    <meta name="twitter:description" content="${desc}">
    <meta name="twitter:image" content="${thumbUrl}">
`;

          html = html.replace(/<title>.*?<\/title>/i, '');
          html = html.replace('<head>', `<head>${ogTags}`);
        }

        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=60',
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Embedder-Policy': 'credentialless',
            'X-Content-Type-Options': 'nosniff'
          }
        });
      }

      // 6. Default: serve static assets from directory
      return fetchWithIsolationHeaders(assets, request);
    } catch (err) {
      console.error('[Worker Fatal Error]', err);
      return new Response('Internal Server Error', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  }
};
