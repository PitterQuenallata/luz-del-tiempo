# Panel de administración (Vite, estático). Contexto de build: la raíz del repo.
#   docker build -f apps/panel/Dockerfile -t luz-panel .
FROM node:22-bookworm-slim AS build
RUN corepack enable && corepack prepare pnpm@10.18.3 --activate
WORKDIR /repo

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/panel/package.json apps/panel/
RUN pnpm install --frozen-lockfile --filter @luz/panel...

COPY packages/shared packages/shared
COPY apps/panel apps/panel
# Vacío = mismo origen: el panel llama a /api/v1 y el proxy lo reenvía a la API
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL
# Dirección de la web pública (botones «Ver en la web»)
ARG VITE_WEB_URL=
ENV VITE_WEB_URL=$VITE_WEB_URL
RUN pnpm --filter @luz/panel build

FROM caddy:2-alpine
COPY infra/prod/static.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/panel/dist /srv
EXPOSE 80
