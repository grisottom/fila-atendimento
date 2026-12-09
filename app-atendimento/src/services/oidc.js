import { UserManager, WebStorageStateStore } from "oidc-client-ts";

// Configuração genérica de IdP OIDC (Authorization Code + PKCE S256). O discovery
// ({issuer}/.well-known/openid-configuration) fornece os demais endpoints.
//
// Variáveis de build (podem ser sobrescritas em runtime por window.__APP_CONFIG__, que o
// docker-entrypoint.d/40-app-config.sh gera em config/config.js a partir de OIDC_*):
//   VITE_OIDC_ISSUER_URL   issuer do IdP (ex.: https://sso.exemplo.com/realms/meu-realm)
//   VITE_OIDC_CLIENT_ID    client_id público do app
//   VITE_OIDC_SCOPE        scopes solicitados (default: openid, o mesmo que o keycloak-js enviava)
//   VITE_OIDC_ROLES_CLAIM  caminho do claim de papéis no access token (default: realm_access.roles)
//
// Compatibilidade: se VITE_OIDC_ISSUER_URL não vier, o issuer é montado a partir de
// VITE_KEYCLOAK_URL + VITE_KEYCLOAK_REALM (e VITE_KEYCLOAK_CLIENT_ID para o client_id).
const env = { ...import.meta.env, ...(window.__APP_CONFIG__ || {}) };

const keycloakUrl = (env.VITE_KEYCLOAK_URL || "http://localhost:8080").replace(/\/+$/, "");
const keycloakRealm = env.VITE_KEYCLOAK_REALM || "fila-atendimento";

export const issuer = env.VITE_OIDC_ISSUER_URL || `${keycloakUrl}/realms/${keycloakRealm}`;
export const clientId = env.VITE_OIDC_CLIENT_ID || env.VITE_KEYCLOAK_CLIENT_ID || "fila-atendimento";
const rolesClaim = env.VITE_OIDC_ROLES_CLAIM || "realm_access.roles";

export const userManager = new UserManager({
  authority: issuer,
  client_id: clientId,
  redirect_uri: `${window.location.origin}${import.meta.env.BASE_URL}`,
  post_logout_redirect_uri: `${window.location.origin}${import.meta.env.BASE_URL}`,
  response_type: "code", // PKCE S256 é aplicado pela biblioteca
  // Só "openid": o realm não atribui o scope "profile" aos clients (o Keycloak recusa
  // scopes não atribuídos com "Invalid scopes"). Claims vêm do access token.
  scope: env.VITE_OIDC_SCOPE || "openid",
  // Renovação automática via refresh_token antes do access token expirar.
  automaticSilentRenew: true,
  // Mantém a sessão só na aba (o keycloak-js não persistia o token).
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
});

// Usuário autenticado atual. O App só renderiza depois do login (ver index.jsx), então
// os componentes podem ler os claims de forma síncrona, como faziam com keycloak.tokenParsed.
let usuario = null;
export function definirUsuario(u) {
  usuario = u;
}
userManager.events.addUserLoaded(definirUsuario);

// Remove ?code=&state= da URL depois do login.
export function onSigninCallback() {
  window.history.replaceState({}, document.title, window.location.pathname);
}

// Claims do access token (onde o Keycloak coloca realm_access e o claim `agencia`).
// O profile da biblioteca vem do id_token, que pode não ter esses claims.
export function claimsDo(user) {
  const token = user?.access_token;
  if (!token) return {};
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(payload)
        .split("")
        .map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0"))
        .join("")
    );
    return JSON.parse(json);
  } catch {
    return {};
  }
}

// Equivalente a keycloak.tokenParsed.
export function tokenParsed() {
  return claimsDo(usuario);
}

// Equivalente a keycloak.hasRealmRole (claim configurável).
export function hasRole(papel) {
  const roles = rolesClaim
    .split(".")
    .reduce((obj, chave) => (obj == null ? undefined : obj[chave]), tokenParsed());
  return Array.isArray(roles) && roles.includes(papel);
}

// Equivalente a keycloak.updateToken(minValidade) + keycloak.token: devolve o access
// token, renovando se faltar menos de `minValidadeSeg` segundos para expirar.
export async function tokenValido(minValidadeSeg = 30) {
  let user = await userManager.getUser();
  if (!user || (user.expires_in ?? 0) < minValidadeSeg) {
    user = await userManager.signinSilent();
  }
  if (!user) throw new Error("Sessão expirada");
  return user.access_token;
}

// Indica que um logout está em andamento. O signoutRedirect remove o usuário local antes
// de navegar ao IdP; sem esse sinal, o gate de login obrigatório (index.jsx) veria
// "não autenticado" e iniciaria um novo login em paralelo, cancelando o logout.
let saindo = false;
export function estaSaindo() {
  return saindo;
}

export async function logout() {
  saindo = true;
  try {
    await userManager.signoutRedirect();
  } catch (e) {
    saindo = false;
    throw e;
  }
}
