# TODO

## Exibir a prioridade nas listas da UI (triagem e atendimento)

A coluna "Prioridade" já existe em "Aguardando atendimento" (`Triagem.jsx`) e em "Fila Aguardando"
(`Atendimento.jsx`). Falta:
- [ ] (Opcional) ordenar/realçar os prioritários no topo da lista visual, lembrando
  que a ordem real de chamada é decidida pela fila JMS, não pela tabela.

---

## Presença/sessão do atendente (pré-requisito para liberação oportunista da pré-triagem)

**Contexto:** hoje "iniciar estação" é ação **só do front** (`Atendimento.jsx` resolve
o `estacaoId` e grava em `localStorage`). O backend **não** registra que o atendente
assumiu a estação — ele só descobre a estação embutida no `POST /api/atendimento/chamar`.
Não há `POST` de iniciar-estação, nem heartbeat de atendente, nem associação
persistida atendente↔estação. O único sinal server-side de atividade é o *atendimento
ativo* (`CHAMANDO`/`EM_ATENDIMENTO`), que diz quem está **ocupado**, não quem está
**presente e ocioso**.

**Motivação:** a pré-triagem de agendados (já implementada; ver
[README-api-atendimento.md](README-api-atendimento.md#pré-triagem-retenção-de-agendados-adiantados))
retém quem chega com muita antecedência. Como otimização, ela poderia soltar um agendado retido
antes da janela **quando há atendente livre para o serviço**. Isso exige um conceito
de presença/ociosidade do atendente que não existe. Também é útil por si só (saber
quem está trabalhando, em qual estação, liberar a estação ao sair).

**Esboço (a detalhar quando for priorizado):**
- [ ] Endpoint para **iniciar estação** no backend (registra atendente↔estação↔agência),
  hoje inexistente.
- [ ] **Desativar/encerrar** a sessão da estação (logout, troca de estação, inatividade).
- [ ] **Heartbeat/expiração** da sessão do atendente (análogo ao `painel-heartbeat`),
  para distinguir "presente e ocioso" de "foi embora".
- [ ] Derivar "atendente livre para o serviço" = presente + apto (permissão) + sem
  atendimento ativo. Alimenta a liberação oportunista da pré-triagem.

---

## Login via IdP OAuth2/OIDC externo

- [ ] Validar `aud`/`azp` nas APIs. Hoje elas aceitam qualquer token do realm, o que
  importa mais quando o IdP é compartilhado com outros sistemas.

---

## Frontends agnósticos de IdP OIDC

**Objetivo:** os apps falarem com qualquer IdP OIDC (Authorization Code + PKCE), sem nada
específico de Keycloak no código nem nas variáveis. A troca do `keycloak-js` já foi feita.
- [ ] Validar com o Keycloak do laboratório e, se possível, com um segundo IdP OIDC.
  Conferido no Keycloak do compose: o discovery responde com o mesmo `issuer` do `iss` do token, com PKCE
  `S256` e `end_session_endpoint`. Falta o login no navegador (nos dois IdPs) e um segundo IdP OIDC.

---

## Painéis sem login interativo (credencial do painel / pareamento)

O desenho e a implementação (emissão na `api-atendimento`, validação na `api-painel`, pareamento no
`app-painel`) estão feitos e documentados em
[README.md](README.md#credencial-do-painel-e-pareamento) e nos READMEs dos módulos. Pendências:
- [x] Removido da `api-painel` do chart umbrella (`k3d-cluster-istio-rancher/cluster/examples/fila-atendimento-umbrella-chart`) o `sharedEnvOidc` e o truststore do IdP. Falta só reaplicar no cluster e conferir que a `api-painel` sobe e aceita a credencial do painel.
- [ ] Validar na máquina do monitor, com o Web-App aberto no navegador: reiniciar o Windows e confirmar que o painel volta
  com a credencial (no `localStorage`), sem pedir nada. Validar também o SSE via `fetch` no navegador usado.
