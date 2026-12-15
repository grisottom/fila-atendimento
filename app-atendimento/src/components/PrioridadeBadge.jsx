import React from "react";

// Categoria de prioridade (calculada na triagem) -> rótulo e cores. A ordem real de chamada é decidida
// pela fila JMS (nível da categoria, depois FIFO), não pela ordem de uma tabela.
const CATEGORIAS = {
  EMERGENCIA: { rotulo: "Emergência", cor: "#fff", fundo: "#d32f2f" },
  ESPECIAL: { rotulo: "Especial (80+)", cor: "#fff", fundo: "#7b1fa2" },
  POR_LEI: { rotulo: "Por lei", cor: "#0d47a1", fundo: "#bbdefb" },
};

export default function PrioridadeBadge({ categoria }) {
  const c = CATEGORIAS[categoria];
  if (!c) return <span style={{ color: "#999" }}>—</span>;
  return (
    <span style={{
      padding: "2px 8px",
      borderRadius: 4,
      fontWeight: "bold",
      fontSize: 12,
      color: c.cor,
      backgroundColor: c.fundo,
    }}>
      {c.rotulo}
    </span>
  );
}
