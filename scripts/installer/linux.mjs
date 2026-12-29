// Builds Linux installers from an already-packaged folder using only standard OS tools (no downloads):
//   1. Debian/Ubuntu .deb package via dpkg-deb (system install to /opt/comedy-harness, /usr/bin/comedy-harness,
//      .desktop file, hicolor icon, postinst sets chrome-sandbox to root:4755).
//   2. Per-user .tar.gz archive via tar with install.sh / uninstall.sh (no root needed: ~/.local/opt/comedy-harness,
//      ~/.local/bin/comedy-harness, ~/.local/share/applications, ~/.local/share/icons/hicolor).
//
// AppImage is intentionally NOT built because creating an AppImage requires downloading appimagetool.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT, PRODUCT_NAME, PKG_NAME, HOMEPAGE,
  toLF, cleanVersion, debianVersion, releaseFilename, resolveVersion, parseInstallerArgs, dirSizeBytes, formatBytes,
} from './common.mjs';
import { unknownFiles } from '../../lib/setup/appfiles.js';

export const LINUX_BIN = 'comedy-harness';
// In the per-user archive, beside install.sh: a link to the app, which opens the setup window when started from there.
export const SETUP_LINK = 'Comedy Harness Setup';
export const METAINFO_ID = 'app.comedyharness';
export const DEFAULT_LINUX_APP_DIR = path.join(REPO_ROOT, 'dist', 'Comedy Harness-linux-x64');
export const DEFAULT_ICON_PATH = path.join(REPO_ROOT, 'build', 'icon.png');
export const APPIMAGE_NOTICE = 'Note: AppImage is not built because creating an AppImage requires downloading appimagetool (not included with the OS).';

export const DEB_DEPENDS = [
  'libgtk-3-0t64 | libgtk-3-0',
  'libnotify4',
  'libnss3',
  'libxss1',
  'libxtst6',
  'xdg-utils',
  'libatspi2.0-0t64 | libatspi2.0-0',
  'libuuid1',
  'libsecret-1-0',
  'libasound2t64 | libasound2',
  'libgbm1',
  'libdrm2',
  'libatk1.0-0t64 | libatk1.0-0',
  'libatk-bridge2.0-0t64 | libatk-bridge2.0-0',
  'libcups2t64 | libcups2',
  'libxkbcommon0',
  'libxcomposite1',
  'libxdamage1',
  'libxfixes3',
  'libxrandr2',
  'libpango-1.0-0',
  'libcairo2',
];

export function debArchFor(arch = 'x64') {
  if (arch === 'arm64' || arch === 'aarch64') return 'arm64';
  if (arch === 'x64' || arch === 'amd64' || arch === 'x86_64') return 'amd64';
  throw new Error(`Unsupported Linux architecture "${arch}". Expected x64 or arm64.`);
}

export function debFilename(version, arch = 'x64') {
  debArchFor(arch); // (says so when there is no such package)
  return releaseFilename(version, 'linux', arch, 'deb'); // (what Debian needs to know is inside the package: apt takes a file of any name)
}

export function tarFilename(version, arch = 'x64') {
  return releaseFilename(version, 'linux', arch, 'tar.gz');
}

// Small POSIX sh launcher: disables core dumps (soft + hard limits) before exec'ing the Electron binary.
export function renderLauncher(execPath = '/opt/comedy-harness/comedy-harness') {
  const escaped = String(execPath).replace(/([\\"$`])/g, '\\$1');
  return toLF([
    '#!/bin/sh',
    'ulimit -Sc 0',
    'ulimit -Hc 0 2>/dev/null',
    `exec "${escaped}" "$@"`,
    '',
  ].join('\n'));
}

export function renderDesktopFile({ execCmd = '/usr/bin/comedy-harness %U', icon = PKG_NAME } = {}) {
  return toLF([
    '[Desktop Entry]',
    `Name=${PRODUCT_NAME}`,
    'Comment=Local AI agent harness for Ollama and cloud model providers',
    'GenericName=AI Agent Harness',
    `Exec=${execCmd}`,
    `Icon=${icon}`,
    'Terminal=false',
    'Type=Application',
    'Categories=Development;Utility;',
    'MimeType=x-scheme-handler/comedy;',
    `StartupWMClass=${PRODUCT_NAME}`,
    'StartupNotify=true',
    '',
  ].join('\n'));
}

export function renderDebControl({ version, arch = 'x64', installedSizeKb = 0 } = {}) {
  return toLF([
    `Package: ${PKG_NAME}`,
    `Version: ${debianVersion(version)}`,
    'Section: devel',
    'Priority: optional',
    `Architecture: ${debArchFor(arch)}`,
    `Installed-Size: ${Math.max(1, Math.round(Number(installedSizeKb) || 1))}`,
    'Maintainer: Comedy Harness <noreply@comedyharness.app>',
    `Homepage: ${HOMEPAGE}`,
    `Depends: ${DEB_DEPENDS.join(', ')}`,
    'Description: Local AI agent harness for Ollama and cloud model providers',
    ' Comedy Harness is a local-first AI agent desktop application supporting',
    ' Ollama and 36 cloud model providers with no sign-in required.',
    '',
  ].join('\n'));
}

// AppStream metadata (/usr/share/metainfo): the software installer a .deb opens in, and the app stores, show the app
// with its name, icon and summary instead of a bare package.
export function renderMetainfo({ version, date = new Date() } = {}) {
  const day = date.toISOString().slice(0, 10);
  return toLF([
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<component type="desktop-application">',
    `  <id>${METAINFO_ID}</id>`,
    '  <metadata_license>MIT</metadata_license>',
    '  <project_license>MIT</project_license>',
    `  <name>${PRODUCT_NAME}</name>`,
    '  <summary>Local AI agent harness for Ollama and cloud model providers</summary>',
    '  <description>',
    '    <p>Comedy Harness is a local-first AI agent desktop application supporting Ollama and 36 cloud model providers with no sign-in required.</p>',
    '  </description>',
    `  <launchable type="desktop-id">${PKG_NAME}.desktop</launchable>`,
    `  <icon type="stock">${PKG_NAME}</icon>`,
    `  <url type="homepage">${HOMEPAGE}</url>`,
    '  <categories><category>Development</category><category>Utility</category></categories>',
    `  <provides><binary>${LINUX_BIN}</binary></provides>`,
    `  <releases><release version="${debianVersion(version)}" date="${day}"/></releases>`,
    '</component>',
    '',
  ].join('\n'));
}

export function renderDebPostinst() {
  return toLF([
    '#!/bin/sh',
    'set -e',
    'if [ -f /opt/comedy-harness/chrome-sandbox ]; then',
    '  chown root:root /opt/comedy-harness/chrome-sandbox',
    '  chmod 4755 /opt/comedy-harness/chrome-sandbox',
    'fi',
    'if command -v update-desktop-database >/dev/null 2>&1; then',
    '  update-desktop-database -q /usr/share/applications || true',
    'fi',
    'if command -v gtk-update-icon-cache >/dev/null 2>&1; then',
    '  gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true',
    'fi',
    'exit 0',
    '',
  ].join('\n'));
}

export function renderDebPostrm() {
  return toLF([
    '#!/bin/sh',
    'set -e',
    'if command -v update-desktop-database >/dev/null 2>&1; then',
    '  update-desktop-database -q /usr/share/applications || true',
    'fi',
    'if command -v gtk-update-icon-cache >/dev/null 2>&1; then',
    '  gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true',
    'fi',
    'exit 0',
    '',
  ].join('\n'));
}

export function renderUserInstallSh({ version } = {}) {
  const ver = cleanVersion(version);
  return toLF([
    '#!/bin/sh',
    '# Per-user installer for Comedy Harness (no root required).',
    '# Installs into ~/.local/opt/comedy-harness, ~/.local/bin/comedy-harness,',
    '# ~/.local/share/applications/comedy-harness.desktop, and hicolor icons.',
    '#',
    '# Note on chrome-sandbox without root:',
    '#   On most Linux distros unprivileged user namespaces are allowed and Electron runs',
    '#   sandboxed without root. On Ubuntu 24.04+ (and other distros that restrict unprivileged',
    '#   user namespaces via AppArmor), Electron falls back to chrome-sandbox which needs root:4755.',
    '#   Because this per-user install does not ask for root, if launch fails with a SUID sandbox',
    '#   error you can either:',
    '#     1. Install the .deb package on Debian/Ubuntu (sets chrome-sandbox to root:4755), OR',
    '#     2. Run once: sudo chown root:root "$INSTALL_DIR/chrome-sandbox" && sudo chmod 4755 "$INSTALL_DIR/chrome-sandbox", OR',
    '#     3. Start with: comedy-harness --no-sandbox (less isolated, last resort).',
    'set -eu',
    '',
    'SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)',
    'PREFIX="${HOME}/.local"',
    'DATA_HOME="${XDG_DATA_HOME:-${HOME}/.local/share}"',
    'SILENT=0',
    '',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    --prefix) [ $# -ge 2 ] || { echo "Missing value for --prefix" >&2; exit 1; }; PREFIX="$2"; shift 2 ;;',
    '    --prefix=*) PREFIX="${1#--prefix=}"; shift ;;',
    '    -s|--silent|-y|--yes) SILENT=1; shift ;;',
    '    -h|--help)',
    `      echo "Comedy Harness ${ver} per-user installer (no root required)"`,
    '      echo "Usage: ./install.sh [--prefix <dir>] [--silent]"',
    '      echo "  --prefix <dir>  Base directory (default: ~/.local)"',
    '      echo "  --silent        Non-interactive install (fails if app is running in target folder)"',
    '      exit 0',
    '      ;;',
    '    *) echo "Unknown option: $1" >&2; exit 1 ;;',
    '  esac',
    'done',
    '',
    'case "$PREFIX" in',
    '  /*|[A-Za-z]:/*) ;;',
    '  *) PREFIX="$(pwd)/${PREFIX}" ;;',
    'esac',
    'PREFIX="${PREFIX%/}"',
    'INSTALL_DIR="${PREFIX}/opt/comedy-harness"',
    'BIN_DIR="${PREFIX}/bin"',
    'APP_DIR="${DATA_HOME}/applications"',
    'ICON_DIR="${DATA_HOME}/icons/hicolor/256x256/apps"',
    '',
    'if [ ! -x "${SCRIPT_DIR}/app/comedy-harness" ]; then',
    '  echo "Error: ${SCRIPT_DIR}/app/comedy-harness was not found. Run install.sh from the extracted archive." >&2',
    '  exit 1',
    'fi',
    '',
    '# On a desktop, the setup window (electron/setupmode.js) shows the checklist, the progress and the guides, and runs',
    '# this script again with --silent to put the files in place. When it cannot open (a sandbox that needs root, for one),',
    '# the install goes on here in the terminal.',
    'if [ "$SILENT" -eq 0 ] && [ -z "${CH_SETUP_CONSOLE:-}" ] && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then',
    '  ch_code=0',
    '  # CH_SETUP_PREFIX: the window installs where --prefix said, with this script again.',
    '  CH_SETUP_PREFIX="${PREFIX}" CH_SETUP_SH="${SCRIPT_DIR}/install.sh" "${SCRIPT_DIR}/app/comedy-harness" --setup || ch_code=$?',
    '  if [ "$ch_code" -eq 0 ]; then exit 0; fi',
    '  # 3: the window was closed before the files were in place.',
    '  if [ "$ch_code" -eq 3 ]; then echo "The setup was closed before Comedy Harness was installed, so nothing was installed."; exit 1; fi',
    '  echo "The setup window could not open; installing here instead."',
    'fi',
    '',
    '# Detect running instances from INSTALL_DIR only (never kill processes by name alone).',
    'find_running_pids() {',
    '  for p in /proc/[0-9]*; do',
    '    [ -r "${p}/exe" ] || continue',
    '    exe=$(readlink -f "${p}/exe" 2>/dev/null || true)',
    '    case "$exe" in',
    '      "${INSTALL_DIR}/"*) printf "%s " "${p#/proc/}" ;;',
    '    esac',
    '  done',
    '}',
    '',
    'while true; do',
    '  PIDS=$(find_running_pids)',
    '  [ -n "$PIDS" ] || break',
    '  if [ "$SILENT" -eq 1 ]; then',
    '    echo "Comedy Harness is currently running from ${INSTALL_DIR}. Close it first, then run install.sh again." >&2',
    '    exit 2',
    '  fi',
    '  printf "Comedy Harness is running from %s. Close it now? [Y]es / [R]etry / [C]ancel: " "$INSTALL_DIR"',
    '  read -r ANS || ANS="c"',
    '  case "$ANS" in',
    '    y|Y|yes|YES)',
    '      for pid in $PIDS; do kill "$pid" 2>/dev/null || true; done',
    '      sleep 2',
    '      for pid in $(find_running_pids); do kill -9 "$pid" 2>/dev/null || true; done',
    '      sleep 1',
    '      ;;',
    '    r|R|retry|RETRY) ;;',
    '    *) echo "Install cancelled."; exit 1 ;;',
    '  esac',
    'done',
    '',
    'mkdir -p "${PREFIX}/opt" "${BIN_DIR}" "${APP_DIR}" "${ICON_DIR}"',
    'STAGE_DIR="${PREFIX}/opt/.comedy-harness.new.$$"',
    'OLD_DIR="${PREFIX}/opt/.comedy-harness.old.$$"',
    'rm -rf "${STAGE_DIR}" "${OLD_DIR}"',
    'cp -a "${SCRIPT_DIR}/app" "${STAGE_DIR}"',
    'cp "${SCRIPT_DIR}/uninstall.sh" "${STAGE_DIR}/uninstall.sh"',
    'chmod 0755 "${STAGE_DIR}/comedy-harness" "${STAGE_DIR}/uninstall.sh"',
    '',
    'if [ -e "${INSTALL_DIR}" ]; then',
    '  mv "${INSTALL_DIR}" "${OLD_DIR}"',
    'fi',
    'if mv "${STAGE_DIR}" "${INSTALL_DIR}"; then',
    '  rm -rf "${OLD_DIR}"',
    'else',
    '  [ -e "${OLD_DIR}" ] && mv "${OLD_DIR}" "${INSTALL_DIR}" || true',
    '  rm -rf "${STAGE_DIR}"',
    '  echo "Failed to move Comedy Harness into ${INSTALL_DIR}." >&2',
    '  exit 1',
    'fi',
    '',
    'SAFE_EXEC=$(printf "%s" "${INSTALL_DIR}/comedy-harness" | sed \'s/[\\\\"$`]/\\\\&/g\')',
    'cat > "${BIN_DIR}/comedy-harness" <<EOF',
    '#!/bin/sh',
    'ulimit -Sc 0',
    'ulimit -Hc 0 2>/dev/null',
    'exec "${SAFE_EXEC}" "\\$@"',
    'EOF',
    'chmod 0755 "${BIN_DIR}/comedy-harness"',
    '',
    'if [ -f "${SCRIPT_DIR}/icon.png" ]; then',
    '  cp "${SCRIPT_DIR}/icon.png" "${ICON_DIR}/comedy-harness.png"',
    '  chmod 0644 "${ICON_DIR}/comedy-harness.png"',
    'fi',
    '',
    'cat > "${APP_DIR}/comedy-harness.desktop" <<EOF',
    '[Desktop Entry]',
    `Name=${PRODUCT_NAME}`,
    'Comment=Local AI agent harness for Ollama and cloud model providers',
    'GenericName=AI Agent Harness',
    'Exec="${BIN_DIR}/comedy-harness" %U',
    'Icon=comedy-harness',
    'Terminal=false',
    'Type=Application',
    'Categories=Development;Utility;',
    'MimeType=x-scheme-handler/comedy;',
    `StartupWMClass=${PRODUCT_NAME}`,
    'StartupNotify=true',
    'EOF',
    'chmod 0644 "${APP_DIR}/comedy-harness.desktop"',
    '',
    'if command -v update-desktop-database >/dev/null 2>&1; then',
    '  update-desktop-database -q "${APP_DIR}" || true',
    'fi',
    'if command -v gtk-update-icon-cache >/dev/null 2>&1; then',
    '  gtk-update-icon-cache -q -t -f "${DATA_HOME}/icons/hicolor" || true',
    'fi',
    '',
    `echo "Installed Comedy Harness ${ver} to \${INSTALL_DIR}."`,
    'echo "Launcher: ${BIN_DIR}/comedy-harness"',
    'echo "Uninstall: ${INSTALL_DIR}/uninstall.sh"',
    'case ":${PATH}:" in',
    '  *":${BIN_DIR}:"*) ;;',
    '  *) echo "Tip: add ${BIN_DIR} to your PATH to run \\"comedy-harness\\" from any terminal." ;;',
    'esac',
    'echo ""',
    'echo "Note about chrome-sandbox without root:"',
    'echo "  This per-user install does not require root, so chrome-sandbox is not setuid root."',
    'echo "  On distros that allow unprivileged user namespaces, Electron runs sandboxed as-is."',
    'echo "  On Ubuntu 24.04+ or distros that restrict user namespaces, if launch fails with a"',
    'echo "  sandbox error, use the .deb package instead, OR run once:"',
    'echo "    sudo chown root:root \\"${INSTALL_DIR}/chrome-sandbox\\" && sudo chmod 4755 \\"${INSTALL_DIR}/chrome-sandbox\\""',
    'echo "  (Last resort without sudo: comedy-harness --no-sandbox)"',
    '',
  ].join('\n'));
}

export function renderUserUninstallSh() {
  return toLF([
    '#!/bin/sh',
    '# Per-user uninstaller for Comedy Harness.',
    '# Removes ~/.local/opt/comedy-harness, launcher, .desktop file and icon.',
    '# Keeps chats and settings (~/.config/Comedy Harness) unless you answer YES interactively.',
    'set -eu',
    '',
    'PREFIX="${HOME}/.local"',
    'DATA_HOME="${XDG_DATA_HOME:-${HOME}/.local/share}"',
    'CONFIG_HOME="${XDG_CONFIG_HOME:-${HOME}/.config}"',
    'SILENT=0',
    '',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    --prefix) [ $# -ge 2 ] || { echo "Missing value for --prefix" >&2; exit 1; }; PREFIX="$2"; shift 2 ;;',
    '    --prefix=*) PREFIX="${1#--prefix=}"; shift ;;',
    '    -s|--silent|-y|--yes) SILENT=1; shift ;;',
    '    -h|--help)',
    '      echo "Usage: uninstall.sh [--prefix <dir>] [--silent]"',
    '      echo "  --prefix <dir>  Base directory used at install time (default: ~/.local)"',
    '      echo "  --silent        Uninstall silently (keeps chats and settings; fails if app is running)"',
    '      exit 0',
    '      ;;',
    '    *) echo "Unknown option: $1" >&2; exit 1 ;;',
    '  esac',
    'done',
    '',
    'case "$PREFIX" in',
    '  /*|[A-Za-z]:/*) ;;',
    '  *) PREFIX="$(pwd)/${PREFIX}" ;;',
    'esac',
    'PREFIX="${PREFIX%/}"',
    'INSTALL_DIR="${PREFIX}/opt/comedy-harness"',
    'BIN_FILE="${PREFIX}/bin/comedy-harness"',
    'DESKTOP_FILE="${DATA_HOME}/applications/comedy-harness.desktop"',
    'ICON_FILE="${DATA_HOME}/icons/hicolor/256x256/apps/comedy-harness.png"',
    'USER_DATA_DIR="${CONFIG_HOME}/Comedy Harness"',
    '',
    'find_running_pids() {',
    '  for p in /proc/[0-9]*; do',
    '    [ -r "${p}/exe" ] || continue',
    '    exe=$(readlink -f "${p}/exe" 2>/dev/null || true)',
    '    case "$exe" in',
    '      "${INSTALL_DIR}/"*) printf "%s " "${p#/proc/}" ;;',
    '    esac',
    '  done',
    '}',
    '',
    'while true; do',
    '  PIDS=$(find_running_pids)',
    '  [ -n "$PIDS" ] || break',
    '  if [ "$SILENT" -eq 1 ]; then',
    '    echo "Comedy Harness is currently running from ${INSTALL_DIR}. Close it first, then run uninstall.sh again." >&2',
    '    exit 2',
    '  fi',
    '  printf "Comedy Harness is running from %s. Close it now? [Y]es / [R]etry / [C]ancel: " "$INSTALL_DIR"',
    '  read -r ANS || ANS="c"',
    '  case "$ANS" in',
    '    y|Y|yes|YES)',
    '      for pid in $PIDS; do kill "$pid" 2>/dev/null || true; done',
    '      sleep 2',
    '      for pid in $(find_running_pids); do kill -9 "$pid" 2>/dev/null || true; done',
    '      sleep 1',
    '      ;;',
    '    r|R|retry|RETRY) ;;',
    '    *) echo "Uninstall cancelled."; exit 1 ;;',
    '  esac',
    'done',
    '',
    'cd /tmp || cd "${HOME}"',
    'rm -f "${BIN_FILE}" "${DESKTOP_FILE}" "${ICON_FILE}"',
    'rm -rf "${INSTALL_DIR}"',
    '',
    'if command -v update-desktop-database >/dev/null 2>&1; then',
    '  update-desktop-database -q "${DATA_HOME}/applications" || true',
    'fi',
    'if command -v gtk-update-icon-cache >/dev/null 2>&1; then',
    '  gtk-update-icon-cache -q -t -f "${DATA_HOME}/icons/hicolor" || true',
    'fi',
    '',
    'if [ "$SILENT" -eq 0 ] && [ -d "${USER_DATA_DIR}" ]; then',
    '  echo "Your chats and settings are in: ${USER_DATA_DIR}"',
    '  printf "Delete your chats and settings too? Type YES to delete, or press Enter to keep: "',
    '  read -r DEL_DATA || DEL_DATA=""',
    '  if [ "$DEL_DATA" = "YES" ] || [ "$DEL_DATA" = "yes" ]; then',
    '    rm -rf "${USER_DATA_DIR}"',
    '    echo "Chats and settings deleted."',
    '  else',
    '    echo "Chats and settings kept in ${USER_DATA_DIR}."',
    '  fi',
    'fi',
    '',
    'echo "Comedy Harness was uninstalled."',
    '',
  ].join('\n'));
}

export function renderTarReadme({ version } = {}) {
  const ver = cleanVersion(version);
  return toLF([
    `Comedy Harness ${ver} (Linux per-user archive)`,
    '',
    'Install (no root required):',
    '  Double-click "Comedy Harness Setup" (the setup window), or in a terminal: ./install.sh',
    '',
    'Installed locations:',
    '  ~/.local/opt/comedy-harness                         Application files',
    '  ~/.local/bin/comedy-harness                         Launcher (disables core dumps)',
    '  ~/.local/share/applications/comedy-harness.desktop  Application menu entry',
    '  ~/.local/share/icons/hicolor/256x256/apps/          Icon',
    '',
    'Uninstall:',
    '  ~/.local/opt/comedy-harness/uninstall.sh',
    '  (Keeps chats and settings in ~/.config/Comedy Harness unless you answer YES.)',
    '',
    'chrome-sandbox without root:',
    '  On distros that allow unprivileged user namespaces, Electron runs sandboxed as-is.',
    '  On Ubuntu 24.04+ or distros that restrict user namespaces via AppArmor, Electron needs',
    '  chrome-sandbox to be owned by root:root with mode 4755. Either install the .deb package',
    '  on Debian/Ubuntu, run:',
    '    sudo chown root:root ~/.local/opt/comedy-harness/chrome-sandbox && sudo chmod 4755 ~/.local/opt/comedy-harness/chrome-sandbox',
    '  or launch with --no-sandbox as a last resort.',
    '',
  ].join('\n'));
}

function hasTool(cmd) {
  const r = spawnSync('which', [cmd], { stdio: 'ignore' });
  return r.status === 0;
}

export function buildLinuxInstallers({
  appDir = DEFAULT_LINUX_APP_DIR,
  outDir = path.join(REPO_ROOT, 'dist'),
  version = '',
  arch = 'x64',
  only = 'all',
  iconPath = DEFAULT_ICON_PATH,
  root = REPO_ROOT,
} = {}) {
  if (process.platform !== 'linux') {
    throw new Error(`Linux installers (.deb and .tar.gz) require Linux tools (dpkg-deb and tar) and should be built on Linux (this machine is ${process.platform}). Run "npm run installer:linux" on Linux or in the Linux CI job.\n${APPIMAGE_NOTICE}`);
  }
  const resolvedApp = path.resolve(appDir);
  if (!fs.existsSync(resolvedApp) || !fs.statSync(resolvedApp).isDirectory()) {
    throw new Error(`Packaged Linux app folder not found: ${resolvedApp}. Run "npm run package:linux" first or pass --app <dir>.`);
  }
  if (!fs.existsSync(path.join(resolvedApp, LINUX_BIN))) {
    throw new Error(`Expected executable "${LINUX_BIN}" inside ${resolvedApp}. Pass the already-packaged Linux app folder with --app <dir>.`);
  }
  // A new Electron can bring new files. Without their names in the list, the setup, Update now and the uninstaller would
  // take an installed copy for a folder that also holds files of yours.
  const extra = unknownFiles(fs.readdirSync(resolvedApp), false);
  if (extra.length) throw new Error(`The packaged app has files that lib/setup/appfiles.js doesn't list: ${extra.join(', ')}. Add them to APP_FILES.`);
  const resolvedIcon = path.resolve(iconPath);
  if (!fs.existsSync(resolvedIcon)) {
    throw new Error(`App icon not found at ${resolvedIcon}.`);
  }

  const ver = resolveVersion({ root, versionOverride: version });
  const resolvedOut = path.resolve(outDir);
  fs.mkdirSync(resolvedOut, { recursive: true });
  const built = [];

  const wantDeb = only === 'all' || only === 'deb';
  const wantTar = only === 'all' || only === 'tar';
  if (!wantDeb && !wantTar) {
    throw new Error(`Unknown --only value "${only}". Expected all, deb, or tar.`);
  }

  // 1. Debian/Ubuntu .deb via dpkg-deb
  if (wantDeb) {
    if (!hasTool('dpkg-deb')) {
      const msg = 'dpkg-deb was not found (available by default on Debian/Ubuntu); skipping .deb build.';
      if (only === 'deb') throw new Error(msg);
      console.warn(msg);
    } else {
      const debOut = path.join(resolvedOut, debFilename(ver, arch));
      const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-deb-'));
      try {
        const pkgDir = path.join(stageDir, 'pkg');
        const optDir = path.join(pkgDir, 'opt', PKG_NAME);
        const binDir = path.join(pkgDir, 'usr', 'bin');
        const appsDir = path.join(pkgDir, 'usr', 'share', 'applications');
        const iconsDir = path.join(pkgDir, 'usr', 'share', 'icons', 'hicolor', '256x256', 'apps');
        const debianDir = path.join(pkgDir, 'DEBIAN');
        for (const d of [path.dirname(optDir), binDir, appsDir, iconsDir, debianDir]) {
          fs.mkdirSync(d, { recursive: true });
        }
        execFileSync('cp', ['-a', resolvedApp, optDir], { stdio: 'inherit' });
        fs.chmodSync(path.join(optDir, LINUX_BIN), 0o755);

        const launcherPath = path.join(binDir, LINUX_BIN);
        fs.writeFileSync(launcherPath, renderLauncher('/opt/comedy-harness/comedy-harness'), 'utf8');
        fs.chmodSync(launcherPath, 0o755);

        const desktopPath = path.join(appsDir, `${PKG_NAME}.desktop`);
        fs.writeFileSync(desktopPath, renderDesktopFile(), 'utf8');
        fs.chmodSync(desktopPath, 0o644);

        const destIcon = path.join(iconsDir, `${PKG_NAME}.png`);
        fs.copyFileSync(resolvedIcon, destIcon);
        fs.chmodSync(destIcon, 0o644);

        const metaDir = path.join(pkgDir, 'usr', 'share', 'metainfo');
        fs.mkdirSync(metaDir, { recursive: true });
        const metaPath = path.join(metaDir, `${METAINFO_ID}.metainfo.xml`);
        fs.writeFileSync(metaPath, renderMetainfo({ version: ver }), 'utf8');
        fs.chmodSync(metaPath, 0o644);

        const sizeKb = Math.max(1, Math.round(dirSizeBytes(pkgDir) / 1024));
        fs.writeFileSync(path.join(debianDir, 'control'), renderDebControl({ version: ver, arch, installedSizeKb: sizeKb }), 'utf8');
        fs.chmodSync(path.join(debianDir, 'control'), 0o644);

        const postinstPath = path.join(debianDir, 'postinst');
        fs.writeFileSync(postinstPath, renderDebPostinst(), 'utf8');
        fs.chmodSync(postinstPath, 0o755);

        const postrmPath = path.join(debianDir, 'postrm');
        fs.writeFileSync(postrmPath, renderDebPostrm(), 'utf8');
        fs.chmodSync(postrmPath, 0o755);

        if (fs.existsSync(debOut)) fs.rmSync(debOut, { force: true });
        const helpOut = spawnSync('dpkg-deb', ['--help'], { encoding: 'utf8' }).stdout || '';
        const debArgs = helpOut.includes('--root-owner-group')
          ? ['--root-owner-group', '--build', pkgDir, debOut]
          : ['--build', pkgDir, debOut];
        execFileSync('dpkg-deb', debArgs, { stdio: 'inherit' });
        if (!fs.existsSync(debOut)) throw new Error(`dpkg-deb finished without creating ${debOut}.`);
        built.push({ kind: 'deb', outPath: debOut, version: ver, size: fs.statSync(debOut).size });
      } finally {
        fs.rmSync(stageDir, { recursive: true, force: true });
      }
    }
  }

  // 2. Per-user .tar.gz with install.sh / uninstall.sh
  if (wantTar) {
    const tarName = tarFilename(ver, arch);
    const tarOut = path.join(resolvedOut, tarName);
    const topFolder = tarName.replace(/\.tar\.gz$/, '');
    const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'comedy-tar-'));
    try {
      const rootFolder = path.join(stageDir, topFolder);
      fs.mkdirSync(rootFolder, { recursive: true });
      execFileSync('cp', ['-a', resolvedApp, path.join(rootFolder, 'app')], { stdio: 'inherit' });
      fs.chmodSync(path.join(rootFolder, 'app', LINUX_BIN), 0o755);
      fs.copyFileSync(resolvedIcon, path.join(rootFolder, 'icon.png'));
      fs.chmodSync(path.join(rootFolder, 'icon.png'), 0o644);

      const installPath = path.join(rootFolder, 'install.sh');
      fs.writeFileSync(installPath, renderUserInstallSh({ version: ver }), 'utf8');
      fs.chmodSync(installPath, 0o755);

      const uninstallPath = path.join(rootFolder, 'uninstall.sh');
      fs.writeFileSync(uninstallPath, renderUserUninstallSh(), 'utf8');
      fs.chmodSync(uninstallPath, 0o755);

      fs.writeFileSync(path.join(rootFolder, 'README.txt'), renderTarReadme({ version: ver }), 'utf8');
      fs.chmodSync(path.join(rootFolder, 'README.txt'), 0o644);
      // What to double-click: the app itself, which started from inside this archive opens the setup window
      // (electron/main.js), so nobody has to run install.sh in a terminal.
      fs.symlinkSync(path.join('app', LINUX_BIN), path.join(rootFolder, SETUP_LINK));

      if (fs.existsSync(tarOut)) fs.rmSync(tarOut, { force: true });
      execFileSync('tar', ['-czf', tarOut, '-C', stageDir, topFolder], { stdio: 'inherit' });
      if (!fs.existsSync(tarOut)) throw new Error(`tar finished without creating ${tarOut}.`);
      built.push({ kind: 'tar.gz', outPath: tarOut, version: ver, size: fs.statSync(tarOut).size });
    } finally {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }

  return built;
}

function main() {
  const opts = parseInstallerArgs(process.argv.slice(2), { app: DEFAULT_LINUX_APP_DIR, arch: 'x64' });
  if (opts.help) {
    console.log([
      'Build Linux installers (.deb with dpkg-deb and per-user .tar.gz with install.sh/uninstall.sh; no downloads).',
      'Usage: node scripts/installer/linux.mjs [--app <dir>] [--out <dir>] [--arch x64|arm64] [--only all|deb|tar] [--version <ver>]',
      `  --app <dir>      Already-packaged Linux app folder (default: ${DEFAULT_LINUX_APP_DIR})`,
      `  --out <dir>      Output folder (default: ${path.join(REPO_ROOT, 'dist')})`,
      '  --arch <arch>    x64 or arm64 (default: x64)',
      '  --only <kind>    all, deb, or tar (default: all)',
      '  --version <ver>  Override version string (default: build/version.json or package.json)',
      '',
      APPIMAGE_NOTICE,
    ].join('\n'));
    return;
  }
  if (process.platform === 'linux') console.log(APPIMAGE_NOTICE);
  const t0 = Date.now();
  const results = buildLinuxInstallers({
    appDir: opts.app,
    outDir: opts.out,
    version: opts.version,
    arch: opts.arch || 'x64',
    only: opts.only || 'all',
  });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  for (const r of results) {
    console.log(`Built Linux ${r.kind} installer: ${r.outPath} (${formatBytes(r.size)}, ${secs}s)`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(e.message || e); process.exit(1); }
}
