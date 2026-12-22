# UI Machine: first-time setup on a Windows PC.
#
#   cd <the folder you got>\v2
#   powershell -ExecutionPolicy Bypass -File .\setup.ps1
#
# It checks the PC, asks for your Bitbucket app, Claude token and Figma file, makes the private files,
# writes v2\.env, then builds and starts everything. Safe to run again: it keeps what is already there
# unless you type a new value. It never prints a secret.
#
# Options:  -NoStart   stop after writing the files (do not build or start)

param([switch]$NoStart)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

function Say($text)  { Write-Host $text }
function Step($text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
function Good($text) { Write-Host "  OK  $text" -ForegroundColor Green }
function Warn($text) { Write-Host "  !!  $text" -ForegroundColor Yellow }
function Stop-Setup($text) { Write-Host ''; Write-Host "STOPPED: $text" -ForegroundColor Red; exit 1 }

function Ask($question, $current) {
  if ($current) { $a = Read-Host "$question [Enter = keep '$current']" } else { $a = Read-Host $question }
  if ([string]::IsNullOrWhiteSpace($a)) { return $current }
  return $a.Trim()
}

function Ask-Secret($question) {
  $s = Read-Host $question -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

# Writes a private file: no BOM, no newline, readable only by this Windows user.
function Write-Private($path, $value) {
  [IO.File]::WriteAllText($path, $value)
  icacls $path /inheritance:r /grant:r "${env:USERNAME}:F" | Out-Null
}

function Random-Text($bytes) {
  $b = New-Object byte[] $bytes
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  return [Convert]::ToBase64String($b)
}

# True when Docker answers. With 'Stop', Windows PowerShell treats any error text from docker as a crash.
function Test-Docker {
  $ErrorActionPreference = 'Continue'
  # While Docker is still starting, 'docker info' can succeed with an empty version.
  $version = "$(docker info --format '{{.ServerVersion}}' 2>$null)".Trim()
  return ($LASTEXITCODE -eq 0) -and ($version -ne '')
}

# Opens Docker Desktop and waits for it, up to 4 minutes.
function Start-Docker {
  $exe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (Test-Path -LiteralPath $exe) { Start-Process $exe }
  Say '  Waiting for Docker Desktop. If it shows a window with questions, answer them (you can skip signing in).'
  for ($i = 0; $i -lt 80; $i++) {
    if (Test-Docker) { return }
    Start-Sleep -Seconds 3
  }
  Stop-Setup 'Docker did not start. Open Docker Desktop, wait until it says "Engine running", then run this again.'
}

# Sets memory= under [wsl2] in .wslconfig, keeping everything else. False if a memory= is already there.
function Set-DockerMemory($path, $gb) {
  $text = if (Test-Path -LiteralPath $path) { [IO.File]::ReadAllText($path) } else { '' }
  if ($text -match '(?im)^\s*memory\s*=') { return $false }
  if ($text -match '(?im)^\s*\[wsl2\]') { $text = $text -replace '(?im)^(\s*\[wsl2\][^\r\n]*)', "`$1`r`nmemory=${gb}GB" }
  else { $text = "[wsl2]`r`nmemory=${gb}GB`r`n" + $text }
  [IO.File]::WriteAllText($path, $text)
  return $true
}

# Reads v2\.env into a table (keeps the values a previous run wrote).
function Read-Env($path) {
  $t = @{}
  if (Test-Path -LiteralPath $path) {
    foreach ($line in Get-Content -LiteralPath $path) {
      if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') { $t[$Matches[1]] = $Matches[2].Trim() }
    }
  }
  return $t
}

# ---------------------------------------------------------------------------------------------------
Step 'Checking this PC'

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Stop-Setup 'Docker is not installed. Install Docker Desktop (README-setup.md, step 1), restart the PC, then run this again.'
}
if (-not (Test-Docker)) { Start-Docker }
Good 'Docker is running'

$ramGb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)
$dockerGb = [math]::Round([double](docker info --format '{{.MemTotal}}') / 1GB)
if ($ramGb -lt 16) { Warn "This PC has $ramGb GB of memory. 16 GB is the minimum; builds may fail." } else { Good "Memory: $ramGb GB" }
if ($dockerGb -lt 10 -and $ramGb -ge 15) {
  $want = if ($ramGb -ge 32) { 20 } elseif ($ramGb -ge 24) { 14 } else { 12 }
  Warn "Docker may use only $dockerGb GB. Android builds need more."
  $yes = Read-Host "  Give Docker $want GB? It restarts Docker and anything else using WSL. (Y/n)"
  if ($yes -notmatch '^[nN]') {
    if (Set-DockerMemory (Join-Path $env:USERPROFILE '.wslconfig') $want) {
      Read-Host '  Quit Docker Desktop (right-click its whale icon near the clock > Quit), then press Enter here' | Out-Null
      wsl --shutdown
      Start-Docker
      $dockerGb = [math]::Round([double](docker info --format '{{.MemTotal}}') / 1GB)
    } else { Warn 'Your .wslconfig already sets a memory limit, so it was not changed. Raise memory= there yourself.' }
  }
}
if ($dockerGb -lt 10) { Warn "Docker may use $dockerGb GB. Builds may be slow or fail." } else { Good "Docker may use $dockerGb GB" }

$drive = (Get-Item $env:LOCALAPPDATA).PSDrive.Name
$freeGb = [math]::Round((Get-PSDrive $drive).Free / 1GB)
if ($freeGb -lt 40) { Warn "Drive ${drive}: has $freeGb GB free. The first build needs about 40 GB." } else { Good "Free space on ${drive}: $freeGb GB" }

# ---------------------------------------------------------------------------------------------------
Step 'Private folder'

$envFile = Join-Path $PSScriptRoot '.env'
$old = Read-Env $envFile
$uimHome = if ($old['UIM_HOME']) { $old['UIM_HOME'] } else { (Join-Path $env:USERPROFILE '.uim') -replace '\\', '/' }
New-Item -ItemType Directory -Force -Path $uimHome | Out-Null
Good "Private files go in $uimHome (never share this folder)"

$f = Join-Path $uimHome 'db-password'
if (-not (Test-Path $f)) { Write-Private $f ((Random-Text 32) -replace '[+/=]', 'x'); Good 'Made the database password' } else { Good 'Database password already there' }

# Never replaced: without the same key, saved build values cannot be read any more.
$f = Join-Path $uimHome 'secrets-key'
if (-not (Test-Path $f)) { Write-Private $f ('k1:' + (Random-Text 32)); Good 'Made the encryption key' } else { Good 'Encryption key already there (kept)' }

# GitHub login is off on this machine: an empty secret turns it off.
$f = Join-Path $uimHome 'github-client-secret'
if (-not (Test-Path $f)) { Write-Private $f '' }

# ---------------------------------------------------------------------------------------------------
Step 'Bitbucket client (README-setup.md, step 4)'

Say '  In Bitbucket: your workspace > Settings > Apps and features > OAuth clients > Create OAuth client.'
Say '  Callback URL:  http://localhost:3000/auth/bitbucket/callback'
Say '  Scopes:        Account Read, Pull requests Write (it ticks Repositories Write by itself)'
$ws = Read-Host '  Your PERSONAL Bitbucket workspace name, not the company one (Enter = skip opening the page)'
if ($ws) { Start-Process "https://bitbucket.org/$($ws.Trim())/workspace/settings/oauth-clients" }

Say '  When you saved the OAuth client, Bitbucket generated two codes: Client ID and Secret. Copy them from that page.'
$bbId = Ask '  Paste the Client ID' $old['BITBUCKET_CLIENT_ID']
if (-not $bbId) { Stop-Setup 'The Bitbucket Client ID is needed to log in.' }
$f = Join-Path $uimHome 'bitbucket-client-secret'
$have = (Test-Path $f) -and ((Get-Item $f).Length -gt 0)
$q = if ($have) { '  Paste the Secret (hidden; Enter = keep the saved one)' } else { '  Paste the Secret (nothing shows while you paste; press Enter after)' }
$bbSecret = Ask-Secret $q
if ($bbSecret) { Write-Private $f $bbSecret; Good 'Saved the Bitbucket secret' }
elseif ($have) { Good 'Kept the saved Bitbucket secret' }
else { Stop-Setup 'The Bitbucket secret is needed to log in.' }

# ---------------------------------------------------------------------------------------------------
Step 'Claude'

$claudeFile = Join-Path $uimHome 'claude-token'
$have = (Test-Path $claudeFile) -and ((Get-Item $claudeFile).Length -gt 0)
if ($have) { $redo = Read-Host '  A Claude token is already saved. Make a new one? (y/N)' } else { $redo = 'y' }
if ($redo -match '^[yY]') {
  if (Get-Command claude -ErrorAction SilentlyContinue) {
    Say '  Running "claude setup-token". Sign in in the browser, then copy the long token it prints (starts with sk-ant-).'
    claude setup-token
  } else {
    Warn 'Claude Code is not installed here. Install it from https://code.claude.com/docs, run "claude setup-token", copy the token.'
  }
  $token = Ask-Secret '  Paste the token (hidden)'
  if (-not $token) { Stop-Setup 'The Claude token is needed: the machine uses your Claude subscription.' }
  if ($token -notmatch '^sk-ant-') { Warn 'This does not look like a Claude token (it should start with sk-ant-). Saved anyway.' }
  Write-Private $claudeFile $token
  Good 'Saved the Claude token'
} else { Good 'Kept the saved Claude token' }

# ---------------------------------------------------------------------------------------------------
Step 'Figma file (README-setup.md, step 5)'

Say "  The link of your project's whole design file, not of one screen (no node-id needed)."
Say '  Open the file in your browser and copy its address: https://www.figma.com/design/<your file code>/<name>'
Say '  Use a file you can EDIT: your own copy (Duplicate to drafts), not the original you can only view.'
do {
  $figma = Ask "  Paste the link of your project's whole Figma file" $old['FIGMA_FILE_URL']
  $ok = $figma -match '^https://www\.figma\.com/(design|file)/[A-Za-z0-9]+'
  if (-not $ok) { Warn 'That is not a Figma file link (https://www.figma.com/design/...).' }
} until ($ok)
$figma = ($figma -split '\?')[0]

# ---------------------------------------------------------------------------------------------------
Step 'Writing v2\.env'

if (Test-Path $envFile) { Copy-Item $envFile "$envFile.bak" -Force; Good 'Old .env kept as .env.bak' }
$slots = if ($ramGb -ge 32) { 2 } else { 1 }
$lines = @(
  '# Written by setup.ps1. Paths and settings only: secret values live in UIM_HOME.',
  "UIM_HOME=$uimHome",
  "CLAUDE_TOKEN_FILE=$($claudeFile -replace '\\', '/')",
  "FIGMA_FILE_URL=$figma",
  "BITBUCKET_CLIENT_ID=$bbId",
  '# GitHub login is off on this machine.',
  'GITHUB_CLIENT_ID=',
  '# Jobs at once (1 on a 16 GB PC, 2 on 32 GB) and the free space a job needs to start.',
  "UIM_SLOTS=$(if ($old['UIM_SLOTS']) { $old['UIM_SLOTS'] } else { $slots })",
  "UIM_MIN_FREE_GB=$(if ($old['UIM_MIN_FREE_GB']) { $old['UIM_MIN_FREE_GB'] } else { 15 })"
)
# Keep any other setting a previous run or a person added.
$known = 'UIM_HOME','CLAUDE_TOKEN_FILE','FIGMA_FILE_URL','BITBUCKET_CLIENT_ID','GITHUB_CLIENT_ID','UIM_SLOTS','UIM_MIN_FREE_GB'
foreach ($k in $old.Keys) { if ($known -notcontains $k) { $lines += "$k=$($old[$k])" } }
[IO.File]::WriteAllLines($envFile, $lines)
Good 'Wrote v2\.env'

if ($NoStart) { Say ''; Say 'Done. Start later with:  docker compose --profile images build; docker compose up -d'; exit 0 }

# ---------------------------------------------------------------------------------------------------
Step 'Building (the first time takes 20-40 minutes: the Android image is big)'

docker compose --profile images build
if ($LASTEXITCODE -ne 0) { Stop-Setup 'The build failed. Scroll up for the first red error, and see README-setup.md, "When something fails".' }
Good 'Built'

Step 'Starting'
docker compose up -d
if ($LASTEXITCODE -ne 0) { Stop-Setup 'Could not start. See README-setup.md, "When something fails".' }

$up = $false
for ($i = 0; $i -lt 60 -and -not $up; $i++) {
  Start-Sleep -Seconds 3
  try { Invoke-WebRequest -Uri 'http://localhost:3000' -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 3 | Out-Null; $up = $true }
  catch { if ($_.Exception.Response) { $up = $true } }
}
if (-not $up) { Stop-Setup 'The website did not answer on http://localhost:3000. Run: docker compose logs web worker' }
Good 'Everything is running'

Step 'Last step: sign in to Figma (only the first time)'
Say '  A page opens with the Figma app inside. Sign in there, like on any PC.'
Say '  Then leave it: the design file and the plugin open by themselves in 1-2 minutes.'
Start-Process 'http://localhost:6080/vnc.html?autoconnect=1&reconnect=1&view_only=0&resize=scale'
Say '  Waiting for Figma (up to 15 minutes)...'

$last = ''; $ready = $false
for ($i = 0; $i -lt 180 -and -not $ready; $i++) {
  # Only the lines that start with a time are Figma's status; other programs write there too.
  $line = "$(docker compose logs figma --tail 50 --no-color --no-log-prefix | Where-Object { $_ -match '^\d\d:\d\d:\d\d ' } | Select-Object -Last 1)".Trim()
  if ($line -match 'READY$') { $ready = $true; break }
  if ($line -ne $last) { Say "    $line"; $last = $line }
  Start-Sleep -Seconds 5
}
if (-not $ready) {
  Stop-Setup 'Figma is not ready yet. Everything else is running. See README-setup.md, "When something fails", then run this again.'
}
Good 'Figma is ready'

Step 'All done'
Say '  Opening http://localhost:3000. Press "Continue with Bitbucket" and build your first screen.'
Start-Process 'http://localhost:3000'
