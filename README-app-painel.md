# app-painel

Frontend React do **painel de chamadas**. Exibe, em tempo real, as senhas sendo chamadas/atendidas numa agência, para telas públicas (TVs/monitores). Consome os eventos via SSE da `api-painel`. É usado exclusivamente por usuários com papel `admin`.

> Visão geral do sistema completo está no [README raiz](README.md). O backend que alimenta este app é o [api-painel](README-api-painel.md).

---

## Stack

| Item | Versão / Tecnologia |
|------|---------------------|
| Framework | React 18 |
| Build/dev server | Vite 5 |
| Autenticação | `keycloak-js` 24 (OIDC) |
| Transporte em tempo real | `EventSource` (SSE) |
| Porta (dev) | `3000` |
| Runtime (container) | build Node 20 → servido por Nginx |

---

## Telas

O `App.jsx` bloqueia o acesso de quem não tem o papel `admin` (`keycloak.hasRealmRole("admin")`). Com acesso, há duas telas:

### Ativação do painel (`ConfiguracaoPainel`)
Formulário para "ativar" uma tela como um painel específico:
- **Agência** — preenchida automaticamente do claim `agencia` do token (campo somente-leitura).
- **Número do painel** — informado pelo operador.

A configuração é salva em `localStorage` (chave `painel_config_<username>`), então a tela reabre já ativada após refresh. "Desativar" limpa a configuração e os dados em cache daquele painel.

### Tela de chamadas (`TelaChamadas`)
Abre a conexão SSE e renderiza os cards das senhas:
- Cards com senha, nome, estação e status, coloridos por status (`CHAMANDO`, `EM_ATENDIMENTO`, `AUSENTE`, `FINALIZADO`); o status `CHAMANDO` **pisca** (animação `blink`).
- Lista de **histórico** de chamados abaixo dos cards ativos.
- `FINALIZADO` sai dos cards ativos; `AGUARDANDO` sai do histórico.

---

## Comunicação com o backend

### SSE
Conecta em `GET {VITE_API_PAINEL_URL}/api/painel/sse/{agenciaId}/{painelNumero}?access_token=<jwt>` e escuta o evento `painel-update`. O token vai no **query param** `access_token` porque o `EventSource` nativo do browser não suporta headers customizados (a `api-painel` aceita o token por query param justamente por isso).

### Reconexão com jitter
No `onerror` do `EventSource`, a reconexão não é imediata: aguarda um atraso **aleatório de 1–10s** antes de reabrir. Isso espalha no tempo a rajada de reconexões quando muitos painéis caem juntos (ex.: reinício de pods), evitando o "thundering herd" de `replay-request` no backend.

### Renovação de token
Enquanto o painel está aberto, um timer renova o token a cada 10 min (`keycloak.updateToken`) para manter a sessão do Keycloak viva (evita expiração por SSO Session Idle). Se a renovação falhar, faz logout.

> Observação: o JWT é validado apenas na **abertura** do stream SSE; ele não é revalidado enquanto a conexão fica aberta. A renovação acima mantém a sessão viva para as reconexões.

---

## Autenticação

Login OIDC genérico (Authorization Code + PKCE S256) com `oidc-client-ts` + `react-oidc-context`, sem dependência de Keycloak. O `AuthProvider` fica em `src/index.jsx` e redireciona ao IdP se não houver sessão; a app só renderiza após autenticação. A configuração está em `src/services/oidc.js` (issuer e client_id; o resto vem do discovery). Os papéis e o claim `agencia` são lidos do **access token**. A renovação usa refresh token (`automaticSilentRenew`).

---

## Configuração (variáveis de build Vite)

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `VITE_OIDC_ISSUER_URL` | (derivado, ver abaixo) | Issuer do IdP OIDC. |
| `VITE_OIDC_CLIENT_ID` | `fila-painel` | client_id público. O login usa PKCE S256. |
| `VITE_OIDC_SCOPE` | `openid` | Scopes solicitados ao IdP. |
| `VITE_OIDC_ROLES_CLAIM` | `realm_access.roles` | Caminho (com pontos) do claim de papéis no access token. |
| `VITE_KEYCLOAK_URL` | `http://localhost:8080` | Legado: se `VITE_OIDC_ISSUER_URL` estiver vazio, o issuer vira `{URL}/realms/{REALM}`. |
| `VITE_KEYCLOAK_REALM` | `fila-atendimento` | Legado, usado só na composição do issuer acima. |
| `VITE_KEYCLOAK_CLIENT_ID` | `fila-painel` | Legado: fallback de `VITE_OIDC_CLIENT_ID`. |
| `VITE_API_PAINEL_URL` | `""` (mesma origem) | Base da `api-painel` para a conexão SSE. |

---

## Build e execução

```bash
# Dev server (porta 3000)
npm install
npm start

# Build de produção (gera dist/)
npm run build
```

Via Docker (multi-stage: build com `node:20-alpine`, servido por `nginx:1.31-alpine` (registry-ctn) na porta 8080, com fallback SPA `try_files ... /index.html`):

```bash
docker build -t app-painel .
```

Para subir o sistema completo (frontends, APIs, broker e Keycloak), use o `docker compose` descrito no [README raiz](README.md).
