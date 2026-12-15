#!/usr/bin/env bash
set -euo pipefail
image=${1:?Pass the local image tag}
scanner=aquasec/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36
folder=$(mktemp -d)
trap 'rm -f "$folder/image.tar"; rmdir "$folder"' EXIT
cache=poppy-trivy-cache:/root/.cache/trivy
# Only the advisory download needs network access. Never mount the Docker socket.
docker run --rm -v "$cache" "$scanner" image --timeout 20m --download-db-only --no-progress
docker save "$image" -o "$folder/image.tar"
docker run --rm --network none -v "$cache" -v "$folder:/scan:ro" "$scanner" image +  --offline-scan --skip-db-update --no-progress --scanners vuln +  --input /scan/image.tar --format json
