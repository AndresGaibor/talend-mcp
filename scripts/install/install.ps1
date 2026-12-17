# Instala o actualiza talend-mcp en Windows desde esta carpeta (volver a ejecutarlo actualiza).
#   powershell -ExecutionPolicy Bypass -File scripts\install\install.ps1
# Binario, en este orden: TALEND_MCP_BINARY (ruta), talend-mcp-windows-x64.exe junto a este script o en dist\
# (con su checksums.txt, que se verifica) o, si no hay, se compila desde esta carpeta con Bun. No descarga nada
# del proyecto.
# Variables: TALEND_MCP_BINARY, TALEND_MCP_NO_PATH=1, TALEND_MCP_NO_SETUP=1
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$here = $PSScriptRoot
if (-not $here) { throw 'Ejecuta este script desde su archivo (powershell -File scripts\install\install.ps1), no por tuberia.' }
$project = Split-Path -Parent (Split-Path -Parent $here)
$asset = 'talend-mcp-windows-x64.exe'
$dir = Join-Path $HOME '.talend-mcp\bin'
$exe = Join-Path $dir 'talend-mcp.exe'
$bridgeDir = Join-Path $HOME '.talend-mcp\bridge'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("talend-mcp-" + [guid]::NewGuid() + '.exe')

# Verifica un archivo contra el checksums.txt que haya a su lado; sin checksums.txt no hay nada que comparar.
function Test-Listed($file) {
  $sums = Join-Path (Split-Path -Parent $file) 'checksums.txt'
  if (-not (Test-Path $sums)) { return $false }
  $name = Split-Path -Leaf $file
  $line = (Get-Content $sums | Where-Object { $_ -match [regex]::Escape($name) + '\s*$' } | Select-Object -First 1)
  if (-not $line) { return $false }
  $expected = ($line.Trim() -split '\s+')[0].ToLower()
  $actual = (Get-FileHash $file -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $expected) { throw "El checksum de $name no coincide (esperado $expected, obtenido $actual). No se instala." }
  return $true
}

New-Item -ItemType Directory -Force $dir | Out-Null
$source = $null
if ($env:TALEND_MCP_BINARY) {
  if (-not (Test-Path $env:TALEND_MCP_BINARY)) { throw "No existe TALEND_MCP_BINARY: $env:TALEND_MCP_BINARY" }
  $source = $env:TALEND_MCP_BINARY
} else {
  foreach ($candidate in @((Join-Path $here $asset), (Join-Path $project "dist\$asset"))) {
    if (Test-Path $candidate) { $source = $candidate; break }
  }
}
if ($source) {
  if (Test-Listed $source) { Write-Host "Checksum de $(Split-Path -Leaf $source) verificado." } else { Write-Host 'Sin checksums.txt junto al binario: no se verifico el checksum.' }
  Copy-Item -Force $source $tmp
} else {
  if (-not (Get-Command bun -ErrorAction SilentlyContinue)) { throw "No hay $asset en dist\ ni Bun para compilarlo. Instala Bun (https://bun.sh) o genera los binarios con 'bun run release:build'." }
  if (-not (Test-Path (Join-Path $project 'src\cli\main.ts'))) { throw "No se encontro el codigo del proyecto en $project." }
  Write-Host 'Compilando talend-mcp con Bun ...'
  Push-Location $project
  try { & bun build --compile src/cli/main.ts --outfile $tmp } finally { Pop-Location }
  if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion con Bun.' }
}

try { Move-Item -Force $tmp $exe } catch { Remove-Item $tmp -Force -ErrorAction SilentlyContinue; throw "No se pudo reemplazar $exe. Cierra el cliente MCP que lo tenga abierto y repite. ($_)" }
Write-Host "Instalado: $exe ($(& $exe version))"

# El update site del Bridge se guarda junto al binario: `talend-mcp repair` y `bridge install` lo usan sin red.
$p2 = $null
foreach ($candidate in @((Join-Path $here 'talend-bridge-p2.zip'), (Join-Path $project 'dist\talend-bridge-p2.zip'))) {
  if (Test-Path $candidate) { $p2 = $candidate; break }
}
if ($p2) {
  [void](Test-Listed $p2)
  New-Item -ItemType Directory -Force $bridgeDir | Out-Null
  Copy-Item -Force $p2 (Join-Path $bridgeDir 'talend-bridge-p2.zip')
  Write-Host "Update site del Bridge guardado en $bridgeDir."
} else {
  Write-Warning 'No hay talend-bridge-p2.zip: el plugin de Studio no se instalara (el MCP funciona en modo offline). Indica uno luego con: talend-mcp bridge install --from <zip>'
}

if (-not $env:TALEND_MCP_NO_PATH) {
  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (($userPath -split ';') -notcontains $dir) {
    [Environment]::SetEnvironmentVariable('Path', ($userPath.TrimEnd(';') + ';' + $dir), 'User')
    Write-Host "Se anadio $dir al PATH de usuario (abre una terminal nueva)."
  }
}
if ($env:TALEND_MCP_NO_SETUP) {
  Write-Host "Se omitio la configuracion automatica de clientes (TALEND_MCP_NO_SETUP esta definido)."
} else {
  & $exe setup
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "El binario quedo instalado, pero no se pudo configurar un cliente automaticamente."
    Write-Host "Cuando tengas el cliente instalado, ejecuta: talend-mcp setup --client <claude-code,claude-desktop,vscode,copilot,cursor,gemini,codex>"
  }
}
Write-Host "Reparando el plugin de Talend Studio y los dialogos automaticos..."
& $exe repair
if ($LASTEXITCODE -eq 0) {
  Write-Host "Bridge y ajustes de Studio al dia."
} else {
  Write-Warning "El servidor MCP quedo instalado, pero no se pudo dejar el Bridge al dia."
  Write-Host "Si Studio esta abierto sin Bridge, cierralo y vuelve a ejecutar este instalador. Si no se detecto Studio, configura TALEND_STUDIO_HOME."
  Write-Host "Tambien puedes reintentarlo con: talend-mcp repair"
}
Write-Host "Listo. Pide al asistente: ejecuta talend_guide con mode overview."
Write-Host "Reinicia el cliente MCP que se configuro. Si no se configuro ninguno, ejecuta talend-mcp setup --client <id>."
