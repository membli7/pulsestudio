#!/usr/bin/env bash
set -euo pipefail
image=${1:?Pass the Poppy image tag}
name="poppy-https-$(cat /proc/sys/kernel/random/uuid)"
tls=$(mktemp -d /tmp/poppy-https.XXXXXXXX)
cleanup() {
  docker rm -fv "$name-api" "$name-proxy" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  rm -f "$tls/studio.key" "$tls/studio.crt"
  rmdir "$tls"
}
trap cleanup EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 \
  -addext subjectAltName=IP:127.0.0.1 -keyout "$tls/studio.key" -out "$tls/studio.crt" 2>/dev/null
docker network create "$name" >/dev/null
docker run -d --name "$name-proxy" --network "$name" -p 127.0.0.1::8443 \
  -v "$PWD/deploy/localhost.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$tls:/tls:ro" nginx:stable-alpine >/dev/null
port=$(docker port "$name-proxy" 8443/tcp | cut -d: -f2)
origin="https://127.0.0.1:$port"
peer=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$name-proxy")
docker run -d --name "$name-api" --network "$name" --network-alias studio \
  -e POPPY_PUBLIC_ORIGIN="$origin" -e POPPY_TRUSTED_PROXIES="$peer" "$image" >/dev/null
for attempt in {1..30}; do
  if curl -fs --noproxy '*' --cacert "$tls/studio.crt" "$origin/api/auth/config" >/dev/null; then
    pin=$(openssl x509 -in "$tls/studio.crt" -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | openssl base64 -A)
    echo "READY $origin $pin"
    # The test owns the input pipe. Closing it also cleans up if Node exits.
    read -r -t 180 _ || true
    exit 0
  fi
  sleep 1
done
docker logs "$name-api"
docker logs "$name-proxy"
exit 1
