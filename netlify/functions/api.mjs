/**
 * Netlify Serverless API Bridge (100% Free Tier)
 * Proxies /api/* cleanly to either CLOUDFLARE_WORKER_URL or GOOGLE_SYNC_URL,
 * or acts as a standalone cloud health endpoint.
 */
export default async (request) => {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/\.netlify\/functions\/api/, '/api');

  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Farm-Key'
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  const upstream = (process.env.CLOUDFLARE_WORKER_URL || '').replace(/\/+$/, '');
  if (upstream) {
    const targetUrl = `${upstream}${path}${url.search}`;
    const res = await fetch(targetUrl, {
      method: request.method,
      headers: {
        'Content-Type': request.headers.get('Content-Type') || 'application/json',
        'X-Farm-Key': request.headers.get('X-Farm-Key') || process.env.FARM_SYNC_PIN || ''
      },
      body: request.method === 'POST' ? await request.text() : undefined
    });
    const text = await res.text();
    return new Response(text, {
      status: res.status,
      headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/json', ...cors }
    });
  }

  if (path === '/api/health') {
    return new Response(
      JSON.stringify({
        ok: true,
        service: 'gavran-farm-netlify',
        upstreamConfigured: false,
        timestamp: new Date().toISOString()
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', ...cors } }
    );
  }

  return new Response(
    JSON.stringify({
      ok: false,
      error: 'Set CLOUDFLARE_WORKER_URL in Netlify environment variables or Google Apps Script URL in app Settings.'
    }),
    { status: 503, headers: { 'Content-Type': 'application/json', ...cors } }
  );
};
