# Web pública (Vite, estática). Contexto de build: la raíz del repo.
#   docker build -f apps/web/Dockerfile --build-arg VITE_SITE_URL=https://tu-dominio -t luz-web .
FROM node:22-bookworm-slim AS build
RUN corepack enable && corepack prepare pnpm@10.18.3 --activate
WORKDIR /repo

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @luz/web...

COPY apps/web apps/web
# La web llama a la API en el mismo dominio (/api/v1): el proxy reenvía esa ruta a la API
ARG VITE_API_URL=/api/v1
ARG VITE_SITE_URL=
ENV VITE_API_URL=$VITE_API_URL VITE_SITE_URL=$VITE_SITE_URL
RUN pnpm --filter @luz/web build

FROM caddy:2-alpine
COPY infra/prod/static.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
EXPOSE 80
