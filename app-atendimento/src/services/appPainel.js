// URL pública do app-painel (runtime: window.__APP_CONFIG__ via APP_PAINEL_URL; build: VITE_APP_PAINEL_URL).
// O padrão serve ao docker-compose local (painel em :3000).
export function urlAppPainel() {
  const cfg = { ...import.meta.env, ...(window.__APP_CONFIG__ || {}) };
  return cfg.VITE_APP_PAINEL_URL || "http://localhost:3000";
}
