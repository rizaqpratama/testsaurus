# ---- Deps + Build stage ----
# Context: monorepo root (set in docker-compose.yml)
# npm workspaces hoists all node_modules to the root — no per-workspace node_modules dirs.
FROM node:24-alpine AS builder
WORKDIR /app

# NEXT_PUBLIC_* vars are baked in at build time — pass via --build-arg
ARG NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ENV NEXT_TELEMETRY_DISABLED=1

# Copy manifests first for layer caching
COPY package*.json ./
COPY shared/package*.json ./shared/
COPY frontend/package*.json ./frontend/

RUN npm install --workspace=shared --workspace=frontend

# Build @testsaurus/shared first — frontend depends on it
COPY shared/ ./shared/
RUN npm run build --workspace=shared

COPY frontend/ ./frontend/
COPY backend/openapi.yaml ./backend/openapi.yaml
RUN npm run build --workspace=frontend

# ---- Production stage ----
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/frontend/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/frontend/public ./frontend/public
COPY --from=builder --chown=nextjs:nodejs /app/frontend/.next/static ./frontend/.next/static

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

WORKDIR /app/frontend
CMD ["node", "server.js"]
