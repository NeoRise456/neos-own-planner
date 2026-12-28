# The API server image, built from the monorepo root:
#   docker build -f apps/server/Dockerfile -t neoplanner-server .
# Runs the TypeScript directly with tsx (no build step) and migrates on start.
# The production Compose app (Postgres + PowerSync + this) is docker-compose.prod.yml.
FROM node:24-slim
RUN npm install -g pnpm@10
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY packages/core/package.json packages/core/
COPY packages/data/package.json packages/data/
# "server..." = the server and the workspace packages it uses (the rules and the schema).
RUN pnpm install --frozen-lockfile --filter server...
COPY packages/core packages/core
COPY packages/data packages/data
COPY apps/server apps/server
WORKDIR /repo/apps/server
ENV NODE_ENV=production
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# node is the main process, so it receives Docker's SIGTERM and shuts down cleanly.
CMD ["sh", "-c", "node --import tsx src/migrate.ts && exec node --import tsx src/main.ts"]
