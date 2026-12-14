import React, { useEffect, useState } from "react";
import { lerSSE } from "../services/sse";
import { diasParaVencer } from "../services/credencial";
import TelaCheia from "./TelaCheia";

const blinkKeyframes = `
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.2; }
}
`;

const API_URL = import.meta.env.VITE_API_PAINEL_URL || "";

function esperar(ms, signal) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true });
  });
}

export default function TelaChamadas({ credencial, onReparear }) {
  const agenciaId = credencial.agencia;
  const painelNumero = credencial.painel;
  const [chamadas, setChamadas] = useState([]);
  const [historico, setHistorico] = useState([]);
  // "conectando" | "conectado" | "offline" | "recusada"
  const [conexao, setConexao] = useState("conectando");

  useEffect(() => {
    const ctrl = new AbortController();
    const url = `${API_URL}/api/painel/sse/${agenciaId}/${painelNumero}`;

    (async () => {
      while (!ctrl.signal.aborted) {
        let recusada = false;
        try {
          setConexao("conectando");
          await lerSSE(url, credencial.token, {
            signal: ctrl.signal,
            onOpen: () => setConexao("conectado"),
            onEvent: (nome, dados) => {
              if (nome !== "painel-update") return;
              const data = JSON.parse(dados);
              setChamadas((prev) => atualizarChamadas(prev, data));
              setHistorico((prev) => atualizarHistorico(prev, data));
            },
          });
        } catch (e) {
          if (ctrl.signal.aborted) return;
          recusada = e.status === 401 || e.status === 403;
        }
        if (ctrl.signal.aborted) return;
        setConexao(recusada ? "recusada" : "offline");
        // Jitter na reconexão: evita o "thundering herd" quando muitos painéis caem juntos
        // (ex.: reinício de pods): 1-10s. Credencial recusada pode ser transitória (a api-painel
        // ainda carregando as credenciais na subida), então NUNCA apaga o token sozinha: só espera
        // mais (30-60s) e continua tentando.
        const delay = recusada
          ? 30000 + Math.floor(Math.random() * 30000)
          : 1000 + Math.floor(Math.random() * 9000);
        await esperar(delay, ctrl.signal);
      }
    })();

    return () => ctrl.abort();
  }, []);

  function atualizarChamadas(prev, nova) {
    const filtrado = prev.filter((c) => c.senha !== nova.senha);
    if (nova.status === "FINALIZADO") return filtrado;
    return [nova, ...filtrado].slice(0, 10);
  }

  function atualizarHistorico(prev, nova) {
    if (nova.status === "AGUARDANDO") return prev.filter((h) => h.senha !== nova.senha);
    const entry = { ...nova, timestamp: new Date().toISOString() };
    const filtrado = prev.filter((h) => h.senha !== nova.senha);
    return [entry, ...filtrado];
  }

  const corStatus = { CHAMANDO: "#ff9800", EM_ATENDIMENTO: "#4caf50", AUSENTE: "#f44336", FINALIZADO: "#888" };

  return (
    <div style={{ padding: 24, backgroundColor: "#1a1a2e", minHeight: "100vh", color: "#fff" }}>
      <TelaCheia />
      <style>{blinkKeyframes}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Painel {painelNumero} — {agenciaId}</h1>
      </div>
      {conexao === "offline" && (
        <p style={{ color: "#ffb74d" }}>Sem conexão com o servidor. Tentando reconectar...</p>
      )}
      {conexao === "recusada" && (
        <p style={{ color: "#ef5350" }}>
          Credencial recusada pelo servidor (revogada, substituída ou ainda sendo carregada). Tentando novamente.{" "}
          <button onClick={onReparear}>Parear novamente</button>
        </p>
      )}
      {diasParaVencer(credencial) < 30 && (
        <p style={{ color: "#ffb74d" }}>
          A credencial deste painel vence em {Math.max(diasParaVencer(credencial), 0)} dia(s). Gere uma nova no app de atendimento.
        </p>
      )}
      {chamadas.length === 0 && (
        <p style={{ textAlign: "center", marginTop: 60, fontSize: 24, opacity: 0.5 }}>Aguardando chamadas...</p>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16, marginTop: 24 }}>
        {chamadas.map((c) => (
          <div key={c.senha} style={{
            padding: 24,
            borderRadius: 12,
            backgroundColor: "#16213e",
            borderLeft: `6px solid ${corStatus[c.status] || "#666"}`,
          }}>
            <div style={{ fontSize: 36, fontWeight: "bold" }}>{c.senha}</div>
            <div style={{ fontSize: 18, marginTop: 8 }}>{c.nomePessoa}</div>
            <div style={{ marginTop: 8, opacity: 0.8 }}>{c.estacao}</div>
            <div style={{
              marginTop: 8,
              padding: "4px 12px",
              display: "inline-block",
              borderRadius: 4,
              backgroundColor: corStatus[c.status] || "#666",
              fontWeight: "bold",
              fontSize: 14,
              ...(c.status === "CHAMANDO" ? { animation: "blink 2.5s ease-in-out infinite" } : {}),
            }}>
              {c.status}
            </div>
          </div>
        ))}
      </div>

      {historico.length > 0 && (
        <div style={{ marginTop: 48 }}>
          <h2 style={{ borderBottom: "1px solid #444", paddingBottom: 8 }}>Histórico de Chamados</h2>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12 }}>
            <thead>
              <tr style={{ textAlign: "left", opacity: 0.7 }}>
                <th style={{ padding: "8px 12px" }}>Horário</th>
                <th style={{ padding: "8px 12px" }}>Senha</th>
                <th style={{ padding: "8px 12px" }}>Nome</th>
                <th style={{ padding: "8px 12px" }}>Estação</th>
                <th style={{ padding: "8px 12px" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {historico.map((h) => (
                <tr key={h.senha + h.status} style={{ borderTop: "1px solid #333" }}>
                  <td style={{ padding: "8px 12px" }}>{new Date(h.timestamp).toLocaleTimeString()}</td>
                  <td style={{ padding: "8px 12px", fontWeight: "bold" }}>{h.senha}</td>
                  <td style={{ padding: "8px 12px" }}>{h.nomePessoa}</td>
                  <td style={{ padding: "8px 12px" }}>{h.estacao}</td>
                  <td style={{ padding: "8px 12px" }}>
                    <span style={{
                      padding: "2px 8px",
                      borderRadius: 4,
                      backgroundColor: corStatus[h.status] || "#666",
                      fontWeight: "bold",
                      fontSize: 12,
                      ...(h.status === "CHAMANDO" ? { animation: "blink 2.5s ease-in-out infinite" } : {}),
                    }}>
                      {h.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
