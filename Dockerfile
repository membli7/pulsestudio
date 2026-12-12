FROM node:20-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
# Install build tools needed for native addons
RUN apt-get update && apt-get install -y python3 make g++ gcc && rm -rf /var/lib/apt/lists/*
RUN npm ci
COPY index.html vite.config.js ./
COPY src/ ./src/
COPY public/ ./public/
COPY scripts/ ./scripts/
COPY worker/ ./worker/
RUN npm run build

FROM node:20-slim
WORKDIR /app
# Copy Vite build output
COPY --from=builder /app/dist ./dist
# Copy server-side code and scripts
COPY --from=builder /app/src ./src
COPY --from=builder /app/worker ./worker
COPY --from=builder /app/scripts ./scripts
COPY package.json package-lock.json ./
# Install production deps only (omit dev)
RUN npm ci --omit=dev
# Non-root user
RUN addgroup --system app && adduser --system --ingroup app app
USER app
# Persistent data volume (SQLite files)
VOLUME /app/data
EXPOSE 8787
# Health check uses a default tenant (adjust if needed)
HEALTHCHECK --interval=30s --timeout=5s CMD curl -f http://localhost:8787/api/default/health || exit 1
CMD ["node", "scripts/start-local-server.mjs"]
