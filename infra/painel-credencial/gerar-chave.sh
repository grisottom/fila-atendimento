#!/usr/bin/env bash
# Gera o par de chaves RSA da credencial de painel, se ainda não existir.
#   private.pem -> api-atendimento (assina o JWT; PKCS#8)
#   public.pem  -> api-painel (só valida)
# Não sobrescreve: trocar a chave invalida todas as credenciais já emitidas.
set -euo pipefail
cd "$(dirname "$0")"

if [[ -f private.pem ]]; then
  echo "private.pem já existe; nada a fazer (apague os dois arquivos para gerar um novo par)."
  exit 0
fi

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out private.pem
openssl rsa -in private.pem -pubout -out public.pem
# O usuário do container pode não ser o dono do arquivo; leitura para todos (o diretório é local e ignorado pelo git).
chmod 644 private.pem public.pem
echo "Par de chaves gerado em $(pwd)."
