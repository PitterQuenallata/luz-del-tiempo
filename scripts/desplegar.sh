#!/usr/bin/env bash
# Despliegue en el VPS: baja main de GitHub y reconstruye SOLO lo que cambió.
# Se corre EN el VPS, desde /opt/luz-del-tiempo:
#   scripts/desplegar.sh                    # lo normal
#   scripts/desplegar.sh --todo             # reconstruye toda la app (no toca liquidsoap)
#   scripts/desplegar.sh --con-corte-radio  # además recrea liquidsoap si cambió (corta TODAS las emisoras 10–20 s)
# Desde la Mac: ssh -i ~/.ssh/luz_cliente_ed25519 debian@<ip> 'cd /opt/luz-del-tiempo && scripts/desplegar.sh'
# Los .env (infra/prod/.env e infra/radio/.env) viven solo en el servidor; git no los toca.
set -euo pipefail
cd "$(dirname "$0")/.."

TODO=0; CORTE_RADIO=0
for a in "$@"; do
  case "$a" in
    --todo) TODO=1 ;;
    --con-corte-radio) CORTE_RADIO=1 ;;
    *) echo "Opción desconocida: $a"; exit 1 ;;
  esac
done

APP=(docker compose -f infra/prod/compose.yaml --env-file infra/prod/.env)
RADIO=(docker compose -f infra/radio/compose.yaml --env-file infra/radio/.env)

antes=$(git rev-parse HEAD)
git fetch --quiet origin main
git merge --ff-only --quiet origin/main
despues=$(git rev-parse HEAD)

if [ "$antes" = "$despues" ] && [ $TODO -eq 0 ]; then
  echo "Sin cambios ($(git log -1 --format='%h %s'))."
  exit 0
fi

echo "Desplegando $(git log -1 --format='%h %s')"
git log --oneline "$antes..$despues" | sed 's/^/  /'
cambios=$(git diff --name-only "$antes" "$despues")
cambio() { grep -qE "$1" <<<"$cambios"; }

app=(); radio_api=0; liquidsoap=0; caddy=0
comun='^(packages/shared/|pnpm-lock\.yaml|pnpm-workspace\.yaml|package\.json)'
if [ $TODO -eq 1 ] || cambio '^infra/prod/compose\.yaml'; then
  app=(api web panel)
else
  { cambio '^apps/api/' || cambio "$comun"; } && app+=(api)
  { cambio '^apps/web/' || cambio "$comun"; } && app+=(web)
  { cambio '^apps/panel/' || cambio "$comun"; } && app+=(panel)
fi
cambio '^infra/prod/Caddyfile' && caddy=1
{ cambio '^apps/radio-api/' || cambio '^infra/radio/compose\.yaml'; } && radio_api=1
cambio '^infra/radio/liquidsoap/' && liquidsoap=1

# Radio primero: radio-api antes que liquidsoap (y la red luz-interna la crea la radio)
if [ $radio_api -eq 1 ]; then
  echo "→ radio-api"
  "${RADIO[@]}" up -d --build radio-api
fi
if [ $liquidsoap -eq 1 ]; then
  echo "→ liquidsoap: imagen nueva"
  "${RADIO[@]}" build liquidsoap
  if [ $CORTE_RADIO -eq 1 ]; then
    "${RADIO[@]}" up -d liquidsoap
  else
    echo "  OJO: la imagen está lista pero NO se aplicó (cortaría todas las emisoras)."
    echo "  Aplícala con: scripts/desplegar.sh --con-corte-radio   (o en caliente por emisora, ver docs/DESPLIEGUE-DEBIAN.md)"
  fi
fi

if [ ${#app[@]} -gt 0 ]; then
  echo "→ app: ${app[*]}"
  "${APP[@]}" up -d --build "${app[@]}"
fi
if [ $caddy -eq 1 ]; then
  # Se recrea (≈1 s): git reemplaza el archivo y un montaje de archivo suelto seguiría viendo el viejo
  echo "→ caddy: configuración nueva"
  "${APP[@]}" up -d --force-recreate caddy
fi

docker image prune -f >/dev/null
echo "Listo."
"${APP[@]}" ps --format '  {{.Service}}: {{.Status}}'
"${RADIO[@]}" ps --format '  {{.Service}}: {{.Status}}'
