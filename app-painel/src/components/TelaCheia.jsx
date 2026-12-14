import { useEffect } from "react";
// Entra em tela cheia no primeiro toque, clique ou tecla. O navegador exige um gesto do usuário para
// isso, então não dá para entrar sozinho ao abrir. Não renderiza nada. Se o app já abriu em tela cheia
// (PWA com display fullscreen ou chrome --kiosk), não faz nada. O Esc sai; um novo gesto volta.
export default function TelaCheia() {
  useEffect(() => {
    function entrar() {
      if (document.fullscreenElement || !document.documentElement.requestFullscreen) return;
      document.documentElement.requestFullscreen().catch(() => {});
    }
    const eventos = ["pointerdown", "keydown"];
    eventos.forEach((e) => window.addEventListener(e, entrar));
    return () => eventos.forEach((e) => window.removeEventListener(e, entrar));
  }, []);
  return null;
}
