#!/bin/bash
# 02-teste-painel-sse.sh
# Simula conexões SSE para múltiplas agências e painéis sem usar navegador.
# Cada painel usa a CREDENCIAL DE PAINEL (JWT de dispositivo), como o monitor real:
#   1) o admin da agência (admin-agencia-XXXX, no Keycloak) chama na api-atendimento
#      POST /api/admin/painel/{id}/credencial e recebe o token do painel;
#   2) o painel abre o SSE com "Authorization: Bearer <credencial>" (sem ?access_token=).
# As credenciais são geradas A CADA EXECUÇÃO e ficam só num diretório temporário, apagado ao
# final: não há cache nem reaproveitamento. Gerar uma nova também invalida a anterior do mesmo
# painel, então um token de uma execução anterior não serviria mesmo.
# Se a agência ou o painel ainda não existirem no banco, são criados (API admin, idempotente).
# Eventos são exibidos em TEMPO REAL no terminal conforme chegam.
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/config.sh"
BASE_URL="$BASE_URL_PAINEL"
CLIENT_ID="fila-painel"
PASSWORD="pwd"
TOTAL_CONEXOES=$((NUM_AGENCIAS * NUM_PAINEIS_POR_AGENCIA))
echo "=== Teste Massivo SSE (tempo real) ==="
echo "Agências: $NUM_AGENCIAS"
echo "Painéis por agência: $NUM_PAINEIS_POR_AGENCIA"
echo "Total de conexões SSE: $TOTAL_CONEXOES"
echo ""
# Credenciais desta execução (descartadas ao sair, inclusive em Ctrl+C ou erro).
CRED_DIR=$(mktemp -d)
trap 'rm -rf "$CRED_DIR"' EXIT
: > "$CRED_DIR/falhas"
# ─── GERAR CREDENCIAIS DOS PAINÉIS ───────────────────────
# Uma tarefa por agência (em paralelo, até MAX_PARALELO): token do admin, localiza (ou cria) o
# painel e gera a credencial. Cada credencial vai para $CRED_DIR/<agencia>.<painel>.
registrar_falha() {
  echo "$1" >> "$CRED_DIR/falhas"
}
gerar_agencia() {
  local a=$1 p ID TOKEN ADMIN_TOKEN PAINEIS AGENCIA_ID
  AGENCIA_ID=$(printf "agencia-%04d" "$a")
  ADMIN_TOKEN=$(curl -s -X POST "$KEYCLOAK_URL" \
    -d "client_id=$CLIENT_ID" \
    -d "grant_type=password" \
    -d "username=admin-${AGENCIA_ID}" \
    -d "password=$PASSWORD" | jq -r '.access_token // empty')
  if [ -z "$ADMIN_TOKEN" ]; then
    registrar_falha "$AGENCIA_ID: sem token do admin (rode 01-setup-usuarios-keycloak.sh)"
    return
  fi
  local AUTH="Authorization: Bearer $ADMIN_TOKEN"
  PAINEIS=$(curl -s -H "$AUTH" "$BASE_URL_ATENDIMENTO/api/admin/painel/$AGENCIA_ID")
  for p in $(seq 1 "$NUM_PAINEIS_POR_AGENCIA"); do
    ID=$(echo "$PAINEIS" | jq -r --argjson n "$p" '.[]? | select(.numeroPainel == $n) | .id' 2>/dev/null)
    if [ -z "$ID" ]; then
      # Agência/painel ainda não existem: cria (ambos idempotentes no lado do teste)
      curl -s -o /dev/null -X POST -H "$AUTH" -H "Content-Type: application/json" \
        -d "{\"id\":\"$AGENCIA_ID\",\"nome\":\"Agência $a - Teste\"}" \
        "$BASE_URL_ATENDIMENTO/api/admin/agencia"
      ID=$(curl -s -X POST -H "$AUTH" -H "Content-Type: application/json" \
        -d "{\"agenciaId\":\"$AGENCIA_ID\",\"numeroPainel\":$p,\"localizacao\":\"Teste - Painel $p\"}" \
        "$BASE_URL_ATENDIMENTO/api/admin/painel" | jq -r '.id // empty' 2>/dev/null)
    fi
    if [ -z "$ID" ]; then
      registrar_falha "$AGENCIA_ID/painel-$p: não foi possível localizar nem criar o painel"
      continue
    fi
    TOKEN=$(curl -s -X POST -H "$AUTH" \
      "$BASE_URL_ATENDIMENTO/api/admin/painel/$ID/credencial" | jq -r '.token // empty' 2>/dev/null)
    if [ -n "$TOKEN" ]; then
      echo "$TOKEN" > "$CRED_DIR/$AGENCIA_ID.$p"
    else
      registrar_falha "$AGENCIA_ID/painel-$p: a api-atendimento não devolveu a credencial (chave privada configurada?)"
    fi
  done
}
export -f gerar_agencia registrar_falha
export CRED_DIR KEYCLOAK_URL CLIENT_ID PASSWORD BASE_URL_ATENDIMENTO NUM_PAINEIS_POR_AGENCIA
echo "Gerando credenciais dos painéis ($NUM_AGENCIAS agências, até $MAX_PARALELO em paralelo)..."
seq 1 "$NUM_AGENCIAS" | xargs -P "$MAX_PARALELO" -I{} bash -c 'gerar_agencia {}'
CREDS_OK=$(find "$CRED_DIR" -maxdepth 1 -type f -name 'agencia-*' | wc -l)
CREDS_FAIL=$(wc -l < "$CRED_DIR/falhas" | tr -d ' ')
echo "       Credenciais: $CREDS_OK ok | Falhas: $CREDS_FAIL"
if [ "$CREDS_FAIL" -gt 0 ]; then
  echo "       Primeiras falhas:"
  head -5 "$CRED_DIR/falhas" | sed 's/^/         /'
fi
if [ "$CREDS_OK" -eq 0 ]; then
  echo "ERRO: nenhuma credencial gerada. Confira o 01-setup-usuarios-keycloak.sh e se a api-atendimento está no ar." >&2
  exit 1
fi
# A api-painel recebe cada credencial vigente por evento no Artemis; dá um instante para propagar.
sleep 2
# ─── PREFLIGHT: garante que o endpoint SSE responde ANTES de abrir N conexões ───
# Sem isto, com os serviços fora o script abria 120 curls que morriam na hora e o
# 'wait' final retornava em silêncio ("não prende a console"). Aqui falhamos alto.
#
# ATENÇÃO (SSE): não dá para usar 'curl -o /dev/null -w %{http_code}' num endpoint
# SSE — o stream NUNCA termina, então o curl bate no --max-time, é morto por timeout
# e reporta http_code=000 mesmo com o serviço saudável (falso negativo). A forma
# correta é ler apenas a LINHA DE STATUS e os HEADERS iniciais (que chegam de
# imediato) com -D (dump de headers), descartando o corpo que segue aberto.
PREFLIGHT_AGENCIA=$(printf "agencia-%04d" 1)
PREFLIGHT_TOKEN=$(cat "$CRED_DIR/$PREFLIGHT_AGENCIA.1" 2>/dev/null)
PREFLIGHT_URL="$BASE_URL/api/painel/sse/$PREFLIGHT_AGENCIA/1"
echo ""
echo "Preflight: verificando endpoint SSE em $BASE_URL ..."
# Captura os headers de resposta num arquivo temporário. O --max-time encerra o
# stream (ele não para sozinho), mas os headers já foram escritos antes disso.
#
# JANELA: o endpoint SSE pode demorar vários segundos para emitir o primeiro byte
# (o registro cria um listener JMS no Artemis ANTES de responder — medimos ~7s com
# o broker recém-reiniciado). Por isso --max-time 12, não 3-4; com janela curta o
# curl morre antes dos headers e reporta falso "sem resposta".
PF_HEADERS=$(mktemp)
curl -s -N --max-time 12 -D "$PF_HEADERS" -o /dev/null \
  -H "Authorization: Bearer $PREFLIGHT_TOKEN" "$PREFLIGHT_URL" 2>/dev/null
# Linha de status (ex.: "HTTP/1.1 200 OK") e content-type a partir dos headers.
PF_STATUS_LINE=$(grep -i '^HTTP/' "$PF_HEADERS" | tail -1)
PF_CODE=$(echo "$PF_STATUS_LINE" | awk '{print $2}')
PF_CTYPE=$(grep -i '^content-type:' "$PF_HEADERS" | tail -1 | tr -d '\r' | awk '{print $2}')
rm -f "$PF_HEADERS"
if [ -z "$PF_CODE" ]; then
  echo "ERRO: não foi possível conectar em $BASE_URL (nenhuma resposta HTTP)." >&2
  echo "       Os serviços estão no ar? Verifique 'docker compose ps' e, se necessário, 'docker compose up -d'." >&2
  exit 1
fi
if [ "$PF_CODE" = "401" ] || [ "$PF_CODE" = "403" ]; then
  echo "ERRO: a api-painel recusou a credencial (HTTP $PF_CODE)." >&2
  echo "       Confira se o public.pem da api-painel é o par do private.pem da api-atendimento" >&2
  echo "       (infra/painel-credencial) e veja 'docker compose logs api-painel'." >&2
  exit 1
fi
if [ "$PF_CODE" != "200" ]; then
  echo "ERRO: endpoint SSE respondeu HTTP $PF_CODE (esperado 200)." >&2
  echo "       Um 404 text/plain normalmente significa que o api-painel está fora e o Traefik" >&2
  echo "       caiu no fallback do frontend. Verifique 'docker compose ps'." >&2
  exit 1
fi
case "$PF_CTYPE" in
  text/event-stream*) : ;;  # ok — é SSE de verdade
  *)
    echo "ERRO: resposta 200 mas Content-Type='$PF_CTYPE' (esperado text/event-stream)." >&2
    echo "       Provável roteamento errado (a requisição caiu no frontend, não na API)." >&2
    exit 1 ;;
esac
echo "       OK: 200 text/event-stream."
echo ""
echo "Conectando $TOTAL_CONEXOES painéis..."
echo "Eventos aparecerão abaixo em tempo real. Ctrl+C para encerrar."
echo "────────────────────────────────────────────────────────"
# Controle de stats e cleanup
STATS_DIR=$(mktemp -d)
cleanup() {
  echo ""
  echo "Encerrando conexões..."
  kill $(jobs -p) 2>/dev/null
  wait 2>/dev/null
  # Totalização
  TOTAL_EVENTOS=$(cat "$STATS_DIR/total" 2>/dev/null || echo 0)
  CHAMANDO=$(cat "$STATS_DIR/CHAMANDO" 2>/dev/null || echo 0)
  EM_ATENDIMENTO=$(cat "$STATS_DIR/EM_ATENDIMENTO" 2>/dev/null || echo 0)
  FINALIZADO=$(cat "$STATS_DIR/FINALIZADO" 2>/dev/null || echo 0)
  AGUARDANDO=$(cat "$STATS_DIR/AGUARDANDO" 2>/dev/null || echo 0)
  OUTROS=$((TOTAL_EVENTOS - CHAMANDO - EM_ATENDIMENTO - FINALIZADO - AGUARDANDO))
  echo ""
  echo "════════════════════════════════════════"
  echo "         TOTALIZAÇÃO DE EVENTOS"
  echo "════════════════════════════════════════"
  echo "  Total de eventos:  $TOTAL_EVENTOS"
  echo "  AGUARDANDO:        $AGUARDANDO"
  echo "  CHAMANDO:          $CHAMANDO"
  echo "  EM_ATENDIMENTO:    $EM_ATENDIMENTO"
  echo "  FINALIZADO:        $FINALIZADO"
  if [ "$OUTROS" -gt 0 ]; then
    echo "  Outros:            $OUTROS"
  fi
  echo "════════════════════════════════════════"
  rm -rf "$STATS_DIR"
  exit 0
}
trap cleanup SIGINT SIGTERM
# Inicializa contadores
echo 0 > "$STATS_DIR/total"
echo 0 > "$STATS_DIR/CHAMANDO"
echo 0 > "$STATS_DIR/EM_ATENDIMENTO"
echo 0 > "$STATS_DIR/FINALIZADO"
echo 0 > "$STATS_DIR/AGUARDANDO"
# Uma conexão SSE de um painel. Se o servidor recusar (curl --fail sai com 22, HTTP >= 400),
# tenta de novo algumas vezes: cobre a credencial ainda não propagada à api-painel.
conectar() {
  local AGENCIA_ID=$1 p=$2 TOKEN=$3 tentativas=0 rc line TIMESTAMP DATA STATUS
  while [ "$tentativas" -lt 5 ]; do
    curl -s -N --fail -H "Authorization: Bearer $TOKEN" \
      "$BASE_URL/api/painel/sse/$AGENCIA_ID/$p" | \
      while IFS= read -r line; do
        if [[ "$line" == data:* ]]; then
          TIMESTAMP=$(date '+%H:%M:%S')
          DATA="${line#data:}"
          echo "[$TIMESTAMP] $AGENCIA_ID/painel-$p → $DATA"
          # Incrementa contadores
          flock "$STATS_DIR/total.lock" bash -c "echo \$(( \$(cat '$STATS_DIR/total') + 1 )) > '$STATS_DIR/total'"
          STATUS=$(echo "$DATA" | jq -r '.status // empty' 2>/dev/null)
          if [ -n "$STATUS" ] && [ -f "$STATS_DIR/$STATUS" ]; then
            flock "$STATS_DIR/$STATUS.lock" bash -c "echo \$(( \$(cat '$STATS_DIR/$STATUS') + 1 )) > '$STATS_DIR/$STATUS'"
          fi
        fi
      done
    rc=${PIPESTATUS[0]}
    if [ "$rc" -eq 22 ]; then
      tentativas=$((tentativas + 1))
      sleep 2
      continue
    fi
    return
  done
  echo "[$(date '+%H:%M:%S')] $AGENCIA_ID/painel-$p → conexão recusada após $tentativas tentativas" >&2
}
# Abre conexões SSE para cada agência/painel
for a in $(seq 1 $NUM_AGENCIAS); do
  AGENCIA_ID=$(printf "agencia-%04d" "$a")
  for p in $(seq 1 $NUM_PAINEIS_POR_AGENCIA); do
    CRED_FILE="$CRED_DIR/$AGENCIA_ID.$p"
    # Pula painéis sem credencial
    [ ! -f "$CRED_FILE" ] && continue
    conectar "$AGENCIA_ID" "$p" "$(cat "$CRED_FILE")" &
  done
done
echo "[$(date '+%H:%M:%S')] $TOTAL_CONEXOES painéis aguardando eventos..."
echo ""
# Mantém o script rodando até Ctrl+C
wait
