import React, { useState, useEffect } from "react";
import { api } from "../services/api";
import { tokenParsed } from "../services/oidc";
import { urlAppPainel, baixarInstaladorMonitor } from "../services/instaladorMonitor";

function formatarData(iso) {
  return iso ? new Date(iso).toLocaleDateString() : "—";
}

function getStorageKey() {
  return `app_agencia_${tokenParsed().preferred_username}`;
}

function getAgenciaDoToken() {
  const ag = tokenParsed().agencia;
  if (Array.isArray(ag)) return ag[0] || "";
  return ag || "";
}

export default function Configuracao() {
  const [paineis, setPaineis] = useState([]);
  const [estacoes, setEstacoes] = useState([]);
  const [servicos, setServicos] = useState([]);
  const [paineisServicos, setPaineisServicos] = useState({});
  const [agenciaId, setAgenciaId] = useState(localStorage.getItem(getStorageKey()) || getAgenciaDoToken());
  const [msg, setMsg] = useState("");

  // Credenciais dos painéis: { [painelId]: { status, expiraEm, criadaEm, criadaPor } }
  const [credenciais, setCredenciais] = useState({});
  // Token recém-gerado (só existe aqui, é mostrado uma vez e não é guardado em lugar nenhum)
  const [emitida, setEmitida] = useState(null);
  // Painel form
  const [painelNumero, setPainelNumero] = useState("");
  const [painelLocal, setPainelLocal] = useState("");

  // Estacao form
  const [estacaoTipo, setEstacaoTipo] = useState("MESA");
  const [estacaoNumero, setEstacaoNumero] = useState("");
  const [estacaoLocal, setEstacaoLocal] = useState("");

  // Painel-Servico form
  const [psServicoId, setPsServicoId] = useState("");
  const [psPainelId, setPsPainelId] = useState("");

  useEffect(() => {
    if (agenciaId) carregarDados();
  }, [agenciaId]);

  async function carregarDados() {
    localStorage.setItem(getStorageKey(), agenciaId);
    try {
      const [p, e, s] = await Promise.all([
        api.get(`/api/admin/painel/${agenciaId}`),
        api.get(`/api/admin/estacao/${agenciaId}`),
        api.get("/api/admin/servicos"),
      ]);
      setPaineis(p || []);
      setEstacoes(e || []);
      setServicos(s || []);

      // Carrega associações painel ↔ serviço
      const psMap = {};
      const credMap = {};
      for (const painel of (p || [])) {
        const ps = await api.get(`/api/admin/paineis-servicos/${painel.id}`);
        psMap[painel.id] = ps || [];
        credMap[painel.id] = await api.get(`/api/admin/painel/${painel.id}/credencial`);
      }
      setPaineisServicos(psMap);
      setCredenciais(credMap);
    } catch (e) {
      setMsg("Erro ao carregar: " + e.message);
    }
  }

  async function criarPainel(e) {
    e.preventDefault();
    try {
      await api.post("/api/admin/painel", { agenciaId, numeroPainel: Number(painelNumero), localizacao: painelLocal });
      setPainelNumero(""); setPainelLocal("");
      carregarDados();
      setMsg("Painel criado");
    } catch (err) { setMsg(err.message); }
  }

  async function criarEstacao(e) {
    e.preventDefault();
    try {
      await api.post("/api/admin/estacao", { agenciaId, tipoEstacao: estacaoTipo, numeroEstacao: Number(estacaoNumero), localizacao: estacaoLocal });
      setEstacaoTipo("MESA"); setEstacaoNumero(""); setEstacaoLocal("");
      carregarDados();
      setMsg("Estação criada");
    } catch (err) { setMsg(err.message); }
  }

  async function excluirPainel(p) {
    const qtdServicos = (paineisServicos[p.id] || []).length;
    const credencialAtiva = credenciais[p.id]?.status === "ATIVA";
    const efeitos = [];
    if (qtdServicos > 0) efeitos.push(`- ${qtdServicos} serviço(s) associado(s) a ele serão desassociados.`);
    if (credencialAtiva) efeitos.push("- A credencial ativa será invalidada: o monitor que a usa para de receber chamadas. Para voltar, será preciso criar o painel de novo e gerar outra credencial.");
    const aviso = `Excluir o painel ${p.numeroPainel}${p.localizacao ? ` (${p.localizacao})` : ""}?`
      + (efeitos.length ? `\n\n${efeitos.join("\n")}` : "")
      + "\n\nEsta ação não pode ser desfeita.";
    if (!window.confirm(aviso)) return;
    try {
      await api.delete(`/api/admin/painel/${p.id}`);
      if (emitida?.numeroPainel === p.numeroPainel) setEmitida(null);
      carregarDados();
      setMsg("Painel excluído");
    } catch (err) { setMsg(err.message); }
  }

  async function gerarCredencial(p) {
    const atual = credenciais[p.id];
    if (atual?.status === "ATIVA" &&
        !window.confirm(`O painel ${p.numeroPainel} já tem uma credencial ativa. Gerar outra invalida a atual e o monitor que a usa para de funcionar até ser pareada de novo. Continuar?`)) {
      return;
    }
    try {
      const r = await api.post(`/api/admin/painel/${p.id}/credencial`);
      setEmitida({ numeroPainel: p.numeroPainel, token: r.token, expiraEm: r.expiraEm });
      carregarDados();
      setMsg("Credencial gerada");
    } catch (err) { setMsg(err.message); }
  }

  async function revogarCredencial(p) {
    if (!window.confirm(`Revogar a credencial do painel ${p.numeroPainel}? O monitor que a usa para de receber chamadas.`)) return;
    try {
      await api.delete(`/api/admin/painel/${p.id}/credencial`);
      setEmitida(null);
      carregarDados();
      setMsg("Credencial revogada");
    } catch (err) { setMsg(err.message); }
  }

  async function baixarInstalador() {
    try {
      await baixarInstaladorMonitor();
      setMsg("Instalador baixado: execute instalar-painel-monitor.cmd no computador do monitor");
    } catch (err) { setMsg(err.message); }
  }

  // Abre o app-painel com o token no fragmento (#token=...), que não vai ao servidor nem a logs.
  // Precisa ser chamado direto de um clique (senão o navegador bloqueia o popup).
  function abrirPainelNesteComputador() {
    const url = `${urlAppPainel().replace(/\/+$/, "")}/#token=${encodeURIComponent(emitida.token)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function excluirEstacao(id) {
    try {
      await api.delete(`/api/admin/estacao/${id}`);
      carregarDados();
      setMsg("Estação excluída");
    } catch (err) { setMsg(err.message); }
  }

  async function associarServicoAoPainel(e) {
    e.preventDefault();
    if (!psPainelId || !psServicoId) return;
    try {
      await api.post("/api/admin/paineis-servicos", { painelId: Number(psPainelId), servicoId: psServicoId });
      setPsServicoId(""); setPsPainelId("");
      carregarDados();
      setMsg("Serviço associado ao painel");
    } catch (err) { setMsg(err.message); }
  }

  async function desassociarServicoDoPainel(painelId, servicoId) {
    try {
      await api.delete(`/api/admin/paineis-servicos/${painelId}/${servicoId}`);
      carregarDados();
      setMsg("Serviço desassociado do painel");
    } catch (err) { setMsg(err.message); }
  }

  function nomeExibicao(e) {
    const tipo = e.tipoEstacao === "GUICHE" ? "Guichê" : e.tipoEstacao === "SALA" ? "Sala" : "Mesa";
    return tipo + " " + e.numeroEstacao;
  }

  return (
    <div>
      <h2>Configuração da Agência</h2>
      <label>Agência ID: </label>
      <input value={agenciaId} readOnly placeholder="ex: agencia-01" style={{ background: "#f0f0f0" }} />
      <button onClick={carregarDados}>Carregar</button>

      {msg && <p style={{ color: "blue" }}>{msg}</p>}

      <hr />
      <h3>Painéis</h3>
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
        <thead>
          <tr style={{ textAlign: "left", borderBottom: "2px solid #ccc" }}>
            <th style={{ padding: "6px 10px" }}>Painel</th>
            <th style={{ padding: "6px 10px" }}>Credencial</th>
            <th style={{ padding: "6px 10px" }}>Ações</th>
          </tr>
        </thead>
        <tbody>
          {paineis.map((p) => {
            const c = credenciais[p.id];
            const ativa = c?.status === "ATIVA";
            return (
              <tr key={p.id} style={{ borderBottom: "1px solid #eee" }}>
                <td style={{ padding: "6px 10px" }}>Painel {p.numeroPainel} - {p.localizacao}</td>
                <td style={{ padding: "6px 10px" }}>
                  {ativa
                    ? <span style={{ color: "green" }}>Ativa, vence em {formatarData(c.expiraEm)} (por {c.criadaPor || "?"})</span>
                    : c?.status === "REVOGADA"
                      ? <span style={{ color: "#d32f2f" }}>Revogada</span>
                      : <span style={{ color: "#999" }}>Sem credencial</span>}
                </td>
                <td style={{ padding: "6px 10px" }}>
                  <button type="button" onClick={() => gerarCredencial(p)}>{ativa ? "Gerar nova" : "Gerar credencial"}</button>
                  {ativa && <button type="button" onClick={() => revogarCredencial(p)} style={{ marginLeft: 8 }}>Revogar</button>}
                  <a href="#" onClick={(e) => { e.preventDefault(); excluirPainel(p); }} style={{ color: "red", marginLeft: 12 }}>excluir</a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ marginTop: 12 }}>
        <button type="button" onClick={baixarInstalador}>Baixar instalador do monitor (Windows + Firefox)</button>
        <span style={{ marginLeft: 8, color: "#666", fontSize: 13 }}>
          Rode no computador do monitor: cria o perfil do Firefox, os atalhos "Painel" e "Parear painel" e a
          inicialização automática. O monitor abrirá {urlAppPainel()}.
        </span>
      </div>
      {emitida && (
        <div style={{ border: "2px solid #1976d2", borderRadius: 6, padding: 12, marginTop: 12 }}>
          <strong>Credencial do painel {emitida.numeroPainel}</strong> (vence em {formatarData(emitida.expiraEm)}).
          <p style={{ margin: "6px 0" }}>
            O token só é mostrado agora. Para parear o monitor, abra este app no computador dele e clique em
            "Abrir painel neste computador", ou copie o token e cole na tela de pareamento do painel.
          </p>
          <textarea readOnly value={emitida.token} rows={4} style={{ width: "100%", fontFamily: "monospace" }}
            onFocus={(e) => e.target.select()} />
          <div style={{ marginTop: 8 }}>
            <button type="button" onClick={abrirPainelNesteComputador}>Abrir painel neste computador</button>
            <button type="button" onClick={() => navigator.clipboard?.writeText(emitida.token)} style={{ marginLeft: 8 }}>Copiar token</button>
            <button type="button" onClick={() => setEmitida(null)} style={{ marginLeft: 8 }}>Fechar</button>
          </div>
        </div>
      )}
      <form onSubmit={criarPainel}>
        <input placeholder="Número" value={painelNumero} onChange={(e) => setPainelNumero(e.target.value)} required />
        <input placeholder="Localização" value={painelLocal} onChange={(e) => setPainelLocal(e.target.value)} />
        <button type="submit">Criar Painel</button>
      </form>

      <hr />
      <h3>Estações</h3>
      <ul>{estacoes.map((e) => <li key={e.id}>{nomeExibicao(e)} - {e.localizacao} <a href="#" onClick={(ev) => { ev.preventDefault(); excluirEstacao(e.id); }} style={{ color: "red", marginLeft: 8 }}>excluir</a></li>)}</ul>
      <form onSubmit={criarEstacao}>
        <select value={estacaoTipo} onChange={(e) => setEstacaoTipo(e.target.value)}>
          <option value="MESA">Mesa</option>
          <option value="GUICHE">Guichê</option>
          <option value="SALA">Sala</option>
        </select>
        <input placeholder="Número" value={estacaoNumero} onChange={(e) => setEstacaoNumero(e.target.value)} required />
        <input placeholder="Localização" value={estacaoLocal} onChange={(e) => setEstacaoLocal(e.target.value)} />
        <button type="submit">Criar Estação</button>
      </form>

      <hr />
      <h3>Painéis × Serviços</h3>
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
        <thead>
          <tr style={{ textAlign: "left", borderBottom: "2px solid #ccc" }}>
            <th style={{ padding: "6px 10px" }}>Painel</th>
            <th style={{ padding: "6px 10px" }}>Serviços associados</th>
          </tr>
        </thead>
        <tbody>
          {paineis.map((p) => (
            <tr key={p.id} style={{ borderBottom: "1px solid #eee" }}>
              <td style={{ padding: "6px 10px" }}>Painel {p.numeroPainel} ({p.localizacao})</td>
              <td style={{ padding: "6px 10px" }}>
                {(paineisServicos[p.id] || []).length === 0
                  ? <span style={{ color: "#999" }}>Nenhum serviço</span>
                  : (paineisServicos[p.id] || []).map((ps) => (
                    <span key={ps.id} style={{ marginRight: 12 }}>
                      {ps.servicoId}
                      <a href="#" onClick={(e) => { e.preventDefault(); desassociarServicoDoPainel(p.id, ps.servicoId); }} style={{ color: "red", marginLeft: 4 }}>×</a>
                    </span>
                  ))
                }
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form onSubmit={associarServicoAoPainel} style={{ marginTop: 8 }}>
        <select value={psPainelId} onChange={(e) => setPsPainelId(e.target.value)} required>
          <option value="">Painel...</option>
          {paineis.map((p) => <option key={p.id} value={p.id}>Painel {p.numeroPainel}</option>)}
        </select>
        <select value={psServicoId} onChange={(e) => setPsServicoId(e.target.value)} required style={{ marginLeft: 8 }}>
          <option value="">Serviço...</option>
          {servicos.map((s) => <option key={s.id} value={s.id}>{s.nome || s.id}</option>)}
        </select>
        <button type="submit" style={{ marginLeft: 8 }}>Associar</button>
      </form>
    </div>
  );
}
