FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY index.html vite.config.js ./
COPY src/ ./src/
COPY public/ ./public/
RUN npm run build

# The companion runs in the user's browser. The API uses Node's built-in SQLite.
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production POPPY_HOST=0.0.0.0 POPPY_PORT=8787 \
    POPPY_PUBLISHING_MODE=companion POPPY_DATA_DIR=/app/data
COPY --from=builder /app/dist ./dist
COPY package.json ./
COPY scripts/start-local-server.mjs scripts/offline-snapshot.mjs ./scripts/
COPY src/localApi.js src/db.js src/capacity.js ./src/
COPY src/auth/hosting.js src/auth/loginLimiter.js ./src/auth/
COPY src/storage/ownership.js ./src/storage/
COPY src/posting/browserWorkerClient.js src/posting/publishingJobs.js src/posting/publishingMode.js src/posting/platforms.js ./src/posting/
COPY worker/index.js ./worker/
RUN install -d -m 0700 -o node -g node /app/data
USER node
VOLUME ["/app/data"]
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.POPPY_PORT+'/healthz',{redirect:'error'}).then(r=>process.exit(r.status===204?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "scripts/start-local-server.mjs"]
