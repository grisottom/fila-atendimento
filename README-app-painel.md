# app-painel

Frontend React do **painel de chamadas**. Exibe, em tempo real, as senhas sendo chamadas/atendidas numa agência, para monitores públicos. Consome os eventos via SSE da `api-painel`. Não tem login: autentica com a **credencial do painel** (JWT gerado por um admin no app-atendimento), guardada no navegador do monitor.

> Visão geral do sistema completo está no [README raiz](README.md). O backend que alimenta este app é o [api-painel](README-api-painel.md).

---

## Stack

| Item | Versão / Tecnologia |
|------|---------------------|
| Framework | React 18 |
| Build/dev server | Vite 5 |
| Autenticação | credencial de painel (JWT RS256 emitido pela `api-atendimento`) |
| Transporte em tempo real | SSE lido via `fetch` (token no header `Authorization`) |
| Porta (dev) | `3000` |
| Runtime (container) | build Node 20 → servido por Nginx |

---

## Telas

### Pareamento (`Pareamento`)
Aparece quando não há credencial válida no navegador. O admin gera a credencial em **Configuração > Painéis** no app-atendimento e a cola aqui. O caminho normal é abrir o painel pelo app-atendimento com o token no **fragmento** da URL (`#token=...`): o `index.jsx` grava a credencial e remove o fragmento da barra de endereço. O fragmento não é enviado ao servidor, então não aparece em logs de acesso.

### Tela de chamadas (`TelaChamadas`)
Agência e número do painel vêm dos claims `agencia` e `painel` da credencial (nada é digitado). Abre a conexão SSE e renderiza os cards das senhas:
- Cards com senha, nome, estação e status, coloridos por status (`CHAMANDO`, `EM_ATENDIMENTO`, `AUSENTE`, `FINALIZADO`); o status `CHAMANDO` **pisca** (animação `blink`).
- Lista de **histórico** de chamados abaixo dos cards ativos.
- `FINALIZADO` sai dos cards ativos; `AGUARDANDO` sai do histórico.
- Avisos na tela: sem conexão, credencial recusada pelo servidor e credencial perto de vencer (menos de 30 dias).

---

## Comunicação com o backend

### SSE
`GET {VITE_API_PAINEL_URL}/api/painel/sse/{agenciaId}/{painelNumero}` com `Authorization: Bearer <credencial>`, lido por `src/services/sse.js` (parser SSE sobre `fetch`). O `EventSource` nativo não envia headers, o que obrigava a pôr o token na URL; a `api-painel` não aceita mais `?access_token=`. Escuta o evento `painel-update`; comentários `:ping` do servidor são ignorados.

### Reconexão com jitter
Se a conexão cai, a reconexão aguarda um atraso **aleatório de 1–10s**, para espalhar a rajada de `replay-request` quando muitos painéis caem juntos.

Se o servidor responde 401/403 (credencial revogada, substituída, ou a `api-painel` ainda carregando as credenciais na subida), o painel **não apaga a credencial**: mostra o aviso e tenta de novo a cada 30–60s. O botão "Parear novamente" descarta a credencial e volta ao pareamento.

> A credencial é validada pela `api-painel` só ao abrir o stream, mas ela encerra a conexão aberta quando a credencial é revogada ou substituída.

---

## Autenticação

Credencial de dispositivo: JWT RS256 emitido pela `api-atendimento` (claims `agencia`, `painel`, `scope=painel:read`, `jti`, `exp`; validade padrão 365 dias). Fica no `localStorage` (chave `painel_credencial`), por isso sobrevive a fechar o navegador e a queda de energia. Ela só permite ler o SSE daquele painel: o vazamento não dá acesso de admin. O app não confere a assinatura (isso é da `api-painel`), só o formato e a validade. Revogação: o admin revoga no app-atendimento (a `api-painel` passa a recusar o token e derruba a conexão aberta).

Para trocar de painel ou renovar, gere uma nova credencial e faça o pareamento de novo; a nova substitui a anterior. A renovação automática não existe: o painel avisa quando faltam menos de 30 dias.

---

## Configuração (variáveis de build Vite)

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `VITE_API_PAINEL_URL` | `""` (mesma origem) | Base da `api-painel` para a conexão SSE. |
| `VITE_BASE_PATH` | `/` | Prefixo público do app (ex.: `/app-painel/`). |

As variáveis `VITE_OIDC_*`, `VITE_KEYCLOAK_*` e `VITE_TOKEN_REFRESH_MS`, e as variáveis `OIDC_*` do container, não são mais usadas.

---

## Uso no computador do monitor

O painel é um Web-App: abra a URL do `app-painel` no navegador do monitor (em **Configuração > Painéis** do app-atendimento há o link **Abrir Web-App do painel**), faça o pareamento uma vez (**Gerar credencial** e **Abrir painel neste computador**) e deixe a página em tela cheia (`F11`).

- A credencial fica no `localStorage` do navegador, por **origem** (esquema + host + porta). Use sempre a mesma URL e o mesmo navegador/perfil do pareamento; não use janela privativa.
- Para o painel voltar após reinício, configure o navegador para abrir a URL ao iniciar e o Windows para fazer login automático.
- **PWA:** o `app-painel` tem `manifest.webmanifest` (modo tela cheia) e ícones em `public/`. Na tela de pareamento aparece o botão **Instalar painel (PWA)** quando o navegador permite (HTTPS ou `localhost`, app ainda não instalado); também dá para usar o menu do navegador (Instalar app). Instalado, o painel abre em janela própria e a credencial continua no `localStorage` da mesma origem. **Quiosque:** o manifest já pede tela cheia, e a tela de chamadas entra em tela cheia no primeiro toque, clique ou tecla (o navegador exige esse gesto). Para um modo quiosque de verdade (sem barra, sem sair por atalhos comuns), abra o app com a flag do navegador, por exemplo no Chrome: `chrome.exe --kiosk --app=https://<host>/app-painel/ --user-data-dir=C:\Painel\perfil`. Use sempre o mesmo `--user-data-dir` do pareamento, porque a credencial fica no `localStorage` do perfil. Alt+F4 fecha. A flag é do atalho do monitor, não do PWA. Não há service worker: sem rede, o painel não abre.
- Para trocar a credencial (revogada, vencida ou painel novo), repita o pareamento.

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
