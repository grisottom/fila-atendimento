import React from "react";
import { BrowserRouter, Routes, Route, NavLink } from "react-router-dom";
import { tokenParsed, hasRole, logout } from "./services/oidc";
import Configuracao from "./components/Configuracao";
import Triagem from "./components/Triagem";
import Atendimento from "./components/Atendimento";
import Atendentes from "./components/Atendentes";

export default function App() {
  const isAdmin = hasRole("admin");

  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <nav style={{ padding: 12, borderBottom: "1px solid #ccc", display: "flex", gap: 16 }}>
        <strong>Atendimento</strong>
        {isAdmin && <NavLink to="/configuracao">Configuração</NavLink>}
        {isAdmin && <NavLink to="/atendentes">Atendentes</NavLink>}
        {(isAdmin || hasRole("atendente")) && <NavLink to="/triagem">Triagem</NavLink>}
        <NavLink to="/atendimento">Atendimento</NavLink>
        <span style={{ marginLeft: "auto" }}>
          {tokenParsed().preferred_username}
          {" | "}
          <button onClick={() => { localStorage.clear(); logout(); }}>Sair - Limpar Storage</button>
          {" | "}
          <button onClick={() => logout()}>Sair</button>
        </span>
      </nav>
      <div style={{ padding: 16 }}>
        <Routes>
          {isAdmin && <Route path="/configuracao" element={<Configuracao />} />}
          {isAdmin && <Route path="/atendentes" element={<Atendentes />} />}
          <Route path="/triagem" element={<Triagem />} />
          <Route path="/atendimento" element={<Atendimento />} />
          <Route path="*" element={<Atendimento />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
