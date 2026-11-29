# API 1 (administrativa). Contexto de build: la raíz del repo.
#   docker build -f apps/api/Dockerfile -t luz-api .
FROM node:22-trixie-slim

# pg_dump para las copias de seguridad (la API lo llama desde la tarea diaria)
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client \
 && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@10.18.3 --activate
WORKDIR /repo

# Primero solo los manifiestos: así las dependencias se cachean entre builds
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
# Sin NODE_ENV=production aquí: tsx y drizzle-kit son dependencias de desarrollo y se necesitan para arrancar
RUN pnpm install --frozen-lockfile --filter @luz/api...

COPY packages/shared packages/shared
COPY apps/api apps/api

WORKDIR /repo/apps/api
RUN mkdir -p uploads respaldos && chown -R node:node uploads respaldos

ENV NODE_ENV=production API_PORT=4000
EXPOSE 4000
USER node

# Al arrancar aplica las migraciones pendientes (drizzle-kit migrate) y luego inicia la API.
CMD ["sh", "-c", "node_modules/.bin/drizzle-kit migrate && node_modules/.bin/tsx src/index.ts"]
