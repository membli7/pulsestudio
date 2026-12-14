#!/usr/bin/env bash
set -euo pipefail
image=${1:-poppy:stage4-local}
name="poppy-test-$(cat /proc/sys/kernel/random/uuid)"
network="$name-net"
proxy="$name-proxy"
data="$name-data"
restored="$name-restored"
snapshot="$name-snapshot"
cleanup() {
  docker rm -fv "$name" "$proxy" >/dev/null 2>&1 || true
  docker volume rm "$data" "$restored" "$snapshot" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT
docker network create --internal "$network" >/dev/null
docker volume create "$data" >/dev/null
docker volume create "$restored" >/dev/null
docker volume create "$snapshot" >/dev/null
docker run -d --name "$proxy" --network "$network" "$image" sleep 300 >/dev/null
peer=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$proxy")
config=(--network "$network" -e POPPY_PUBLIC_ORIGIN=https://studio.example.test -e POPPY_TRUSTED_PROXIES="$peer")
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
  docker exec -i "$proxy" node --input-type=module - "$name" "$1" <<'JS'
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
const auth = await call('/api/auth/' + action, {email:'fixture@example.test', password:'disposable container test'});
assert.equal(auth.status, 200);
assert.equal(JSON.parse(auth.text).user.publishingMode, 'companion');
cookie = auth.headers['set-cookie'][0].split(';')[0];
if (action === 'register') assert.equal((await call('/api/default/posts', {text:'Persistent fixture', platform:'x'})).status, 201);
assert.deepEqual(JSON.parse((await call('/api/default/posts')).text).posts.map(p => p.text), ['Persistent fixture']);
JS
}
start "$data"
check register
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
# Offline restore rehearsal using only disposable local Docker volumes.
docker run --rm --network none -v "$data:/source" -v "$snapshot:/app/data" "$image" node scripts/offline-snapshot.mjs backup
docker run --rm --network none -v "$snapshot:/source:ro" -v "$restored:/app/data" "$image" node scripts/offline-snapshot.mjs restore
start "$restored"
check login
stop
echo 'Passed isolated copy and recovery of the account and draft'
