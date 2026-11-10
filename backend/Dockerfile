# ---- Build stage ----
# Context: monorepo root (set in docker-compose.yml)
FROM node:24-alpine AS builder
WORKDIR /app

# Install workspace manifests first for better layer caching
COPY package.json yarn.lock .yarnrc.yml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY shared/package.json ./shared/
COPY fumadocs/package.json ./fumadocs/
COPY mcp-server/package.json ./mcp-server/

RUN corepack enable && yarn install --immutable

# Build @testsaurus/shared first — backend depends on it
COPY shared/ ./shared/
RUN yarn workspace @testsaurus/shared build

COPY backend/ ./backend/
RUN yarn workspace testsaurus-backend build

# ---- Production stage ----
FROM node:24-alpine AS production
WORKDIR /app

ENV NODE_ENV=production

COPY package.json yarn.lock .yarnrc.yml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY shared/package.json ./shared/
COPY fumadocs/package.json ./fumadocs/
COPY mcp-server/package.json ./mcp-server/

RUN corepack enable && yarn workspaces focus --production testsaurus-backend

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/backend/dist ./backend/dist
COPY docs/ ./backend/docs/

WORKDIR /app/backend
EXPOSE 3001
CMD ["node", "dist/src/main.js"]
