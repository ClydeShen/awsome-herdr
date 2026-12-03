# One-line installer for native Windows: runs get.sh through Git Bash.
#   irm https://clydeshen.github.io/awsome-herdr/get.ps1 | iex
# Optional environment: AWSOME_HERDR_REF (branch or tag to install), HERDR_APP_HOME (Herdr's folder).
# Needs Git for Windows and Python 3. Makes no system changes and needs no admin rights.
$ErrorActionPreference = 'Stop'

function Find-GitBash {
  $dirs = @()
  $git = Get-Command git.exe -ErrorAction SilentlyContinue
  if ($git) {
    $root = Split-Path (Split-Path $git.Source -Parent) -Parent
    $dirs += (Join-Path $root 'bin')
    $dirs += (Join-Path $root 'usr\bin')
  }
  $dirs += (Join-Path $env:ProgramFiles 'Git\bin')
  foreach ($d in $dirs) {
    $sh = Join-Path $d 'sh.exe'
    if (Test-Path -LiteralPath $sh) { return $sh }
  }
  return $null
}

# True when the command runs and is Python 3 (the Microsoft Store stub fails this check).
function Test-Python3([string]$cmd, [string[]]$extra) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { return $false }
  try {
    & $cmd @extra -c 'import sys; sys.exit(0 if sys.version_info[0] == 3 else 1)' 2>$null | Out-Null
    return ($LASTEXITCODE -eq 0)
  } catch { return $false }
}

# Wrapped in a function so a failure returns instead of closing the terminal when run through iex.
function Install-AwsomeHerdr {
  $sh = Find-GitBash
  if (-not $sh) {
    Write-Host 'Git for Windows (Git Bash) was not found. Install it, then run this again:'
    Write-Host '  winget install Git.Git'
    return
  }

  if (-not ((Test-Python3 'python3' @()) -or (Test-Python3 'python' @()) -or (Test-Python3 'py' @('-3')))) {
    Write-Host 'Python 3 was not found. Install it, then open a new terminal and run this again:'
    Write-Host '  winget install Python.Python.3.13'
    return
  }

  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('awsome-herdr-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    $script = Join-Path $tmp 'get.sh'
    $urls = @(
      'https://clydeshen.github.io/awsome-herdr/get.sh',
      'https://raw.githubusercontent.com/ClydeShen/awsome-herdr/main/get.sh'
    )
    $ok = $false
    foreach ($u in $urls) {
      try { Invoke-WebRequest -UseBasicParsing -Uri $u -OutFile $script; $ok = $true; break } catch { }
    }
    if (-not $ok) { throw 'Could not download get.sh. Check your connection and try again.' }
    & $sh -l $script.Replace([string][char]92, '/')
    if ($LASTEXITCODE -ne 0) { Write-Host "get.sh failed with exit code $LASTEXITCODE." }
  } finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

Install-AwsomeHerdr
