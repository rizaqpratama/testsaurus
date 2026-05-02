# ---- Build stage ----
# Context: monorepo root (set in docker-compose.yml)
FROM node:24-alpine AS builder
WORKDIR /app

# Install workspace manifests first for better layer caching
COPY package*.json ./
COPY shared/package*.json ./shared/
COPY backend/package*.json ./backend/

RUN npm install --workspace=shared --workspace=backend

# Build @testsaurus/shared first — backend depends on it
COPY shared/ ./shared/
RUN npm run build --workspace=shared

COPY backend/ ./backend/
RUN npm run build --workspace=backend

# ---- Production stage ----
FROM node:24-alpine AS production
WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
COPY shared/package*.json ./shared/
COPY backend/package*.json ./backend/

RUN npm install --workspace=shared --workspace=backend --omit=dev && npm cache clean --force

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/backend/dist ./backend/dist
COPY docs/ ./backend/docs/

WORKDIR /app/backend
EXPOSE 3001
CMD ["node", "dist/src/main.js"]
