import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.js';
import { browserWorkflow } from '../src/posting/browserWorkerClient.js';
import { localApi } from '../src/localApi.js';
import { publishingMode } from '../src/posting/publishingMode.js';
try { process.loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
publishingMode(); // Reject a misspelled mode before accepting requests.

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

async function toWebRequest(incoming, port) {
  const host = incoming.headers.host || `127.0.0.1:${port}`;
  const method = incoming.method || 'GET';
  const headers = webHeaders(incoming);
  const hasBody = !['GET', 'HEAD'].includes(method.toUpperCase());
  const body = hasBody ? await readIncomingBody(incoming) : undefined;
  return new Request(`http://${host}${incoming.url || '/'}`, {
    method,
    headers,
    ...(body?.length ? { body } : {}),
  });
}

function sendResponse(nodeResponse, webResponse) {
  nodeResponse.statusCode = webResponse.status;
  for (const [name, value] of webResponse.headers) nodeResponse.setHeader(name, value);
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
const host = '127.0.0.1';
let actualPort = port;

// Default local conversations (seeded)
const defaultConversations = []

const environment = {
  ASSETS: { fetch: serveStatic },
  defaultConversations,
};

const server = createServer(async (incoming, outgoing) => {
  try {
    const request = await toWebRequest(incoming, actualPort);
    // Use the socket peer, never client-supplied forwarding headers. Hosted
    // reverse proxies need an explicit trusted-proxy policy before deployment.
    const result = await localApi(request, { clientAddress: incoming.socket.remoteAddress || 'unknown' }) || await worker.fetch(request, environment);
    sendResponse(outgoing, result);
  } catch (error) {
    if (error?.statusCode === 413) {
      sendResponse(outgoing, errorResponse('Request is too large.', 413, 'request_too_large'));
      return;
    }
    console.error('Poppy local request failed.');
    sendResponse(outgoing, errorResponse('Poppy could not complete this request.', 500, 'internal_error'));
  }
});

server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.maxHeadersCount = 100;
let fallbackAttempted = false;
server.once('listening', () => {
  const address = server.address();
  if (address && typeof address === 'object') actualPort = address.port;
  console.log(`Poppy is running locally at http://${host}:${actualPort}`);
  console.log('Running in local-only mode (no external Buffer key required)');
  // Start Playwright post scheduler for automated scheduled posts
  // Browser-assisted reminders never submit content automatically.
});
server.on('error', (error) => {
  if (error?.code === 'EADDRINUSE' && !fallbackAttempted) {
    fallbackAttempted = true;
    console.warn(`Port ${port} is already in use; trying an available localhost port instead.`);
    server.listen(0, host);
    return;
  }
  console.error(`Poppy local server error: ${error?.message || 'unknown error'}`);
  process.exitCode = 1;
});
server.on('clientError', (_error, socket) => {
  socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
});
server.listen(port, host);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    server.close();
    await browserWorkflow.shutdown();
    process.exit(0);
  });
}
