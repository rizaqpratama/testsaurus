# ---- Build stage ----
# Context: monorepo root (set in docker-compose.yml)
FROM node:24-alpine AS builder
WORKDIR /app

# Install only the telegram bot workspace for better layer caching
COPY package*.json ./
COPY telegram-bot/package*.json ./telegram-bot/

RUN npm install --workspace=telegram-bot

COPY telegram-bot/ ./telegram-bot/
RUN npm run build --workspace=telegram-bot

# ---- Production stage ----
FROM node:24-alpine AS production
WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
COPY telegram-bot/package*.json ./telegram-bot/

RUN npm install --workspace=telegram-bot --omit=dev && npm cache clean --force

COPY --from=builder /app/telegram-bot/dist ./telegram-bot/dist

WORKDIR /app/telegram-bot
CMD ["node", "dist/index.js"]
