FROM node:24-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY fumadocs/package.json ./fumadocs/

RUN npm install -w fumadocs

COPY fumadocs ./fumadocs
COPY backend/openapi.yaml ./backend/

RUN npm run build -w fumadocs

WORKDIR /app/fumadocs
ENV PORT=3006
EXPOSE 3006

CMD ["npm", "run", "start"]
