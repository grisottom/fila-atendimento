import React, { useState, useEffect, useRef } from "react";
import useSWR from "swr";
import { api } from "../services/api";
import { tokenParsed } from "../services/oidc";
import PrioridadeBadge from "./PrioridadeBadge";

function getStorageKey() {
  return `app_agencia_${tokenParsed().preferred_username}`;
}

const HISTORICO_KEY = "triagem_historico";

function carregarHistorico() {
  try {
    const raw = localStorage.getItem(HISTORICO_KEY);
    if (!raw) return [];
    const { data, items } = JSON.parse(raw);
    if (data !== new Date().toISOString().slice(0, 10)) {
      localStorage.removeItem(HISTORICO_KEY);
      return [];
    }
    return items;
  } catch { return []; }
}

function salvarHistorico(items) {
  localStorage.setItem(HISTORICO_KEY, JSON.stringify({
    data: new Date().toISOString().slice(0, 10),
    items,
  }));
}

function getAgenciaDoToken() {
  const ag = tokenParsed().agencia;
  if (Array.isArray(ag)) return ag[0] || "";
  return ag || "";
}

export default function Triagem() {
  const [cpf, setCpf] = useState("");
  const [nomePessoa, setNomePessoa] = useState("");
  const [agenciaId, setAgenciaId] = useState(localStorage.getItem(getStorageKey()) || getAgenciaDoToken());
  const [servicoId, setServicoId] = useState("");
  const [prioridadePorLei, setPrioridadePorLei] = useState(false);
  const [emergenciaMedica, setEmergenciaMedica] = useState(false);
  const [idade, setIdade] = useState("");
  const [avisoIdade, setAvisoIdade] = useState("");
  const [atendimentoId, setAtendimentoId] = useState(null);
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState("");
  const [msgSucesso, setMsgSucesso] = useState("");
  const [republicandoId, setRepublicandoId] = useState(null);
  const [agendamentos, setAgendamentos] = useState([]);
  const [agendPagina, setAgendPagina] = useState(0);
  const [agendTotalPaginas, setAgendTotalPaginas] = useState(0);
  const [agendTotal, setAgendTotal] = useState(0);
  const { data: esperandoAtendimento = [], mutate: mutarEsperando } = useSWR(
    agenciaId ? `/api/triagem/atendimentos/${agenciaId}` : null,
    (url) => api.get(url),
    { refreshInterval: 5000 }
  );
  const [historico, setHistorico] = useState(carregarHistorico);
  const [histPagina, setHistPagina] = useState(0);

  const agenciaRef = useRef(null);
  const cpfRef = useRef(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    cpfRef.current?.focus();
    if (agenciaId) carregarAgendamentos();
  }, []);

  useEffect(() => {
    if (agenciaId) { carregarAgendamentos(); }
  }, [agenciaId]);

  async function carregarAgendamentos(page = agendPagina) {
    try {
      const res = await api.get(`/api/triagem/agendamentos/${agenciaId}?page=${page}&size=5`);
      setAgendamentos(res.content || []);
      setAgendTotalPaginas(res.totalPages || 0);
      setAgendTotal(res.totalElements || 0);
      setAgendPagina(page);
    } catch (e) { /* ignora */ }
  }


  // Consulta a pessoa pelo CPF (onBlur) para preencher nome + indicador de idade.
  // Opção A: a idade é apenas informativa (read-only) — NÃO marca os checkboxes de
  // prioridade; a classificação por idade é feita no backend.
  async function consultarPessoa() {
    const cpfNum = Number(cpf);
    if (!cpf || Number.isNaN(cpfNum)) { setIdade(""); setAvisoIdade(""); return; }
    try {
      const p = await api.get(`/api/triagem/pessoa/${cpfNum}`);
      if (!p) { setIdade(""); setAvisoIdade(""); return; }
      if (!nomePessoa && p.nome) setNomePessoa(p.nome);
      if (p.idade != null) {
        setIdade(String(p.idade));
        if (p.idade >= 80) setAvisoIdade("Prioridade especial (80+)");
        else if (p.idade >= 60) setAvisoIdade("Prioridade por lei (60-79)");
        else setAvisoIdade("");
      } else {
        setIdade(""); setAvisoIdade("");
      }
    } catch { setIdade(""); setAvisoIdade(""); }
  }

  const servicos = [
    { id: "servico-basico", nome: "Serviço Básico" },
    { id: "servico-normal-01", nome: "Serviço Normal 01" },
    { id: "servico-normal-02", nome: "Serviço Normal 02" },
    { id: "servico-especial-01", nome: "Serviço Especial 01" },
  ];

  // Rótulo amigável do status. AGENDADO_FUTURO é o item de agendamento retido pela
  // pré-triagem (chegou muito antes do horário): ainda não foi publicado na fila,
  // aguardando entrar na janela do horário agendado.
  function rotuloStatus(status) {
    return status === "AGENDADO_FUTURO" ? "Aguardando horário" : status;
  }

  function selecionarAtendimento(a) {
    setCpf(String(a.cpf));
    setNomePessoa(a.nomePessoa);
    setServicoId(a.servicoId);
    setAtendimentoId(a.id);
  }

  function cancelarAlteracao() {
    setCpf(""); setNomePessoa(""); setServicoId(""); setAtendimentoId(null);
    setPrioridadePorLei(false); setEmergenciaMedica(false);
    setIdade(""); setAvisoIdade("");
    cpfRef.current?.focus();
  }

  async function recepcionar(e) {
    e.preventDefault();
    setErro(""); setResultado(null);

    // Confirmação do atendimento prioritário antes de submeter (só em nova recepção,
    // quando algum marcador de prioridade está selecionado).
    if (!atendimentoId && (prioridadePorLei || emergenciaMedica)) {
      const marcados = [
        prioridadePorLei && "Prioridade por lei",
        emergenciaMedica && "Emergência médica",
      ].filter(Boolean).join(" e ");
      if (!window.confirm(`Confirmar atendimento prioritário com a pessoa?\n\n${marcados}`)) {
        return;
      }
    }

    localStorage.setItem(getStorageKey(), agenciaId);
    try {
      let res;
      if (atendimentoId) {
        res = await api.put(`/api/triagem/atualizar/${atendimentoId}`, { servicoId });
      } else {
        res = await api.post("/api/triagem/recepcionar", {
          cpf: Number(cpf), nomePessoa, agenciaId, servicoId,
          prioridadePorLei, emergenciaMedica,
        });
        const entry = { ...res, hora: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
        const novo = [entry, ...historico];
        setHistorico(novo);
        salvarHistorico(novo);
      }
      setResultado(res);
      dialogRef.current?.showModal();
      carregarAgendamentos(0);
      mutarEsperando();
    } catch (err) {
      setErro(err.message);
    }
  }

  async function republicar(a) {
    setErro(""); setMsgSucesso("");
    setRepublicandoId(a.id);
    try {
      await api.post(`/api/triagem/republicar/${a.id}`);
      setMsgSucesso(`Senha ${a.senha} republicada na fila de atendimento.`);
      mutarEsperando();
    } catch (err) {
      setErro(err.message);
    } finally {
      setRepublicandoId(null);
    }
  }

  function imprimir() {
    window.print();
  }

  function fecharDialog() {
    dialogRef.current?.close();
    setCpf(""); setNomePessoa(""); setServicoId(""); setAtendimentoId(null);
    setPrioridadePorLei(false); setEmergenciaMedica(false);
    setIdade(""); setAvisoIdade("");
    cpfRef.current?.focus();
    setHistorico(carregarHistorico());
  }

  function abrirSenha(entry) {
    setResultado(entry);
    dialogRef.current?.showModal();
  }

  return (
    <div>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #senha-card, #senha-card * { visibility: visible; }
          #senha-card { position: absolute; top: 0; left: 0; width: 100%; }
        }
        dialog::backdrop { background: rgba(0,0,0,0.4); }
        dialog { border: 1px solid #ccc; border-radius: 8px; padding: 24px; max-width: 360px; }
      `}</style>

      <h2>Triagem</h2>
      <form onSubmit={recepcionar}>
        <div>
          <label>Agência: </label>
          <input ref={agenciaRef} value={agenciaId} readOnly placeholder="agencia-01" required style={{ background: "#f0f0f0" }} />
        </div>
        <div>
          <label>CPF: </label>
          <input ref={cpfRef} value={cpf} onChange={(e) => setCpf(e.target.value)} onBlur={consultarPessoa} placeholder="11122233344" required disabled={!!atendimentoId} />
        </div>
        <div>
          <label>Nome: </label>
          <input value={nomePessoa} onChange={(e) => setNomePessoa(e.target.value)} placeholder="Nome da pessoa" style={{ minWidth: 200 }} required />
        </div>
        <div style={{ marginTop: 4 }}>
          <label>Idade: </label>
          <input value={idade} disabled style={{ width: 50, background: "#f0f0f0" }} />
          {avisoIdade && <span style={{ marginLeft: 8, color: "#1976d2", fontWeight: "bold" }}>{avisoIdade}</span>}
        </div>
        <div>
          <label>Serviço: </label>
          <select value={servicoId} onChange={(e) => setServicoId(e.target.value)} required>
            <option value="">Selecione</option>
            {servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
        </div>
        <div style={{ marginTop: 4 }}>
          <label title="Pessoa com deficiência, TEA, gestante, lactante, acompanhante de criança de colo, obeso ou mobilidade reduzida. Idosos (60+) são classificados automaticamente pela data de nascimento.">
            <input type="checkbox" checked={prioridadePorLei} onChange={(e) => setPrioridadePorLei(e.target.checked)} disabled={!!atendimentoId} />
            {" "}Prioridade por lei
          </label>
          <label style={{ marginLeft: 16 }} title="Atendimento no topo da fila, agendado ou não.">
            <input type="checkbox" checked={emergenciaMedica} onChange={(e) => setEmergenciaMedica(e.target.checked)} disabled={!!atendimentoId} />
            {" "}Emergência médica
          </label>
        </div>
        <div>
          <label>Id Atendimento: </label>
          <input value={atendimentoId || ""} disabled style={{ width: 80 }} />
          {atendimentoId && <button type="button" onClick={cancelarAlteracao} style={{ marginLeft: 8 }}>Cancelar alteração</button>}
        </div>
        <button type="submit">Recepcionar</button>
      </form>

      {erro && <p style={{ color: "red" }}>{erro}</p>}
      {msgSucesso && <p style={{ color: "green" }}>{msgSucesso}</p>}

      <dialog ref={dialogRef}>
        {resultado && (
          <div id="senha-card" style={{ textAlign: "center" }}>
            <h2 style={{ margin: "0 0 8px" }}>Senha</h2>
            <h1 style={{ fontSize: 48, margin: "0 0 12px" }}>{resultado.senha}</h1>
            <p style={{ margin: 4 }}>{resultado.nomePessoa}</p>
            <p style={{ margin: 4 }}>{servicos.find(s => s.id === resultado.servicoId)?.nome || resultado.servicoId}</p>
            {resultado.horarioAgendado && <p style={{ margin: 4 }}>Agendado: {new Date(resultado.horarioAgendado).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
            <p style={{ margin: "12px 0 0", fontSize: 12, color: "#666" }}>{new Date().toLocaleDateString("pt-BR")} — {new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
        )}
        <div style={{ marginTop: 16, textAlign: "center" }}>
          <button onClick={imprimir} style={{ marginRight: 8 }}>Imprimir</button>
          <button onClick={fecharDialog}>Fechar</button>
        </div>
      </dialog>

      {esperandoAtendimento.length > 0 && (
        <div style={{ marginTop: 32 }}>
          <h3> Aguardando atendimento — {agenciaId} ({esperandoAtendimento.length})</h3>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "2px solid #ccc" }}>
                <th style={{ padding: "6px 10px" }}>Id_Atend</th>
                <th style={{ padding: "6px 10px" }}>Senha</th>
                <th style={{ padding: "6px 10px" }}>CPF</th>
                <th style={{ padding: "6px 10px" }}>Nome</th>
                <th style={{ padding: "6px 10px" }}>Serviço</th>
                <th style={{ padding: "6px 10px" }}>Prioridade</th>
                <th style={{ padding: "6px 10px" }}>Status</th>
                <th style={{ padding: "6px 10px" }}>Chegada</th>
                <th style={{ padding: "6px 10px" }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {esperandoAtendimento.map((a) => (
                <tr key={a.id} style={{ borderBottom: "1px solid #eee" }}>
                  <td style={{ padding: "6px 10px" }}>
                    {a.status === "AGUARDANDO" || a.status === "AGENDADO_FUTURO" ? (
                      a.id
                    ) : (
                      <a href="#" onClick={(e) => { e.preventDefault(); selecionarAtendimento(a); }} style={{ color: "#1976d2", cursor: "pointer" }}>{a.id}</a>
                    )}
                  </td>
                  <td style={{ padding: "6px 10px", fontWeight: "bold" }}>{a.senha}</td>
                  <td style={{ padding: "6px 10px" }}>{a.cpf}</td>
                  <td style={{ padding: "6px 10px" }}>{a.nomePessoa}</td>
                  <td style={{ padding: "6px 10px" }}>{servicos.find(s => s.id === a.servicoId)?.nome || a.servicoId}</td>
                  <td style={{ padding: "6px 10px" }}><PrioridadeBadge categoria={a.categoriaPrioridade} /></td>
                  <td style={{ padding: "6px 10px", color: a.status === "FALHA_DLQ" ? "#d32f2f" : a.status === "AUSENTE" ? "orange" : a.status === "AGENDADO_FUTURO" ? "#1976d2" : "inherit", fontWeight: a.status === "FALHA_DLQ" ? "bold" : "normal", fontStyle: a.status === "AGENDADO_FUTURO" ? "italic" : "normal" }}>{rotuloStatus(a.status)}</td>
                  <td style={{ padding: "6px 10px" }}>{a.horarioChegada ? new Date(a.horarioChegada).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</td>
                  <td style={{ padding: "6px 10px" }}>
                    {(a.status === "AGUARDANDO" || a.status === "FALHA_DLQ") && (
                      <button
   
                      type="button"
                        onClick={() => republicar(a)}
                        disabled={republicandoId === a.id}
                        title="Use somento no caso da triagem não aparecer no atendimento"
                        style={{
                          padding: "4px 12px",
                          border: "1px solid #1976d2",
                          borderRadius: 4,
                          background: republicandoId === a.id ? "#90caf9" : "#1976d2",
                          color: "#fff",
                          cursor: republicandoId === a.id ? "default" : "pointer",
                        }}
                      >
                        {republicandoId === a.id ? "Republicando..." : "Republicar"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(agendamentos.length > 0 || agendTotal > 0) && (
        <div style={{ marginTop: 32 }}>
          <h3>Agendamentos do dia — {agenciaId} ({agendTotal})</h3>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "2px solid #ccc" }}>
                <th style={{ padding: "6px 10px" }}>Horário</th>
                <th style={{ padding: "6px 10px" }}>CPF</th>
                <th style={{ padding: "6px 10px" }}>Nome</th>
                <th style={{ padding: "6px 10px" }}>Serviço</th>
              </tr>
            </thead>
            <tbody>
              {agendamentos.map((a, i) => (
                <tr key={i} style={{ borderBottom: "1px solid #eee" }}>
                  <td style={{ padding: "6px 10px" }}>{new Date(a.dataHora).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</td>
                  <td style={{ padding: "6px 10px" }}>
                    <a href="#" onClick={(e) => { e.preventDefault(); setCpf(String(a.cpf)); setNomePessoa(a.nomePessoa); setServicoId(a.servicoId); }} style={{ color: "#1976d2", cursor: "pointer" }}>{a.cpf}</a>
                  </td>
                  <td style={{ padding: "6px 10px" }}>{a.nomePessoa}</td>
                  <td style={{ padding: "6px 10px" }}>{a.servicoId}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {agendTotalPaginas > 1 && (
            <div style={{ marginTop: 8 }}>
              <button onClick={() => carregarAgendamentos(agendPagina - 1)} disabled={agendPagina === 0}>Anterior</button>
              <span style={{ margin: "0 12px" }}>Página {agendPagina + 1} de {agendTotalPaginas}</span>
              <button onClick={() => carregarAgendamentos(agendPagina + 1)} disabled={agendPagina + 1 >= agendTotalPaginas}>Próxima</button>
            </div>
          )}
        </div>
      )}

      {historico.length > 0 && (
        <div style={{ marginTop: 32 }}>
          <h3>Senhas geradas hoje ({historico.length})</h3>
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "2px solid #ccc" }}>
                <th style={{ padding: "6px 10px" }}>Hora</th>
                <th style={{ padding: "6px 10px" }}>Senha</th>
                <th style={{ padding: "6px 10px" }}>Nome</th>
                <th style={{ padding: "6px 10px" }}>Serviço</th>
              </tr>
            </thead>
            <tbody>
              {historico.slice(histPagina * 5, histPagina * 5 + 5).map((h, i) => (
                <tr key={i} style={{ borderBottom: "1px solid #eee" }}>
                  <td style={{ padding: "6px 10px" }}>{h.hora}</td>
                  <td style={{ padding: "6px 10px" }}>
                    <a href="#" onClick={(e) => { e.preventDefault(); abrirSenha(h); }} style={{ color: "#1976d2", cursor: "pointer" }}>{h.senha}</a>
                  </td>
                  <td style={{ padding: "6px 10px" }}>{h.nomePessoa}</td>
                  <td style={{ padding: "6px 10px" }}>{servicos.find(s => s.id === h.servicoId)?.nome || h.servicoId}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {Math.ceil(historico.length / 5) > 1 && (
            <div style={{ marginTop: 8 }}>
              <button onClick={() => setHistPagina(p => p - 1)} disabled={histPagina === 0}>Anterior</button>
              <span style={{ margin: "0 12px" }}>Página {histPagina + 1} de {Math.ceil(historico.length / 5)}</span>
              <button onClick={() => setHistPagina(p => p + 1)} disabled={(histPagina + 1) * 5 >= historico.length}>Próxima</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
