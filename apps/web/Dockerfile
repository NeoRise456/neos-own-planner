# The website's image, built from the monorepo root:
#   docker build -f apps/web/Dockerfile -t neoplanner-web .
# Builds the static pages with Astro, then serves them with Caddy on port 8080 (plain HTTP:
# Traefik, in front, does HTTPS). How it's deployed: docs/WEB-SETUP.md.
FROM node:24-slim AS build
RUN npm install -g pnpm@10
ENV ASTRO_TELEMETRY_DISABLED=1
WORKDIR /repo
# pnpm-workspace.yaml also has the overrides the frozen lockfile is checked against.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter web
COPY apps/web apps/web
RUN pnpm --filter web build

FROM caddy:2-alpine
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
# A wrong Caddyfile stops the build, not the running site.
RUN caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
USER nobody
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
# The image's own command runs Caddy with /etc/caddy/Caddyfile.
