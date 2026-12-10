import React, { useEffect, useState } from "react";
import { obter, limpar, capturarDoFragmento, erroDoFragmento } from "./services/credencial";
import Pareamento from "./components/Pareamento";
import TelaChamadas from "./components/TelaChamadas";

export default function App() {
  const [cred, setCred] = useState(() => obter());
  const [erro, setErro] = useState(() => erroDoFragmento());
  const [reparear, setReparear] = useState(false);

  // Novo token no fragmento com a página já aberta (index.jsx trata o da carga inicial).
  useEffect(() => {
    const onHash = () => {
      if (capturarDoFragmento()) {
        setCred(obter());
        setErro(erroDoFragmento());
        setReparear(false);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (!cred || reparear) {
    return (
      <Pareamento
        erroInicial={erro}
        aviso={reparear ? "A credencial atual foi recusada pelo servidor (revogada ou substituída)." : null}
        onPareado={(c) => {
          setCred(c);
          setErro(null);
          setReparear(false);
        }}
      />
    );
  }

  return (
    <TelaChamadas
      key={cred.token}
      credencial={cred}
      onReparear={() => {
        limpar();
        setReparear(true);
      }}
    />
  );
}
