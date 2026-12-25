# Gets the newest Comedy Harness setup for Windows from GitHub, checks it, and opens it:
#   irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex
# Run it again any time for the newest version. Nothing is installed before the setup window asks you.
# macOS and Linux: install.sh. Only plain ASCII in here: how it is read depends on the PowerShell.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue' # (with its bar, Windows PowerShell downloads many times slower)
  # The release is found by its list of checksums, which names every file with its version: no version is written down here.
  $from = if ($env:COMEDY_INSTALL_FROM) { $env:COMEDY_INSTALL_FROM } else { 'https://github.com/1-7x2/comedy-harness/releases/latest/download' }
  $temp = [IO.Path]::GetTempPath()
  $dir = ''
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    # Setups of earlier runs (one that is still open stays).
    Get-ChildItem -LiteralPath $temp -Directory -Filter 'comedy-harness-install-*' -ErrorAction SilentlyContinue | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
    $sums = (Invoke-WebRequest "$from/SHA256SUMS" -UseBasicParsing).Content
    if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
    # (The second name is the one of releases up to 1.0.50.)
    $hit = [regex]::Match($sums, '(?m)^([0-9a-fA-F]{64}) [ *](comedy-harness-(\d+(?:\.\d+)+)-windows-x64\.exe)\r?$')
    if (-not $hit.Success) { $hit = [regex]::Match($sums, '(?m)^([0-9a-fA-F]{64}) [ *](Comedy Harness Setup (\d+(?:\.\d+)+)\.exe)\r?$') }
    if (-not $hit.Success) { throw 'the newest release has no setup for Windows' }
    $sum = $hit.Groups[1].Value; $name = $hit.Groups[2].Value; $version = $hit.Groups[3].Value
    $dir = Join-Path $temp ('comedy-harness-install-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    $null = New-Item -ItemType Directory -Path $dir
    $file = Join-Path $dir $name
    $url = "$from/" + ($name -replace ' ', '.') # (GitHub writes the spaces of an older file's name as dots)
    Write-Host ("Downloading Comedy Harness $version" + [char]0x2026)
    $curl = Join-Path $env:SystemRoot 'System32\curl.exe' # (comes with Windows, and shows how far it is)
    if (Test-Path -LiteralPath $curl) { & $curl -fL --retry 3 --progress-bar -o $file $url; if ($LASTEXITCODE -ne 0) { throw "the download stopped (curl $LASTEXITCODE)" } }
    else { Invoke-WebRequest $url -OutFile $file -UseBasicParsing }
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $sum) { throw 'the download is damaged: it does not match its checksum' }
    if ($env:COMEDY_INSTALL_OPEN -eq '0') { Write-Host "Downloaded and checked: $file"; return }
    Start-Process -FilePath $file
    Write-Host 'Checked. The setup opens now, and you can close this window.'
  } catch {
    if ($dir) { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
    Write-Host "Comedy Harness was not installed: $($_.Exception.Message)." -ForegroundColor Red
    Write-Host 'You can download the setup yourself: https://github.com/1-7x2/comedy-harness/releases/latest'
  }
}
