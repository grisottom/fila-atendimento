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

## Instalação no computador do monitor (Windows + Firefox)

O painel roda no Firefox em modo quiosque, num perfil **dedicado** (a credencial fica no `localStorage` do perfil). Os arquivos estão em `app-atendimento/public/instalador/` (`instalar-painel.ps1` e `user.js`), servidos pelo próprio app-atendimento. Não precisa de administrador, exceto, talvez, para `-DesativarSuspensao` (não testado).

**Caminho rápido (um arquivo só):** no app-atendimento, em **Configuração > Painéis**, clique **Baixar instalador do monitor (Windows + Firefox)**. O arquivo `instalar-painel-monitor.cmd` já leva as URLs deste ambiente (o painel vem de `APP_PAINEL_URL`; o atendimento é a tela de Configuração em que você está). Copie-o para o computador do monitor e dê dois cliques. O Windows pode pedir confirmação por ser um arquivo baixado e sem assinatura. Ele extrai o `.ps1` e o `user.js` numa pasta temporária, roda o instalador (atalhos **Painel** e **Parear painel**, perfil e inicialização) e apaga a pasta. O token da credencial não vai no arquivo: o pareamento (passo 3) continua o mesmo. Para as demais opções (`-DesativarSuspensao`, `-PerfilDir`, etc.), use o passo a passo abaixo.

1. **Instalar o Firefox** (testado com o 161; `-kiosk` exige 71 ou mais) e copiar os dois arquivos de `app-atendimento/public/instalador/` para uma mesma pasta do computador.
2. **Rodar o script:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\instalar-painel.ps1 `
     -UrlPainel "https://<host>/app-painel/" `
     -UrlAtendimento "https://<host>/app-atendimento/configuracao" `
     -DesativarSuspensao
   ```
   Cria o perfil (padrão `C:\Painel\perfil`) com o `user.js`, os atalhos **Painel** (quiosque) e **Parear painel** na Área de Trabalho, e copia o atalho **Painel** para a pasta Inicializar. Outras opções: `-PerfilDir`, `-FirefoxExe`, `-PastaAtalhos`, `-SemInicializacao` e `-Remover` (apaga os atalhos; o perfil fica).
3. **Parear (uma vez por monitor):** abra **Parear painel**, entre como `admin`, vá em **Configuração > Painéis**, clique **Gerar credencial** e depois **Abrir painel neste computador**. O painel abre no mesmo perfil e guarda a credencial. Feche o Firefox: o perfil só aceita **uma instância por vez**, então o atalho **Painel** não abre enquanto o de pareamento estiver aberto.
4. **Usar:** abra **Painel**. Para sair do quiosque, use `Alt+F4`.
5. **Voltar sozinho após queda de energia:** além do atalho em Inicializar, configure no Windows o **login automático** do usuário (`netplwiz`, ou o Autologon da Sysinternals) e, na BIOS, "Restore on AC Power Loss = Power On". O script não faz o login automático, porque ele exige a senha do usuário.

**Cuidados**
- A credencial é guardada por **origem** (esquema + host + porta). A URL do painel do atalho precisa ter a mesma origem do `APP_PAINEL_URL` do app-atendimento; senão o quiosque abre sem credencial e mostra a tela de pareamento.
- O `user.js` desliga a atualização automática do Firefox, para não reiniciar no meio do expediente. Atualize o Firefox em janela de manutenção.
- Não use janela privativa (`-private-window`): o localStorage seria descartado ao fechar.
- Com HTTPS de CA privada ou corporativa, o `user.js` já manda o Firefox confiar nas CAs instaladas no Windows (`security.enterprise_roots.enabled`).
- Para trocar a credencial (revogada, vencida ou painel novo), repita o passo 3.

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
