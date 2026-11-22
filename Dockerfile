FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json ./
# Install build tools needed for native addons
RUN apt-get update && apt-get install -y python3 make g++ gcc && rm -rf /var/lib/apt/lists/*
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-slim
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY package*.json ./
RUN npm ci --only=production
# Add non‑root user
RUN addgroup --system app && adduser --system --ingroup app app
USER app
VOLUME /app/data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD curl -f http://localhost:8787/health || exit 1
CMD ["node","scripts/start-local-server.mjs"]
