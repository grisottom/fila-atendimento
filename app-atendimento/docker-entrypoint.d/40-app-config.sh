#!/bin/sh
# Gera config/config.js com a configuração do IdP lida do ambiente do container, para que a mesma
# imagem sirva a todos os ambientes. O nginx:alpine executa os scripts de /docker-entrypoint.d/ antes
# de subir. O app junta window.__APP_CONFIG__ com as variáveis do build (src/services/oidc.js), e o
# valor de runtime vence. Variáveis ausentes ficam de fora e o app usa o valor do build.
#
#   OIDC_ISSUER_URL   -> VITE_OIDC_ISSUER_URL
#   OIDC_CLIENT_ID    -> VITE_OIDC_CLIENT_ID
#   OIDC_SCOPE        -> VITE_OIDC_SCOPE
#   OIDC_ROLES_CLAIM  -> VITE_OIDC_ROLES_CLAIM
#   APP_PAINEL_URL    -> VITE_APP_PAINEL_URL  (URL pública do app-painel; botão "Abrir painel neste computador")
#
# Com rootfs somente leitura, monte um emptyDir em /usr/share/nginx/html/config.
set -eu

DIR=/usr/share/nginx/html/config
OUT="${DIR}/config.js"

# Escapa barra invertida e aspas duplas para usar o valor dentro de uma string JS.
esc() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }

corpo=""
for nome in OIDC_ISSUER_URL OIDC_CLIENT_ID OIDC_SCOPE OIDC_ROLES_CLAIM APP_PAINEL_URL; do
  eval "valor=\${${nome}:-}"
  [ -n "${valor}" ] || continue
  corpo="${corpo}  \"VITE_${nome}\": \"$(esc "${valor}")\",
"
done

if ! { mkdir -p "${DIR}" && printf 'window.__APP_CONFIG__ = {\n%s};\n' "${corpo}" > "${OUT}"; } 2>/dev/null; then
  echo "$0: sem permissão para gravar ${OUT}; o app usa a configuração do build" >&2
  exit 0
fi
echo "$0: ${OUT} gerado"
