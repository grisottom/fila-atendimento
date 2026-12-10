<#
.SYNOPSIS
  Prepara o computador do monitor (Windows + Firefox) para exibir o app-painel.

.DESCRIPTION
  - cria um perfil do Firefox DEDICADO ao painel (a credencial do painel fica no localStorage do perfil);
  - grava o user.js do perfil (não limpar dados ao fechar, sem avisos de sessão, sem atualização automática);
  - cria o atalho "Painel" (Firefox em modo quiosque, abrindo o app-painel) na pasta de atalhos;
  - com -UrlAtendimento, cria o atalho "Parear painel" (mesmo perfil, janela normal) para o admin gerar e
    instalar a credencial;
  - copia o atalho "Painel" para a pasta Inicializar, para voltar sozinho após queda de energia.
  Não precisa de administrador (exceto, talvez, -DesativarSuspensao). Pode ser executado de novo
  (atualiza atalhos e user.js).

  Pareamento (uma vez por monitor): feche o Firefox, abra "Parear painel", entre como admin, vá em
  Configuração > Painéis, gere a credencial e clique "Abrir painel neste computador". O painel abre no mesmo
  perfil e guarda a credencial. Depois, feche o Firefox e use o atalho "Painel". O perfil só aceita UMA
  instância por vez.

  ATENÇÃO: a credencial é guardada por origem (esquema + host + porta). -UrlPainel deve ter a mesma origem
  do APP_PAINEL_URL do app-atendimento, senão o quiosque abre sem credencial.

.PARAMETER UrlPainel
  URL pública do app-painel (ex.: https://sat.apps.localtest.me:9443/app-painel/).
.PARAMETER UrlAtendimento
  URL da tela de Configuração do app-atendimento (ex.: https://sat.apps.localtest.me:9443/app-atendimento/configuracao).
  Se omitida, o atalho "Parear painel" não é criado.
.PARAMETER PerfilDir
  Pasta do perfil dedicado. Padrão: C:\Painel\perfil.
.PARAMETER FirefoxExe
  Caminho do firefox.exe. Padrão: detecta em Arquivos de Programas.
.PARAMETER PastaAtalhos
  Onde criar os atalhos. Padrão: Área de Trabalho do usuário.
.PARAMETER SemInicializacao
  Não coloca (e remove, se existir) o atalho "Painel" na pasta Inicializar.
.PARAMETER DesativarSuspensao
  Desliga o desligamento do monitor e a suspensão por inatividade (powercfg, tomada). Não testado: se o
  powercfg recusar, rode o script como administrador ou ajuste em Configurações > Energia.
.PARAMETER Remover
  Remove os atalhos criados (Área de Trabalho/PastaAtalhos e Inicializar). Não apaga o perfil.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\instalar-painel.ps1 `
    -UrlPainel "https://sat.apps.localtest.me:9443/app-painel/" `
    -UrlAtendimento "https://sat.apps.localtest.me:9443/app-atendimento/configuracao" -DesativarSuspensao
#>
[CmdletBinding()]
param(
    [string]$UrlPainel,
    [string]$UrlAtendimento,
    [string]$PerfilDir = 'C:\Painel\perfil',
    [string]$FirefoxExe,
    [string]$PastaAtalhos = [Environment]::GetFolderPath('Desktop'),
    [switch]$SemInicializacao,
    [switch]$DesativarSuspensao,
    [switch]$Remover
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$NomePainel = 'Painel'
$NomePareamento = 'Parear painel'
$PastaInicializar = [Environment]::GetFolderPath('Startup')

function Test-Url([string]$Url) {
    return $Url -match '^https?://[^\s]+$'
}

function New-Atalho([string]$Caminho, [string]$Argumentos, [string]$Descricao) {
    $shell = New-Object -ComObject WScript.Shell
    $atalho = $shell.CreateShortcut($Caminho)
    $atalho.TargetPath = $FirefoxExe
    $atalho.Arguments = $Argumentos
    $atalho.WorkingDirectory = Split-Path -Parent $FirefoxExe
    $atalho.IconLocation = "$FirefoxExe,0"
    $atalho.Description = $Descricao
    $atalho.Save()
}

if ($Remover) {
    foreach ($arq in @(
            (Join-Path $PastaAtalhos "$NomePainel.lnk"),
            (Join-Path $PastaAtalhos "$NomePareamento.lnk"),
            (Join-Path $PastaInicializar "$NomePainel.lnk"))) {
        if (Test-Path -LiteralPath $arq) {
            Remove-Item -LiteralPath $arq -Force
            Write-Host "Removido: $arq"
        }
    }
    Write-Host "Perfil mantido em $PerfilDir (apague a pasta para descartar a credencial do painel)."
    return
}

if (-not $UrlPainel -or -not (Test-Url $UrlPainel)) {
    throw "Informe -UrlPainel com a URL completa do app-painel (http:// ou https://)."
}
if ($UrlAtendimento -and -not (Test-Url $UrlAtendimento)) {
    throw "-UrlAtendimento deve ser uma URL completa (http:// ou https://)."
}

if (-not $FirefoxExe) {
    $candidatos = @(
        (Join-Path $env:ProgramFiles 'Mozilla Firefox\firefox.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Mozilla Firefox\firefox.exe'),
        (Join-Path $env:LOCALAPPDATA 'Mozilla Firefox\firefox.exe'))
    $FirefoxExe = $candidatos | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
}
if (-not $FirefoxExe -or -not (Test-Path -LiteralPath $FirefoxExe)) {
    throw "firefox.exe não encontrado. Instale o Firefox ou informe -FirefoxExe."
}

$userJs = Join-Path $PSScriptRoot 'user.js'
if (-not (Test-Path -LiteralPath $userJs)) {
    throw "user.js não encontrado ao lado do script ($userJs)."
}

# 1) Perfil dedicado + user.js
New-Item -ItemType Directory -Path $PerfilDir -Force | Out-Null
Copy-Item -LiteralPath $userJs -Destination (Join-Path $PerfilDir 'user.js') -Force
Write-Host "Perfil:  $PerfilDir (user.js gravado)"

# 2) Atalhos. -no-remote: não reaproveita outra instância do Firefox da máquina (outro perfil).
#    Sem -private-window: no modo privativo o localStorage (a credencial) seria descartado.
$base = "-no-remote -profile `"$PerfilDir`""
New-Item -ItemType Directory -Path $PastaAtalhos -Force | Out-Null

$lnkPainel = Join-Path $PastaAtalhos "$NomePainel.lnk"
New-Atalho $lnkPainel "$base -kiosk `"$UrlPainel`"" "Painel de chamadas (Firefox em modo quiosque)"
Write-Host "Atalho:  $lnkPainel"

if ($UrlAtendimento) {
    $lnkPareamento = Join-Path $PastaAtalhos "$NomePareamento.lnk"
    New-Atalho $lnkPareamento "$base `"$UrlAtendimento`"" "Gerar e instalar a credencial deste painel (admin)"
    Write-Host "Atalho:  $lnkPareamento"
}

# 3) Inicialização com o Windows
$lnkInicializar = Join-Path $PastaInicializar "$NomePainel.lnk"
if ($SemInicializacao) {
    if (Test-Path -LiteralPath $lnkInicializar) { Remove-Item -LiteralPath $lnkInicializar -Force }
    Write-Host "Inicialização: desativada"
}
else {
    Copy-Item -LiteralPath $lnkPainel -Destination $lnkInicializar -Force
    Write-Host "Inicialização: $lnkInicializar"
}

# 4) Energia: sem desligar o monitor nem suspender (tomada)
if ($DesativarSuspensao) {
    powercfg /change monitor-timeout-ac 0
    powercfg /change standby-timeout-ac 0
    powercfg /change hibernate-timeout-ac 0
    Write-Host "Energia: monitor e suspensão desativados (tomada)"
}

Write-Host ""
Write-Host "Pronto. Próximo passo: pareamento (feche o Firefox, abra '$NomePareamento' e gere a credencial)."
Write-Host "Para voltar após queda de energia, configure também o login automático do Windows (README-app-painel.md)."
