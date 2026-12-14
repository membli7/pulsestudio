import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.js';
import { browserWorkflow } from '../src/posting/browserWorkerClient.js';
import { localApi } from '../src/localApi.js';
import { publishingMode } from '../src/posting/publishingMode.js';
import { hostingConfig, requestContext } from '../src/auth/hosting.js';
import { ensureDataOwnership } from '../src/storage/ownership.js';
import { monitor, signal } from '../src/capacity.js';
try { process.loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
publishingMode(); // Reject a misspelled mode before accepting requests.
const config = hostingConfig();
try { monitor(ensureDataOwnership()); }
catch (error) { console.error(error.message); process.exit(1); }

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const distRoot = path.resolve(projectRoot, 'dist');
const defaultPort = 8787;
const bodyLimit = 8_000_000;
const mimeTypes = new Map([
  ['.webmanifest', 'application/manifest+json'],
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.webp', 'image/webp'],
  ['.woff2', 'font/woff2'],
]);

function response(body, status, contentType = 'application/json; charset=utf-8') {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' https: data: blob:; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:",
    },
  });
}

function errorResponse(message, status, code) {
  return response(JSON.stringify({ error: message, code }), status);
}

async function serveStatic(request) {
  const url = new URL(request.url);
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return errorResponse('Invalid asset path.', 400, 'invalid_path');
  }

  const relativePath = pathname.replace(/^[/\\]+/, '');
  const assetPath = path.resolve(distRoot, relativePath || 'index.html');
  const rootPrefix = `${distRoot}${path.sep}`.toLowerCase();
  if (assetPath.toLowerCase() !== distRoot.toLowerCase() && !assetPath.toLowerCase().startsWith(rootPrefix)) {
    return errorResponse('Asset path is not available.', 404, 'asset_not_found');
  }

  let filePath = assetPath;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('not a file');
  } catch {
    if (path.extname(pathname)) return errorResponse('Asset not found.', 404, 'asset_not_found');
    filePath = path.join(distRoot, 'index.html');
  }

  try {
    const content = await readFile(filePath);
    const headers = new Headers(response(null, 200).headers);
    headers.set('Content-Type', mimeTypes.get(path.extname(filePath).toLowerCase()) || 'application/octet-stream');
    headers.set('Cache-Control', 'no-store');
    return new Response(request.method === 'HEAD' ? null : content, { status: 200, headers });
  } catch {
    return errorResponse('Poppy build assets were not found. Run npm run build first.', 503, 'build_missing');
  }
}

async function readIncomingBody(incoming) {
  const declaredLength = Number(incoming.headers['content-length'] || 0);
  if (declaredLength > bodyLimit) throw Object.assign(new Error('Request is too large.'), { statusCode: 413 });
  const chunks = [];
  let total = 0;
  for await (const chunk of incoming) {
    total += chunk.length;
    if (total > bodyLimit) throw Object.assign(new Error('Request is too large.'), { statusCode: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function webHeaders(incoming) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value === undefined || ['connection', 'transfer-encoding', 'upgrade'].includes(name.toLowerCase())) continue;
    headers.set(name, Array.isArray(value) ? value.join(', ') : String(value));
  }
  return headers;
}

async function toWebRequest(incoming, url) {
  const method = incoming.method || 'GET';
  const headers = webHeaders(incoming);
  const hasBody = !['GET', 'HEAD'].includes(method.toUpperCase());
  const body = hasBody ? await readIncomingBody(incoming) : undefined;
  return new Request(url, {
    method,
    headers,
    ...(body?.length ? { body } : {}),
  });
}

function sendResponse(nodeResponse, webResponse) {
  nodeResponse.statusCode = webResponse.status;
  for (const [name, value] of webResponse.headers) nodeResponse.setHeader(name, value);
  if (config.origin) nodeResponse.setHeader('Strict-Transport-Security', 'max-age=31536000');
  if (nodeResponse.req.method === 'HEAD' || !webResponse.body) {
    nodeResponse.end();
    return;
  }
  webResponse.arrayBuffer().then((body) => nodeResponse.end(Buffer.from(body))).catch(() => {
    if (!nodeResponse.headersSent) nodeResponse.statusCode = 500;
    nodeResponse.end();
  });
}

const portValue = Number(process.env.POPPY_PORT || defaultPort);
const port = Number.isInteger(portValue) && portValue > 0 && portValue <= 65_535 ? portValue : defaultPort;
const host = config.bindHost;
let actualPort = port;

// Default local conversations (seeded)
const defaultConversations = []

const environment = {
  ASSETS: { fetch: serveStatic },
  defaultConversations,
};

let activeApi = 0;
const server = createServer(async (incoming, outgoing) => {
  outgoing.once('finish', () => {
    if (outgoing.statusCode >= 500) signal('server_error', { status: outgoing.statusCode });
  });
  try {
    // Internal container probe only. Never route other requests around proxy validation.
    if (incoming.url === '/healthz' && incoming.method === 'GET' &&
        incoming.socket.remoteAddress === '127.0.0.1' && incoming.headers.host === '127.0.0.1:' + actualPort &&
        !('x-forwarded-for' in incoming.headers) && !('x-forwarded-proto' in incoming.headers)) {
      const index = await stat(path.join(distRoot, 'index.html')).catch(() => null);
      outgoing.writeHead(!stopping && index?.isFile() && index.size ? 204 : 503, { 'Cache-Control': 'no-store' });
      outgoing.end();
      return;
    }
    const context = requestContext(incoming, config);
    if (new URL(context.url).pathname.startsWith('/api/')) {
      if (activeApi >= 32) {
        signal('api_overload');
        outgoing.setHeader('Retry-After', '2');
        outgoing.setHeader('Connection', 'close');
        sendResponse(outgoing, errorResponse('Server busy. Retry shortly.', 503, 'busy'));
        return;
      }
      activeApi++;
      outgoing.once('close', () => { activeApi--; });
    }
    const request = await toWebRequest(incoming, context.url);
    const result = await localApi(request, { clientAddress: context.clientAddress, config }) || await worker.fetch(request, environment);
    sendResponse(outgoing, result);
  } catch (error) {
    if ([400, 403, 413].includes(error?.statusCode)) {
      sendResponse(outgoing, errorResponse(error.message, error.statusCode, 'request_rejected'));
      return;
    }
    console.error('Poppy local request failed.');
    sendResponse(outgoing, errorResponse('Poppy could not complete this request.', 500, 'internal_error'));
  }
});

server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.maxHeadersCount = 100;
server.once('listening', () => {
  const address = server.address();
  if (address && typeof address === 'object') actualPort = address.port;
  console.log(config.origin ? `Poppy is serving ${config.origin} through its trusted HTTPS proxy.` : `Poppy is running locally at http://${host}:${actualPort}`);
  console.log(config.origin ? 'Hosted companion mode; one API process per data directory.' : 'Running in local-only mode (no external Buffer key required)');
  // Start Playwright post scheduler for automated scheduled posts
  // Browser-assisted reminders never submit content automatically.
});
server.on('error', (error) => {
  console.error(`Poppy local server error: ${error?.message || 'unknown error'}`);
  void shutdown(1);
});
server.on('clientError', (_error, socket) => {
  socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
});
let stopping = false;
async function shutdown(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  // Retain ownership while in-flight handlers record their outcomes. A forced
  // exit leaves durable submit intent for recovery, never an automatic replay.
  const deadline = setTimeout(() => process.exit(1), 15000);
  deadline.unref();
  try {
    const drained = new Promise(resolve => server.close(resolve));
    await Promise.all([drained, browserWorkflow.shutdown()]);
    process.exit(exitCode);
  } catch {
    process.exit(1);
  }
}

server.listen(port, host);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { void shutdown(); });
}
