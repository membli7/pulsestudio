#!/usr/bin/env bash
set -euo pipefail
image=${1:-poppy:stage4-local}
name="poppy-test-$(cat /proc/sys/kernel/random/uuid)"
network="$name-net"
proxy="$name-proxy"
data="$name-data"
restored="$name-restored"
snapshot="$name-snapshot"
tls=$(mktemp -d)
cleanup() {
  rm -f "$tls/key" "$tls/cert"
  rmdir "$tls"
  docker rm -fv "$name" "$proxy" >/dev/null 2>&1 || true
  docker volume rm "$data" "$restored" "$snapshot" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker network create --internal "$network" >/dev/null
docker volume create "$data" >/dev/null
docker volume create "$restored" >/dev/null
docker volume create "$snapshot" >/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=receiver \
  -addext subjectAltName=DNS:receiver -keyout "$tls/key" -out "$tls/cert" 2>/dev/null
# Only this disposable receiver gets the test private key.
docker run -d --name "$proxy" --network "$network" --network-alias receiver --user 0 \
  -v "$tls:/tls:ro" "$image" node -e '
  const fs = require("node:fs");
  require("node:https").createServer({ key: fs.readFileSync("/tls/key"), cert: fs.readFileSync("/tls/cert") }, async (req,res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const event = JSON.parse(body);
    if (event.event === "workspace_throttled" && event.status === 429) console.log("received throttling alert");
    res.writeHead(204).end();
  }).listen(8443);' >/dev/null
peer=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$proxy")
config=(-v "$tls/cert:/receiver.crt:ro" -e NODE_EXTRA_CA_CERTS=/receiver.crt -e POPPY_ALERT_WEBHOOK=https://receiver:8443/ --network "$network" -e POPPY_PUBLIC_ORIGIN=https://studio.example.test -e POPPY_TRUSTED_PROXIES="$peer")
start() {
  docker run -d --name "$name" "${config[@]}" -v "$1:/app/data" "$image" >/dev/null
  for attempt in {1..35}; do
    if [[ $(docker inspect -f '{{.State.Health.Status}}' "$name") == healthy ]]; then
      docker exec "$name" node -e 'if (!process.getuid()) process.exit(1)'
      return
    fi
    sleep 1
  done
  docker logs "$name"
  exit 1
}
stop() {
  docker stop -t 20 "$name" >/dev/null
  [[ $(docker inspect -f '{{.State.ExitCode}}' "$name") == 0 ]]
  docker rm "$name" >/dev/null
}
check() {
  docker exec -i -e POPPY_SOAK -e FIXTURE_CODE "$proxy" node --input-type=module - "$name" "$1" <<'JS'
import assert from 'node:assert/strict';
import { request } from 'node:http';
const [, , host, action] = process.argv;
let cookie;
function call(path, body, forwarded = true) {
  const headers = forwarded ? { host: 'studio.example.test', origin: 'https://studio.example.test',
    'x-forwarded-proto': 'https', 'x-forwarded-for': '192.0.2.15', 'content-type': 'application/json' } : {};
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = request({ host, port: 8787, path, headers, method: body ? 'POST' : 'GET', timeout: 5000 }, async res => {
      let text = '';
      for await (const chunk of res) text += chunk;
      resolve({ status: res.statusCode, text, headers: res.headers });
    });
    req.on('error', reject).on('timeout', () => req.destroy(new Error('API timeout')));
    req.end(body && JSON.stringify(body));
  });
}
assert.equal((await call('/healthz', undefined, false)).status, 403);
assert.equal((await call('/api/auth/config', undefined, false)).status, 403);
const html = await call('/');
assert.equal(html.status, 200);
const asset = html.text.match(/src="(\/assets\/[^"]+\.js)"/)[1];
assert.equal((await call(asset)).status, 200);
const credentials = {email:'fixture@example.test', password:'disposable container test'};
if (action === 'recovered') {
  assert.equal((await call('/api/auth/login', credentials)).status, 401);
  credentials.password = 'replacement fixture password';
  assert.equal((await call('/api/auth/recover', {...credentials, code:process.env.FIXTURE_CODE})).status, 200);
}
const auth = await call('/api/auth/' + (action === 'recovered' ? 'login' : action), credentials);
assert.equal(auth.status, 200);
assert.equal(JSON.parse(auth.text).user.publishingMode, 'companion');
cookie = auth.headers['set-cookie'][0].split(';')[0];
if (action === 'register') assert.equal((await call('/api/default/posts', {text:'Persistent fixture', platform:'x'})).status, 201);
assert.deepEqual(JSON.parse((await call('/api/default/posts')).text).posts.map(p => p.text), ['Persistent fixture']);
if (action === 'register') {
  const latencies = [];
  for (let round = 0; round < 20; round++) {
    await Promise.all(Array.from({ length: 8 }, async () => {
      const start = performance.now();
      const result = await call('/api/default/posts?summary=1');
      assert.equal(result.status, 200);
      assert.equal(JSON.parse(result.text).posts.length, 1);
      latencies.push(performance.now() - start);
    }));
  }
  latencies.sort((a, b) => a - b);
  console.log('160 disposable draft reads at concurrency 8, p95 ms:', latencies[151].toFixed(1));
  // Two requests above and 160 summary reads have consumed the same workspace quota.
  for (let i = 0; i < 78; i++) assert.equal((await call('/api/default/ideas')).status, 200);
  const limited = await call('/api/default/ideas');
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers['retry-after']) > 0);
  assert.equal((await call('/api/auth/me')).status, 200);
  if (process.env.POPPY_SOAK === '1') {
    const start = Date.now();
    let rejected = 0;
    while (Date.now() - start < 70000) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const response = await call('/api/default/ideas');
      if (response.status === 200) break;
      assert.equal(response.status, 429);
      rejected++;
    }
    assert.equal((await call('/api/default/posts')).status, 200);
    console.log('Recovered after', rejected, 'throttled probes in', Date.now() - start, 'ms');
  }
}
JS
}
start "$data"
check register
for attempt in {1..15}; do
  if docker logs "$proxy" 2>&1 | grep -q "received throttling alert"; then break; fi
  sleep 1
done
docker logs "$proxy" 2>&1 | grep "received throttling alert"
docker logs "$name" 2>&1 | grep '"event":"workspace_throttled"'
docker exec "$name" node -e '
  const lines = require("node:fs").readFileSync("/app/data/alerts.jsonl", "utf8").trim().split("\n");
  const event = lines.map(JSON.parse).find(e => e.event === "workspace_throttled");
  if (event?.status !== 429 || !Date.parse(event.at) || lines.some(line => line.includes("fixture@example.test"))) process.exit(1);
'
if output=$(docker run --rm "${config[@]}" -v "$data:/app/data" "$image" 2>&1); then
  echo 'Competing server unexpectedly started' >&2
  exit 1
fi
[[ $output == *'already in use'* ]]
stop
start "$data"
check login
stop
echo 'Passed health, proxy, sign-in, volume locking, clean shutdown and persistence'
export POPPY_BACKUP_KEY=$(openssl rand -hex 32)
# Offline restore rehearsal using only disposable local Docker volumes.
docker run --rm --network none -e POPPY_BACKUP_KEY -v "$data:/source" -v "$snapshot:/app/data" "$image" node scripts/offline-snapshot.mjs backup
docker run --rm --network none -e POPPY_BACKUP_KEY -v "$snapshot:/source:ro" -v "$restored:/app/data" "$image" node scripts/offline-snapshot.mjs restore
docker run --rm --network none -v "$restored:/app/data" "$image" node scripts/offline-snapshot.mjs issue-code /app/data fixture@example.test /app/data/fixture-code
start "$restored"
export FIXTURE_CODE=$(docker exec "$name" cat /app/data/fixture-code)
docker exec "$name" rm /app/data/fixture-code
check recovered
stop
echo 'Passed isolated copy and recovery of the account and draft'
