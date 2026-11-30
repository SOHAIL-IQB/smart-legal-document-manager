# Inkstep: built by Node, served by nginx, which also forwards /api to the API, so the browser
# sees one origin (the session cookie and the CSRF header need nothing more).

FROM node:26-alpine AS build
WORKDIR /app
# The lockfile only, and no install scripts (as in CI).
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# NGINX's own image, unprivileged: runs as a non-root user and listens on 8080.
# https://github.com/nginx/docker-nginx-unprivileged
FROM nginxinc/nginx-unprivileged:1.30-alpine
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
