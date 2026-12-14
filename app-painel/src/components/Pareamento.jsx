import React, { useState } from "react";
import { salvar } from "../services/credencial";
import InstalarPwa from "./InstalarPwa";

// Tela de pareamento: o painel só funciona com uma credencial gerada pelo admin no app-atendimento.
// O caminho normal é abrir o painel pelo botão "Abrir painel" de lá (token no fragmento da URL);
// colar o token aqui é a alternativa.
export default function Pareamento({ erroInicial, aviso, onPareado }) {
  const [token, setToken] = useState("");
  const [erro, setErro] = useState(erroInicial || "");

  function parear(e) {
    e.preventDefault();
    try {
      onPareado(salvar(token));
    } catch (err) {
      setErro(err.message);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 80 }}>
      <h2>Pareamento do Painel</h2>
      {aviso && <p style={{ maxWidth: 480, textAlign: "center" }}>{aviso}</p>}
      <p style={{ maxWidth: 480, textAlign: "center" }}>
        Este painel precisa de uma credencial. Gere em <strong>Configuração &gt; Painéis</strong> no
        app de atendimento e cole o token abaixo.
      </p>
      <form onSubmit={parear} style={{ display: "flex", flexDirection: "column", gap: 12, width: 480 }}>
        <textarea
          value={token}
          onChange={(e) => setToken(e.target.value)}
          rows={6}
          required
          spellCheck={false}
          placeholder="Token da credencial do painel"
          style={{ width: "100%", fontFamily: "monospace" }}
        />
        {erro && <div style={{ color: "#d32f2f" }}>{erro}</div>}
        <button type="submit">Parear</button>
      </form>
      <div style={{ marginTop: 16 }}><InstalarPwa /></div>
    </div>
  );
}
