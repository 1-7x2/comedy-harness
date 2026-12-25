#!/bin/sh
# Gets the newest Comedy Harness setup for this Mac or Linux PC from GitHub, checks it, and opens it:
#   curl -fsSL https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.sh | sh
# Run it again any time for the newest version. Windows: install.ps1.
set -eu

say() { printf '%s\n' "$*"; }
fail() {
  printf 'Comedy Harness was not installed: %s.\n' "$*" >&2
  printf 'You can download the setup yourself: https://github.com/1-7x2/comedy-harness/releases/latest\n' >&2
  exit 1
}
# get <address> <file> [quiet]
get() {
  if command -v curl >/dev/null 2>&1; then
    if [ -n "${3:-}" ]; then curl -fsSL --retry 3 -o "$2" "$1"; else curl -fL --retry 3 --progress-bar -o "$2" "$1"; fi
  elif command -v wget >/dev/null 2>&1; then wget -q -O "$2" "$1"
  else fail 'curl or wget is needed to download it'; fi
}
sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1; }

# In a function, so a script that arrives cut short does nothing at all.
main() {
  # The release is found by its list of checksums, which names every file with its version: no version is written down here.
  from="${COMEDY_INSTALL_FROM:-https://github.com/1-7x2/comedy-harness/releases/latest/download}"
  os="${COMEDY_INSTALL_OS:-$(uname -s)}"; arch="${COMEDY_INSTALL_ARCH:-$(uname -m)}"
  case "$os" in
    Darwin)
      # (A terminal that runs translated says x86_64 on an Apple chip.)
      if [ "$arch" = arm64 ] || [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then cpu=arm64; else cpu=x64; fi
      want="(comedy-harness-[0-9.]*-macos|Comedy Harness-[0-9.]*)-$cpu\\.dmg" ;; # (the second name: releases up to 1.0.50)
    Linux)
      case "$arch" in x86_64 | amd64) ;; *) fail "there is no version for this processor yet ($arch)" ;; esac
      want='comedy-harness-[0-9.]*-linux-x64\.tar\.gz' ;;
    MINGW* | MSYS* | CYGWIN*) fail 'on Windows, run this in PowerShell instead: irm https://raw.githubusercontent.com/1-7x2/comedy-harness/main/install.ps1 | iex' ;;
    *) fail "there is no version for $os yet" ;;
  esac

  dir="$(mktemp -d "${TMPDIR:-/tmp}/comedy-harness-install.XXXXXX")"
  disk=''
  trap '[ -z "$disk" ] || hdiutil detach "$disk" -quiet 2>/dev/null || true; rm -rf "$dir"' EXIT
  trap 'exit 130' INT TERM

  get "$from/SHA256SUMS" "$dir/SHA256SUMS" quiet || fail 'GitHub could not be reached'
  line="$(tr -d '\r' < "$dir/SHA256SUMS" | grep -E "^[0-9a-fA-F]{64} [ *]$want\$" | head -n 1)" || true
  [ -n "$line" ] || fail "the newest release has no setup for $os"
  sum="$(printf '%s' "$line" | cut -c 1-64 | tr 'A-F' 'a-f')"; name="$(printf '%s' "$line" | cut -c 67-)"
  asset="$(printf '%s' "$name" | tr ' ' '.')" # (GitHub writes the spaces of an older file's name as dots)
  say "Downloading Comedy Harness $(printf '%s' "$name" | sed 's/^[^0-9]*\([0-9.]*[0-9]\).*/\1/')…"
  get "$from/$asset" "$dir/$asset" || fail 'the download stopped'
  [ "$(sha256 "$dir/$asset")" = "$sum" ] || fail 'the download is damaged: it does not match its checksum'
  if [ "${COMEDY_INSTALL_OPEN:-1}" = 0 ]; then say "Downloaded and checked: $name"; return 0; fi

  say 'Checked. The setup opens now. Keep this terminal open until it is done.'
  if [ "$os" = Darwin ]; then
    # The app in its disk image is the setup (electron/main.js looks for /Volumes).
    disk="$(hdiutil attach -nobrowse -readonly "$dir/$asset" | sed -n 's|.*\(/Volumes/.*\)$|\1|p' | tail -n 1)"
    [ -n "$disk" ] || fail 'the disk image could not be opened'
    open -W -n "$disk/Comedy Harness.app" --args --setup
  else
    tar -xzf "$dir/$asset" -C "$dir"
    setup="$(find "$dir" -maxdepth 2 -name install.sh | head -n 1)"
    [ -n "$setup" ] || fail 'the archive has no setup in it'
    # With a desktop it opens the setup window, without one it installs right here.
    sh "$setup" < /dev/null || fail 'the setup ended with an error'
  fi
}
main
