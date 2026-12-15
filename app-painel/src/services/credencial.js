// Credencial de dispositivo do painel: JWT emitido pela api-atendimento (claims agencia, painel, exp).
// Fica no localStorage para sobreviver a fechar o navegador e a queda de energia. Chave própria.
// Escopo mínimo (só lê o SSE deste painel): vazar o token não dá acesso de admin.
const STORAGE_KEY = "painel_credencial";

// Erro do último token recebido pelo fragmento da URL (mostrado na tela de pareamento).
let erroFragmento = null;
export function erroDoFragmento() {
  return erroFragmento;
}

function decodificarPayload(token) {
  const partes = String(token).trim().split(".");
  if (partes.length !== 3) throw new Error("Token inválido: formato diferente de um JWT.");
  try {
    const b64 = partes[1].replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(partes[1].length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("Token inválido: não foi possível ler o conteúdo.");
  }
}

// Só confere o formato e a validade; a assinatura quem confere é a api-painel.
function interpretar(token) {
  const t = String(token).trim();
  const p = decodificarPayload(t);
  if (!p.agencia || typeof p.painel !== "number" || typeof p.exp !== "number") {
    throw new Error("Token inválido: não é uma credencial de painel.");
  }
  if (p.exp * 1000 <= Date.now()) throw new Error("Credencial vencida: gere uma nova.");
  return { token: t, agencia: p.agencia, painel: p.painel, exp: p.exp };
}

/** Valida e grava a credencial. Lança Error com mensagem para o usuário se for inválida. */
export function salvar(token) {
  const cred = interpretar(token);
  localStorage.setItem(STORAGE_KEY, cred.token);
  return cred;
}

/** Credencial gravada e ainda dentro da validade, ou null. */
export function obter() {
  const token = localStorage.getItem(STORAGE_KEY);
  if (!token) return null;
  try {
    return interpretar(token);
  } catch {
    return null;
  }
}

export function limpar() {
  localStorage.removeItem(STORAGE_KEY);
}

/** Dias que faltam para a credencial vencer. */
export function diasParaVencer(cred) {
  return Math.floor((cred.exp * 1000 - Date.now()) / 86400000);
}

/**
 * Pareamento pelo fragmento da URL (#token=...). O fragmento não é enviado ao servidor (não vai
 * para logs de acesso). Grava a credencial e remove o fragmento da barra de endereço e do histórico.
 * Retorna true se havia token no fragmento.
 */
export function capturarDoFragmento() {
  const token = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token");
  if (token === null) return false;
  try {
    salvar(token);
    erroFragmento = null;
  } catch (e) {
    erroFragmento = e.message;
  }
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return true;
}
