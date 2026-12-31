# UI Machine: first-time setup on a Windows PC.
#
#   cd <the folder you got>\v2
#   powershell -ExecutionPolicy Bypass -File .\setup.ps1
#
# It checks the PC, asks for the team's Bitbucket Secret, makes the private files,
# writes v2\.env, builds and starts everything, then opens Figma for you to sign in. Safe to run again: it keeps what is already there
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

function Ask-Secret($question) {
  $s = Read-Host $question -AsSecureString
  $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
  try { return ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
}

# True when this can be a Bitbucket Secret: one long word. A paste that failed leaves a stray character or nothing.
function Test-Secret($text) { return "$text" -cmatch '^[\x21-\x7E]{20,}$' }

# Asks until the paste worked. With $canKeep, just Enter gives an empty answer: keep the saved one.
function Ask-BitbucketSecret($question, $canKeep) {
  while ($true) {
    $s = Ask-Secret $question
    # In a hidden question some windows type Ctrl+V as a character and do not paste, so the paste is done here.
    if ($s.Contains([string][char]0x16)) { $s = "$(Get-Clipboard -Raw)".Trim() }
    if ((Test-Secret $s) -or ($canKeep -and -not $s)) { return $s }
    Warn 'That is not a Bitbucket Secret: the paste did not work, or something else was copied.'
    Say '      Copy the Secret again, then right-click here to paste it, and press Enter. (Ctrl+C stops the setup.)'
  }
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
Step 'Bitbucket'

# The whole team logs in through one Bitbucket app. Its Client ID is public (it shows in the login address);
# its Secret is not, so it is never in the code.
$teamId = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'bitbucket-client-id') -Raw).Trim()
$bbId = $teamId
$oldId = $old['BITBUCKET_CLIENT_ID']
if ($oldId -and $oldId -ne $teamId) {
  Say '  This PC uses its own Bitbucket app. The team now shares one, so nobody has to look after their own.'
  $yes = Read-Host '  Change to the team app? (Y/n)'
  if ($yes -match '^[nN]') { $bbId = $oldId }
}

$f = Join-Path $uimHome 'bitbucket-client-secret'
# A saved Secret works only with the app it came from.
$have = ($oldId -eq $bbId) -and (Test-Path $f) -and (Test-Secret ([IO.File]::ReadAllText($f).Trim()))
$whose = if ($bbId -eq $teamId) { "the team's Bitbucket Secret (ask Hager for it)" } else { 'the Secret of your own Bitbucket app' }
$q = if ($have) { "  Paste $whose. Hidden; Enter = keep the saved one" } else { "  Paste $whose. Nothing shows while you paste; press Enter after" }
$bbSecret = Ask-BitbucketSecret $q $have
if ($bbSecret) { Write-Private $f $bbSecret; Good 'Saved the Bitbucket Secret' }
else { Good 'Kept the saved Bitbucket Secret' }

# ---------------------------------------------------------------------------------------------------
Step 'Claude'

Good 'Nothing to do now: you connect your own Claude on the website, on the Accounts page'

# ---------------------------------------------------------------------------------------------------
Step 'Writing v2\.env'

if (Test-Path $envFile) { Copy-Item $envFile "$envFile.bak" -Force; Good 'Old .env kept as .env.bak' }
$slots = if ($ramGb -ge 32) { 2 } else { 1 }
$lines = @(
  '# Written by setup.ps1. Paths and settings only: secret values live in UIM_HOME.',
  "UIM_HOME=$uimHome",
  "BITBUCKET_CLIENT_ID=$bbId",
  '# GitHub login is off on this machine.',
  'GITHUB_CLIENT_ID=',
  '# Jobs at once (1 on a 16 GB PC, 2 on 32 GB) and the free space a job needs to start.',
  "UIM_SLOTS=$(if ($old['UIM_SLOTS']) { $old['UIM_SLOTS'] } else { $slots })",
  "UIM_MIN_FREE_GB=$(if ($old['UIM_MIN_FREE_GB']) { $old['UIM_MIN_FREE_GB'] } else { 15 })"
)
# Keep any other setting a previous run or a person added.
$known = 'UIM_HOME','BITBUCKET_CLIENT_ID','GITHUB_CLIENT_ID','UIM_SLOTS','UIM_MIN_FREE_GB'
foreach ($k in $old.Keys) { if ($known -notcontains $k) { $lines += "$k=$($old[$k])" } }
[IO.File]::WriteAllLines($envFile, $lines)
Good 'Wrote v2\.env'

if ($NoStart) { Say ''; Say 'Done. Start later with:  docker compose --profile images build; docker compose up -d'; exit 0 }

# ---------------------------------------------------------------------------------------------------
Step 'Building (the first time takes 20-40 minutes: the Android image is big)'

docker compose --profile images build
if ($LASTEXITCODE -ne 0) { Stop-Setup 'The build failed. Scroll up for the first red error.' }
Good 'Built'

Step 'Starting'
docker compose up -d
if ($LASTEXITCODE -ne 0) { Stop-Setup 'Could not start.' }
if ($bbSecret) {
  # Secrets are read only at the start, and "up" does not restart a program because a secret file changed.
  docker compose restart web worker
  if ($LASTEXITCODE -ne 0) { Stop-Setup 'Could not restart with the new Secret. Run: docker compose restart web worker' }
}

$up = $false
for ($i = 0; $i -lt 60 -and -not $up; $i++) {
  Start-Sleep -Seconds 3
  try { Invoke-WebRequest -Uri 'http://localhost:3000' -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 3 | Out-Null; $up = $true }
  catch { if ($_.Exception.Response) { $up = $true } }
}
if (-not $up) { Stop-Setup 'The website did not answer on http://localhost:3000. Run: docker compose logs web worker' }
Good 'Everything is running'

# ---------------------------------------------------------------------------------------------------
Step 'Figma'

# Figma runs inside the machine, so nobody installs it. The login goes to the website account opened at the end.
$page = 'http://localhost:3000'
$say = @{ done = ''; failed = '' }
Say '  Opening Figma (about 30 seconds)...'
docker compose exec -T worker node --import tsx apps/worker/src/figma-setup.ts | ForEach-Object {
  $word, $rest = "$_".Trim() -split ' ', 2
  switch ($word) {
    'CONNECTED' { Good 'Figma is connected already'; $say.done = 'before' }
    'SCREEN' {
      Say '  A page with Figma opens. Press "Log in with browser" there and sign in with your Figma account.'
      Say '  Then press "Open the desktop app", once. The page says when it is done.'
      Say '  Use an account that can edit the design file, or your own copy of it. You have 10 minutes.'
      Say "  No page? Open this: $rest"
      Start-Process $rest
    }
    'DONE' { Good 'Signed in to Figma. You can close its page'; $say.done = 'now'; $page = "$page/connect-figma/setup?key=$rest" }
    'FAILED' { $say.failed = $rest }
  }
}
if (-not $say.done) { Warn "Figma is not connected. $($say.failed) Do it on the website later: Accounts > Connect next to Figma." }

Step 'All done'
Say '  Opening the website. Press "Continue with Bitbucket", then connect Claude under Accounts.'
if ($oldId -and $oldId -ne $bbId) { Say '  The Bitbucket app changed: under Accounts, press "Connect again" next to Bitbucket, once.' }
Start-Process $page
