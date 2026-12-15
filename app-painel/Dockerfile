# Imagens base do registry corporativo (node:20-alpine não existe lá; 22 é a usada no ap1232)
FROM registry-ctn.prevnet/library/node:22-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY index.html vite.config.js ./
COPY src ./src
COPY public ./public
# Prefixo público do app (ex.: /app-painel/) e base da API (ex.: /api-painel).
# Vazio → raiz / mesma origem. Valores embutidos no build.
ARG VITE_BASE_PATH=""
ENV VITE_BASE_PATH=${VITE_BASE_PATH}
ARG VITE_API_PAINEL_URL=""
ENV VITE_API_PAINEL_URL=${VITE_API_PAINEL_URL}
RUN npm run build

# nginx 1.31 (Alpine) do registry corporativo. Escuta na 8080 (porta não privilegiada): funciona sem root,
# inclusive com o UID aleatório do OpenShift.
FROM registry-ctn.prevnet/library/nginx:1.31-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
