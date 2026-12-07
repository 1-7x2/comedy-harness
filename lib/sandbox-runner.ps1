# Runs one command as the Comedy Harness sandbox user (lib/sandbox.js). The first line on stdin is
# { user, password, file, argline }; the command's output comes out on stdout and stderr as it is written.
# "stop" on stdin (or the app going away) stops the command and everything it started.
param([string]$Cwd, [int]$ParentPid = 0)
$ErrorActionPreference = 'Stop'
$in = New-Object IO.StreamReader([Console]::OpenStandardInput())
$req = $in.ReadLine() | ConvertFrom-Json
$secure = ConvertTo-SecureString ([string]$req.password) -AsPlainText -Force
function New-Info([string]$file, [string]$argline) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $file
  $psi.Arguments = $argline
  $psi.WorkingDirectory = $Cwd
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.LoadUserProfile = $true
  $psi.UserName = [string]$req.user
  $psi.Domain = $env:COMPUTERNAME
  $psi.Password = $secure
  return $psi
}
$psi = New-Info ([string]$req.file) ([string]$req.argline)
if ($req.env) { foreach ($prop in $req.env.PSObject.Properties) { $psi.EnvironmentVariables[$prop.Name] = [string]$prop.Value } }
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
try { $p = [System.Diagnostics.Process]::Start($psi) }
catch { [Console]::Error.WriteLine("The sandbox user could not start the command: $($_.Exception.Message)"); exit 125 }
$o = $p.StandardOutput.BaseStream.CopyToAsync([Console]::OpenStandardOutput())
$e = $p.StandardError.BaseStream.CopyToAsync([Console]::OpenStandardError())
$line = $in.ReadLineAsync()
$stop = $false
while (-not $p.HasExited) {
  if ($line.IsCompleted) { if ($line.Result -eq 'stop' -or $null -eq $line.Result) { $stop = $true; break }; $line = $in.ReadLineAsync() }
  if ($ParentPid -gt 0 -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { $stop = $true; break }
  Start-Sleep -Milliseconds 150
}
if ($stop) {
  # taskkill as the sandbox user: this user may not stop that user's processes, but it may stop its own
  try { $k = [System.Diagnostics.Process]::Start((New-Info "$env:SystemRoot\System32\taskkill.exe" "/T /F /PID $($p.Id)")); [void]$k.WaitForExit(5000) } catch { try { $p.Kill() } catch { } }
}
[void]$p.WaitForExit(5000)
try { [void]$o.Wait(2000); [void]$e.Wait(2000) } catch { }
if ($p.HasExited) { exit $p.ExitCode } else { exit 1 }
