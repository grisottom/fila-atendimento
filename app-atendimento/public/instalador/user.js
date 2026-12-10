// Preferências do perfil do Firefox dedicado ao monitor do painel.
// O Firefox reaplica este arquivo a cada inicialização (copiado para o perfil por instalar-painel.ps1).

// ── A credencial do painel fica no localStorage do perfil: não pode ser limpa ao fechar ──
user_pref("privacy.sanitize.sanitizeOnShutdown", false);
user_pref("privacy.clearOnShutdown.cookies", false);
user_pref("privacy.clearOnShutdown.offlineApps", false);          // "dados de sites" (localStorage)
user_pref("privacy.clearOnShutdown_v2.cookiesAndStorage", false); // nome novo da mesma opção
user_pref("browser.privatebrowsing.autostart", false);

// ── Queda de energia: abrir direto no painel, sem restaurar sessão nem avisar de falha ──
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("toolkit.startup.max_resumed_crashes", -1);             // nunca oferece o modo de segurança
user_pref("browser.tabs.warnOnClose", false);
user_pref("browser.warnOnQuit", false);

// ── Sem telas e avisos que atrapalham um monitor sem teclado ──
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");  // sem "o que há de novo"
user_pref("startup.homepage_welcome_url", "");
user_pref("startup.homepage_welcome_url.additional", "");
user_pref("signon.rememberSignons", false);

// ── Sem atualização automática no meio do dia (atualize em janela de manutenção) ──
user_pref("app.update.auto", false);

// ── HTTPS com CA privada/corporativa: confia nas CAs instaladas no Windows ──
user_pref("security.enterprise_roots.enabled", true);
