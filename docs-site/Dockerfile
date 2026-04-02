# Build stage
FROM node:20-slim AS builder

WORKDIR /app

# Copy the monorepo root package.json if needed, but for simplicity
# we'll just build the docs-site.
# However, docs-site depends on ../docs which is outside of its directory.
# So the context should be the root of the repo.

COPY package.json package-lock.json ./
COPY docs-site/package.json ./docs-site/

# If we have other workspaces, we might need them or we can just 
# install dependencies for the docs-site.
RUN npm install -w docs-site --include=dev

# Copy the root docs and the docs-site source
COPY docs ./docs
COPY docs-site ./docs-site

# Build the project
RUN npm run build -w docs-site

# Production stage
FROM nginx:alpine

# The built files are in docs-site/build
# Copy them to nginx. We want to serve them at /docs/
COPY --from=builder /app/docs-site/build /usr/share/nginx/html/docs

# Add a simple nginx config to handle SPA routing if needed, 
# although Docusaurus is mostly static.
RUN echo 'server { \
    listen 80; \
    location /docs { \
        alias /usr/share/nginx/html/docs; \
        try_files $uri $uri/ /docs/index.html; \
    } \
    location / { \
        return 301 /docs/; \
    } \
}' > /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
