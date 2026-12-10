# app-atendimento

Frontend React usado pelos **atendentes e administradores** da agência. Reúne, em uma única aplicação com rotas por perfil, a triagem (recepção), o atendimento (chamada e ciclo) e a administração (configuração de painéis/estações, permissões de atendentes). Consome a REST API da `api-atendimento`.

> Visão geral do sistema completo está no [README raiz](README.md). O backend que atende este app é o [api-atendimento](README-api-atendimento.md).

---

## Stack

| Item | Versão / Tecnologia |
|------|---------------------|
| Framework | React 18 |
| Build/dev server | Vite 5 |
| Rotas | `react-router-dom` 6 |
| Data fetching | `swr` (revalidação/polling) |
| Autenticação | `oidc-client-ts` + `react-oidc-context` (OIDC genérico) |
| Porta (dev) | `3001` |
| Runtime (container) | build Node 20 → servido por Nginx |

---

## Perfis e rotas

A navegação (`App.jsx`) é montada conforme o papel do usuário (`keycloak.hasRealmRole`):

| Rota | Tela | Acesso |
|------|------|--------|
| `/triagem` | Triagem | `admin` ou `atendente` |
| `/atendimento` | Atendimento (rota padrão) | todos autenticados |
| `/configuracao` | Configuração (painéis, estações, painel↔serviço) | `admin` |
| `/atendentes` | Atendentes (permissões) | `admin` |

### Triagem
Recepciona a pessoa por CPF, consulta agendamentos do dia, gera a senha e insere na fila (`POST /api/triagem/recepcionar`). Ao recepcionar, abre um diálogo com a senha (com opção de imprimir) e registra a senha no histórico do dia.

A tela mostra ainda uma lista **"Aguardando atendimento"** (recarregada a cada 5s via SWR, `GET /api/triagem/atendimentos/{agenciaId}`) com os itens do dia que ainda não foram atendidos (`AGUARDANDO`, `AGENDADO_FUTURO`, `AUSENTE`, `CANCELADO`, `FALHA_DLQ`). A coluna **Prioridade** mostra a categoria calculada na triagem (Emergência, Especial (80+), Por lei, ou "—"), com cor para os prioritários. Nela o operador tem duas intervenções manuais:

- **Alterar o serviço** de um item que **não** está `AGUARDANDO`: clicar no `Id_Atend` carrega o item no formulário e o "Recepcionar" vira uma atualização (`PUT /api/triagem/atualizar/{id}`), devolvendo-o à fila como `AGUARDANDO`.
- **Republicar** na fila do broker: o botão **Republicar** (`POST /api/triagem/republicar/{id}`) aparece **somente** para itens com status `AGUARDANDO` ou `FALHA_DLQ`. É a rede de segurança operacional para quando a mensagem se perdeu no broker (o item está na tabela mas não há mensagem na fila para o atendente consumir) ou quando o item esgotou as tentativas automáticas de reprocessamento e caiu em `FALHA_DLQ`. A ação recoloca a mensagem na fila e zera o contador anti-loop — o item volta a poder ser chamado. Detalhes do ciclo de DLQ e do `FALHA_DLQ` em [README-api-atendimento.md](README-api-atendimento.md#resiliência-outbox-redelivery-e-dlq).

### Atendimento
Fluxo do atendente:
1. **Iniciar estação** — escolhe tipo (`MESA`/`GUICHE`/`SALA`) e número; o app resolve o `estacaoId` correspondente (`GET /api/atendimento/estacoes/{agenciaId}`). A estação fica guardada em `localStorage`.
2. **Chamar próximo** (`POST /api/atendimento/chamar`) — se o backend responder com `id` nulo (duplicata reentregue ou item ainda não disponível), o app **não** carrega um atendimento ativo e apenas destaca o aviso devolvido, orientando a tentar novamente.
3. **Ciclo** — conforme o status, aciona `ausentar` / `iniciar` / `finalizar` / `cancelar`.

A tela também mostra "Meus Serviços" (`GET /api/atendimento/meus-servicos`) e a "Fila Aguardando" (`GET /api/atendimento/fila-disponivel`), esta recarregada a cada 5s via SWR. A tabela tem a coluna **Prioridade** (mesmos rótulos da triagem). A ordem real de chamada é a da fila JMS (prioridade, depois FIFO), não a das linhas da tabela.

### Configuração e Atendentes (admin)
Telas administrativas para CRUD de painéis e estações, associação painel↔serviço e gestão das permissões (`basica`/`normal`/`especial`) dos atendentes.

A agência é obtida automaticamente do claim `agencia` do token e exibida como campo somente-leitura.

**Credencial dos painéis:** a tabela de painéis mostra o estado da credencial (sem credencial / ativa até `dd/mm/aaaa` / revogada) e os botões **Gerar credencial** (ou **Gerar nova**, com confirmação, pois invalida a atual) e **Revogar**. Ao gerar, o token é exibido **uma única vez**, com:
- **Abrir painel neste computador:** abre o `app-painel` com o token no fragmento da URL (`#token=...`, que não vai ao servidor nem a logs). Use o app-atendimento no computador do monitor, no mesmo navegador/perfil que o painel usará, para o `localStorage` do painel receber a credencial.
- **Copiar token:** para colar na tela de pareamento do painel.


**Instalador do monitor:** o botão **Baixar instalador do monitor (Windows + Firefox)**, abaixo da tabela de painéis, gera `instalar-painel-monitor.cmd`, um instalador de um arquivo só, com a URL do painel (`APP_PAINEL_URL`) e a desta tela de Configuração. Roda no computador do monitor e cria o perfil dedicado do Firefox, os atalhos "Painel" (quiosque) e "Parear painel" e a inicialização automática. Não leva a credencial. Os arquivos-base ficam em `public/instalador/`; ver o README do `app-painel`.

A URL do `app-painel` vem de `APP_PAINEL_URL` (runtime, via `config.js`) ou `VITE_APP_PAINEL_URL` (build); o padrão é `http://localhost:3000`.

---

## Comunicação com o backend (`services/api.js`)

Um wrapper sobre `fetch` que, antes de cada chamada:
- Garante um token válido com `keycloak.updateToken(30)` (renova se faltar menos de 30s).
- Envia `Authorization: Bearer <jwt>` e `Content-Type: application/json`.
- Em resposta não-OK, lança o corpo de erro (a API devolve `{ "erro": "..." }`); `204` vira `null`.

A base da API vem de `VITE_API_URL`. Os helpers expostos são `api.get/post/put/delete`.

---

## Autenticação

Login OIDC genérico (Authorization Code + PKCE S256) com `oidc-client-ts` + `react-oidc-context`, sem dependência de Keycloak. O `AuthProvider` fica em `src/index.jsx` e redireciona ao IdP se não houver sessão; a app só renderiza após autenticação. A configuração está em `src/services/oidc.js` (issuer e client_id; o resto vem do discovery). Os papéis e o claim `agencia` são lidos do **access token**. A renovação usa refresh token (`automaticSilentRenew`).

---

## Configuração (variáveis de build Vite)

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `VITE_OIDC_ISSUER_URL` | `http://localhost:8080/realms/fila-atendimento` | Issuer do IdP OIDC (o padrão é o do compose local). Em runtime, `OIDC_ISSUER_URL` do container vence. |
| `VITE_OIDC_CLIENT_ID` | `fila-atendimento` | client_id público. O login usa PKCE S256. |
| `VITE_OIDC_SCOPE` | `openid` | Scopes solicitados ao IdP. |
| `VITE_OIDC_ROLES_CLAIM` | `realm_access.roles` | Caminho (com pontos) do claim de papéis no access token. |
| `VITE_API_URL` | `""` (mesma origem) | Base da `api-atendimento` para as chamadas REST. |
| `VITE_APP_PAINEL_URL` | `http://localhost:3000` | URL pública do `app-painel` (botão "Abrir painel neste computador"). Em runtime, `APP_PAINEL_URL` do container vence. |

---

## Build e execução

```bash
# Dev server (porta 3001)
npm install
npm start

# Build de produção (gera dist/)
npm run build
```

Via Docker (multi-stage: build com `node:20-alpine`, servido por `nginx:1.31-alpine` (registry-ctn) na porta 8080, com fallback SPA `try_files ... /index.html`):

```bash
docker build -t app-atendimento .
```

Para subir o sistema completo (frontends, APIs, broker e Keycloak), use o `docker compose` descrito no [README raiz](README.md).
