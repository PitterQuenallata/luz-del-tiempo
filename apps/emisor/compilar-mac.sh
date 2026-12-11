#!/usr/bin/env bash
# Compila el emisor para macOS (.app, .dmg y paquete de actualización firmado) listo para publicar.
#
# Uso (desde apps/emisor):
#   ./compilar-mac.sh                                  # panel de producción (https://api.luzdeltiempo.org)
#   ./compilar-mac.sh --universal                      # para Mac con chip Apple y también Intel
#   ./compilar-mac.sh --panel http://192.168.1.11:4000 # pruebas contra el panel de la red local
#
# Necesita la MISMA clave de actualizaciones que Windows, copiada en ~/.tauri/emisor-actualizaciones.key
# (la pública está en tauri.conf.json). Solo hacen falta las herramientas de línea de comandos de Xcode
# (xcode-select --install) y Rust; no hace falta Xcode completo.
set -euo pipefail
cd "$(dirname "$0")"

panel=""
destino=""
while [ $# -gt 0 ]; do
  case "$1" in
    --panel) panel="${2%/}"; shift 2 ;;
    --universal) destino="universal-apple-darwin"; shift ;;
    *) echo "Opción desconocida: $1" >&2; exit 1 ;;
  esac
done

clave="$HOME/.tauri/emisor-actualizaciones.key"
if [ ! -f "$clave" ]; then
  echo "Falta la clave de actualizaciones en $clave (cópiala desde la PC de Windows: %USERPROFILE%\\.tauri\\)." >&2
  exit 1
fi
export TAURI_SIGNING_PRIVATE_KEY="$(tr -d '\r\n' < "$clave")"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
if [ -n "$panel" ]; then export EMISOR_PANEL_URL="$panel"; else unset EMISOR_PANEL_URL || true; fi

args=(--bundles app,dmg)
carpeta="src-tauri/target/release/bundle"
if [ -n "$destino" ]; then
  rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null
  args+=(--target "$destino")
  carpeta="src-tauri/target/$destino/release/bundle"
fi

pnpm tauri build "${args[@]}"

echo
echo "Listo. Para publicar en el panel (Sistema → Emisor de radio → macOS) sube:"
ls -1 "$PWD/$carpeta"/dmg/*.dmg "$PWD/$carpeta"/macos/*.app.tar.gz "$PWD/$carpeta"/macos/*.app.tar.gz.sig
