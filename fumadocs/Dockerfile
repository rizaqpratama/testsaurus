FROM node:24-slim

WORKDIR /app

COPY package.json yarn.lock .yarnrc.yml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY shared/package.json ./shared/
COPY fumadocs/package.json ./fumadocs/
COPY mcp-server/package.json ./mcp-server/

RUN corepack enable && yarn install --immutable

COPY fumadocs ./fumadocs
COPY backend/openapi.yaml ./backend/

RUN yarn workspace fumadocs build

WORKDIR /app/fumadocs
ENV PORT=3006
EXPOSE 3006

CMD ["yarn", "start"]
