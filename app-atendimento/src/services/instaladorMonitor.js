// Instalador do monitor do painel (Windows + Firefox) em UM arquivo .cmd, já com as URLs deste ambiente.
//
// O .cmd carrega os dois arquivos de public/instalador/ (instalar-painel.ps1 e user.js) em base64 e, ao
// executar, extrai-os numa pasta temporária e roda o instalar-painel.ps1 com -UrlPainel e -UrlAtendimento.
// A credencial do painel NÃO vai no arquivo: o pareamento continua pelo "Abrir painel neste computador".

// URL pública do app-painel (runtime: window.__APP_CONFIG__ via APP_PAINEL_URL; build: VITE_APP_PAINEL_URL).
// O padrão serve ao docker-compose local (painel em :3000).
export function urlAppPainel() {
  const cfg = { ...import.meta.env, ...(window.__APP_CONFIG__ || {}) };
  return cfg.VITE_APP_PAINEL_URL || "http://localhost:3000";
}

// Cabeçalho do .cmd (só ASCII e sem BOM: o cmd lê o arquivo na página de código do Windows). A linha do
// PowerShell lê o próprio arquivo e executa o que vem depois do marcador "#BOOT"; o cmd para no "exit /b"
// e nunca interpreta o resto. O marcador não aparece contíguo no cabeçalho ('#'+'BOOT').
const CABECALHO = [
  "@echo off",
  "setlocal",
  'set "ARQ=%~f0"',
  `powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=[IO.File]::ReadAllText($env:ARQ,[Text.Encoding]::UTF8); Invoke-Expression $t.Substring($t.IndexOf('#'+'BOOT')+5)"`,
  "echo.",
  "pause",
  "exit /b",
  "#BOOT",
];

// Extrai os arquivos embutidos, roda o instalador e apaga a pasta temporária. $t é o texto do próprio .cmd.
const BOOTSTRAP = String.raw`$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:TEMP 'instalar-painel-monitor'
try {
  $linhas = $t -split "\r?\n"
  function Get-Dado([string]$prefixo) {
    ($linhas | Where-Object { $_.StartsWith($prefixo) } | ForEach-Object { $_.Substring($prefixo.Length) }) -join ''
  }
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  [IO.File]::WriteAllBytes((Join-Path $dir 'instalar-painel.ps1'), [Convert]::FromBase64String((Get-Dado '#PS1:')))
  [IO.File]::WriteAllBytes((Join-Path $dir 'user.js'), [Convert]::FromBase64String((Get-Dado '#USERJS:')))
  & (Join-Path $dir 'instalar-painel.ps1') -UrlPainel (Get-Dado '#URL_PAINEL:') -UrlAtendimento (Get-Dado '#URL_ATENDIMENTO:')
}
catch {
  Write-Host ('ERRO: ' + $_.Exception.Message) -ForegroundColor Red
}
finally {
  Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
}`;

function paraBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binario = "";
  const passo = 0x8000;
  for (let i = 0; i < bytes.length; i += passo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + passo));
  }
  return btoa(binario);
}

function emLinhas(prefixo, base64) {
  return base64.match(/.{1,100}/g).map((l) => prefixo + l);
}

/**
 * Monta o texto do .cmd (linhas separadas por CRLF).
 * ps1 e userJs são ArrayBuffer com os bytes originais (o .ps1 precisa manter o BOM UTF-8).
 */
export function montarInstalador({ ps1, userJs, urlPainel, urlAtendimento }) {
  const linhas = [
    ...CABECALHO,
    ...BOOTSTRAP.split("\n"),
    `#URL_PAINEL:${urlPainel}`,
    `#URL_ATENDIMENTO:${urlAtendimento}`,
    ...emLinhas("#PS1:", paraBase64(ps1)),
    ...emLinhas("#USERJS:", paraBase64(userJs)),
  ];
  return linhas.join("\r\n") + "\r\n";
}

async function buscar(caminho) {
  const res = await fetch(`${import.meta.env.BASE_URL}instalador/${caminho}`, { cache: "no-store" });
  // O nginx devolve o index.html (200) para arquivo inexistente: confere o tipo.
  if (!res.ok || (res.headers.get("content-type") || "").includes("text/html")) {
    throw new Error(`Arquivo do instalador não encontrado: ${caminho}`);
  }
  return res.arrayBuffer();
}

/** Baixa o instalador (.cmd) com a URL do painel deste ambiente e a da Configuração desta tela. */
export async function baixarInstaladorMonitor() {
  const [ps1, userJs] = await Promise.all([buscar("instalar-painel.ps1"), buscar("user.js")]);
  const texto = montarInstalador({
    ps1,
    userJs,
    urlPainel: urlAppPainel().replace(/\/+$/, "") + "/",
    urlAtendimento: window.location.origin + window.location.pathname,
  });
  const blob = new Blob([texto], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "instalar-painel-monitor.cmd";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
