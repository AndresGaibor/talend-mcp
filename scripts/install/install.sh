#!/usr/bin/env sh
# Instala o actualiza talend-mcp en Linux o macOS desde esta carpeta (volver a ejecutarlo actualiza).
#   sh scripts/install/install.sh
# Binario, en este orden: TALEND_MCP_BINARY (ruta), talend-mcp-<plataforma> junto a este script o en dist/
# (con su checksums.txt, que se verifica) o, si no hay, se compila desde esta carpeta con Bun. No descarga nada
# del proyecto.
# Variables: TALEND_MCP_BINARY, TALEND_MCP_NO_SETUP=1
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
PROJECT="$(cd "$HERE/../.." && pwd)"
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) ASSET=talend-mcp-linux-x64 ;;
  Darwin-arm64) ASSET=talend-mcp-darwin-arm64 ;;
  Darwin-x86_64) ASSET=talend-mcp-darwin-x64 ;;
  *) echo "Plataforma no soportada: $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac
DIR="$HOME/.talend-mcp/bin"
BRIDGE_DIR="$HOME/.talend-mcp/bridge"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
mkdir -p "$DIR"

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'; else shasum -a 256 "$1" | awk '{print $1}'; fi
}

# Verifica un archivo contra el checksums.txt que haya a su lado. Devuelve 1 si no hay nada que comparar.
verify_listed() {
  SUMS="$(dirname "$1")/checksums.txt"
  [ -f "$SUMS" ] || return 1
  NAME="$(basename "$1")"
  EXPECTED="$(awk -v n="$NAME" '$2 == n || $2 == "*" n { print $1; exit }' "$SUMS")"
  [ -n "$EXPECTED" ] || return 1
  ACTUAL="$(sha256_of "$1")"
  [ "$ACTUAL" = "$EXPECTED" ] || { echo "El checksum de $NAME no coincide (esperado $EXPECTED, obtenido $ACTUAL). No se instala." >&2; exit 1; }
  return 0
}

SOURCE=""
if [ -n "${TALEND_MCP_BINARY:-}" ]; then
  [ -f "$TALEND_MCP_BINARY" ] || { echo "No existe TALEND_MCP_BINARY: $TALEND_MCP_BINARY" >&2; exit 1; }
  SOURCE="$TALEND_MCP_BINARY"
else
  for C in "$HERE/$ASSET" "$PROJECT/dist/$ASSET"; do
    if [ -f "$C" ]; then SOURCE="$C"; break; fi
  done
fi
if [ -n "$SOURCE" ]; then
  if verify_listed "$SOURCE"; then echo "Checksum de $(basename "$SOURCE") verificado."; else echo "Sin checksums.txt junto al binario: no se verifico el checksum."; fi
  cp "$SOURCE" "$TMP"
else
  command -v bun >/dev/null 2>&1 || { echo "No hay $ASSET en dist/ ni Bun para compilarlo. Instala Bun (https://bun.sh) o genera los binarios con 'bun run release:build'." >&2; exit 1; }
  [ -f "$PROJECT/src/cli/main.ts" ] || { echo "No se encontro el codigo del proyecto en $PROJECT." >&2; exit 1; }
  echo "Compilando talend-mcp con Bun ..."
  (cd "$PROJECT" && bun build --compile src/cli/main.ts --outfile "$TMP")
fi

chmod +x "$TMP"
mv -f "$TMP" "$DIR/talend-mcp"
echo "Instalado: $DIR/talend-mcp ($("$DIR/talend-mcp" version))"

# El update site del Bridge se guarda junto al binario: `talend-mcp repair` y `bridge install` lo usan sin red.
P2=""
for C in "$HERE/talend-bridge-p2.zip" "$PROJECT/dist/talend-bridge-p2.zip"; do
  if [ -f "$C" ]; then P2="$C"; break; fi
done
if [ -n "$P2" ]; then
  verify_listed "$P2" || true
  mkdir -p "$BRIDGE_DIR"
  cp "$P2" "$BRIDGE_DIR/talend-bridge-p2.zip"
  echo "Update site del Bridge guardado en $BRIDGE_DIR."
else
  echo "No hay talend-bridge-p2.zip: el plugin de Studio no se instalara (el MCP funciona en modo offline). Indica uno luego con: talend-mcp bridge install --from <zip>" >&2
fi

case ":$PATH:" in *":$DIR:"*) ;; *) echo "Anade $DIR al PATH:  export PATH=\"$DIR:\$PATH\"" ;; esac
if [ -n "${TALEND_MCP_NO_SETUP:-}" ]; then
  echo "Se omitio la configuracion automatica de clientes (TALEND_MCP_NO_SETUP esta definido)."
else
  if ! "$DIR/talend-mcp" setup; then
    echo "El binario quedo instalado, pero no se pudo configurar un cliente automaticamente." >&2
    echo "Cuando tengas el cliente instalado, ejecuta: talend-mcp setup --client <claude-code,claude-desktop,vscode,copilot,cursor,gemini,codex>" >&2
  fi
fi
echo "Reparando el plugin de Talend Studio y los dialogos automaticos..."
if "$DIR/talend-mcp" repair; then
  echo "Bridge y ajustes de Studio al dia."
else
  echo "El servidor MCP quedo instalado, pero no se pudo dejar el Bridge al dia." >&2
  echo "Si Studio esta abierto sin Bridge, cierralo y vuelve a ejecutar este instalador. Si no se detecto Studio, configura TALEND_STUDIO_HOME." >&2
  echo "Tambien puedes reintentarlo con: talend-mcp repair" >&2
fi
echo "Listo. Pide al asistente: ejecuta talend_guide con mode overview."
echo "Reinicia el cliente MCP que se configuro. Si no se configuro ninguno, ejecuta talend-mcp setup --client <id>."
