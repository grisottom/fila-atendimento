FROM docker.io/library/node:20-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY index.html vite.config.js ./
COPY src ./src
# Build-arg opcional para experimentos de renovação de token (default: vazio →
# o front cai no default de 10 min). O Vite lê variáveis VITE_* do ambiente de build.
# VITE_KEYCLOAK_URL: URL pública do Keycloak (default vazio → http://localhost:8080).
ARG VITE_KEYCLOAK_URL=""
ENV VITE_KEYCLOAK_URL=${VITE_KEYCLOAK_URL}
# Realm e client_id do IdP (opcionais; vazio → fila-atendimento / fila-painel).
ARG VITE_KEYCLOAK_REALM=""
ENV VITE_KEYCLOAK_REALM=${VITE_KEYCLOAK_REALM}
ARG VITE_KEYCLOAK_CLIENT_ID=""
ENV VITE_KEYCLOAK_CLIENT_ID=${VITE_KEYCLOAK_CLIENT_ID}
# Configuração OIDC genérica (opcional). Se VITE_OIDC_ISSUER_URL ficar vazio, o issuer
# é montado com VITE_KEYCLOAK_URL + VITE_KEYCLOAK_REALM (compatibilidade).
ARG VITE_OIDC_ISSUER_URL=""
ENV VITE_OIDC_ISSUER_URL=${VITE_OIDC_ISSUER_URL}
ARG VITE_OIDC_CLIENT_ID=""
ENV VITE_OIDC_CLIENT_ID=${VITE_OIDC_CLIENT_ID}
# Scopes solicitados ao IdP (vazio → openid).
ARG VITE_OIDC_SCOPE=""
ENV VITE_OIDC_SCOPE=${VITE_OIDC_SCOPE}
# Caminho do claim de papéis no access token (vazio → realm_access.roles).
ARG VITE_OIDC_ROLES_CLAIM=""
ENV VITE_OIDC_ROLES_CLAIM=${VITE_OIDC_ROLES_CLAIM}
ARG VITE_TOKEN_REFRESH_MS=""
ENV VITE_TOKEN_REFRESH_MS=${VITE_TOKEN_REFRESH_MS}
# Prefixo público do app (ex.: /app-painel/) e base da API (ex.: /api-painel).
# Vazio → raiz / mesma origem. Valores embutidos no build.
ARG VITE_BASE_PATH=""
ENV VITE_BASE_PATH=${VITE_BASE_PATH}
ARG VITE_API_PAINEL_URL=""
ENV VITE_API_PAINEL_URL=${VITE_API_PAINEL_URL}
RUN npm run build

FROM docker.io/library/nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
