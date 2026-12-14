#!/usr/bin/env bash
set -euo pipefail
export POPPY_IMAGE=${1:?Pass the tested image tag}
export POPPY_VOLUME=poppy-check-$(cat /proc/sys/kernel/random/uuid)
export POPPY_LISTEN=127.0.0.1:19443
export POPPY_PUBLIC_ORIGIN=https://127.0.0.1:19443
export POPPY_TLS_DIR=$(mktemp -d)
export POPPY_ALERT_WEBHOOK='' GOOGLE_CLIENT_ID='' GOOGLE_CLIENT_SECRET='' GOOGLE_REDIRECT_URI=''
compose() { docker compose --env-file /dev/null -p "$POPPY_VOLUME" -f deploy/compose.yaml "$@"; }
cleanup() {
  compose down
  docker volume rm "$POPPY_VOLUME"
  rm -f "$POPPY_TLS_DIR/studio.key" "$POPPY_TLS_DIR/studio.crt"
  rmdir "$POPPY_TLS_DIR"
}
docker volume create "$POPPY_VOLUME"
trap cleanup EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -addext subjectAltName=IP:127.0.0.1 -keyout "$POPPY_TLS_DIR/studio.key" -out "$POPPY_TLS_DIR/studio.crt" 2>/dev/null
compose up -d --wait --wait-timeout 60
curl --retry 5 --retry-connrefused --noproxy '*' --cacert "$POPPY_TLS_DIR/studio.crt" -fsS "$POPPY_PUBLIC_ORIGIN/api/auth/config"
test "$(curl --noproxy '*' --cacert "$POPPY_TLS_DIR/studio.crt" -s -o /dev/null -w '%{http_code}' "$POPPY_PUBLIC_ORIGIN/healthz")" = 404
