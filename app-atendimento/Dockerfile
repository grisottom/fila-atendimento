# Imagens base do registry corporativo (node:20-alpine não existe lá; 22 é a usada no ap1232)
FROM registry-ctn.prevnet/library/node:22-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY index.html vite.config.js ./
COPY src ./src
COPY public ./public
# Configuração do IdP OIDC (opcional no build: em runtime vale OIDC_* do container, ver
# docker-entrypoint.d/40-app-config.sh). O Vite embute variáveis VITE_* no momento do build.
# Issuer do IdP (vazio → http://localhost:8080/realms/fila-atendimento, o do compose local).
ARG VITE_OIDC_ISSUER_URL=""
ENV VITE_OIDC_ISSUER_URL=${VITE_OIDC_ISSUER_URL}
# client_id público do app (vazio → fila-atendimento).
ARG VITE_OIDC_CLIENT_ID=""
ENV VITE_OIDC_CLIENT_ID=${VITE_OIDC_CLIENT_ID}
# Scopes solicitados ao IdP (vazio → openid).
ARG VITE_OIDC_SCOPE=""
ENV VITE_OIDC_SCOPE=${VITE_OIDC_SCOPE}
# Caminho do claim de papéis no access token (vazio → realm_access.roles).
ARG VITE_OIDC_ROLES_CLAIM=""
ENV VITE_OIDC_ROLES_CLAIM=${VITE_OIDC_ROLES_CLAIM}
# Prefixo público do app (ex.: /app-atendimento/) e base da API (ex.: /api-atendimento).
# Vazio → raiz / mesma origem. Valores embutidos no build.
ARG VITE_BASE_PATH=""
ENV VITE_BASE_PATH=${VITE_BASE_PATH}
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# nginx 1.31 (Alpine) do registry corporativo. Escuta na 8080 (porta não privilegiada): funciona sem root,
# inclusive com o UID aleatório do OpenShift.
FROM registry-ctn.prevnet/library/nginx:1.31-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Gera config/config.js (IdP) a partir de OIDC_* no start do container.
COPY docker-entrypoint.d/40-app-config.sh /docker-entrypoint.d/40-app-config.sh
RUN chmod 755 /docker-entrypoint.d/40-app-config.sh
EXPOSE 8080
