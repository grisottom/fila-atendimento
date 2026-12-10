// Leitor de Server-Sent Events sobre fetch. O EventSource nativo não envia headers, o que obrigava
// a colocar o token na URL (aparece em logs de acesso). Aqui o token vai em Authorization.

/**
 * Abre o stream e chama onEvent(nome, dados) a cada evento. Resolve quando o servidor encerra
 * o stream; rejeita com Error (com .status quando for resposta HTTP de erro) em falha. Aborte com
 * o signal.
 */
export async function lerSSE(url, token, { signal, onOpen, onEvent }) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
    cache: "no-store",
    signal,
  });
  if (!res.ok) {
    throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  }
  if (onOpen) onOpen();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let evento = "";
  let dados = [];

  const processarLinha = (linha) => {
    if (linha === "") {
      if (dados.length > 0) onEvent(evento || "message", dados.join("\n"));
      evento = "";
      dados = [];
    } else if (linha.startsWith(":")) {
      // comentário (ping do servidor): ignorado
    } else {
      const i = linha.indexOf(":");
      const campo = i === -1 ? linha : linha.slice(0, i);
      let valor = i === -1 ? "" : linha.slice(i + 1);
      if (valor.startsWith(" ")) valor = valor.slice(1);
      if (campo === "event") evento = valor;
      else if (campo === "data") dados.push(valor);
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const linhas = buffer.split(/\r\n|\n|\r/);
    buffer = linhas.pop(); // última linha pode estar incompleta
    linhas.forEach(processarLinha);
  }
}
