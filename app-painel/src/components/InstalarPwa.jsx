import React, { useEffect, useState } from "react";
// Botão "Instalar painel (PWA)". O navegador só dispara beforeinstallprompt em HTTPS (ou localhost),
// com o manifest válido e o app ainda não instalado; fora disso o botão não aparece.
export default function InstalarPwa() {
  const [evento, setEvento] = useState(null);
  useEffect(() => {
    const antes = (e) => { e.preventDefault(); setEvento(e); };
    const depois = () => setEvento(null);
    window.addEventListener("beforeinstallprompt", antes);
    window.addEventListener("appinstalled", depois);
    return () => {
      window.removeEventListener("beforeinstallprompt", antes);
      window.removeEventListener("appinstalled", depois);
    };
  }, []);
  if (!evento) return null;
  async function instalar() {
    evento.prompt();
    await evento.userChoice;
    setEvento(null);
  }
  return <button type="button" onClick={instalar}>Instalar painel (PWA)</button>;
}
