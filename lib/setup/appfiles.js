// What an installed copy of the desktop app is made of: its program, the files electron-packager puts next to it, and
// the uninstaller the installers add. The setup window, the uninstaller and the Windows installer share this list, so
// they agree on which folder is wholly the app's (it may be replaced or deleted) and which also holds things of yours.
// Node built-ins only: scripts/installer/windows.mjs imports it when it builds the setup.

// The program. comedy-harness is the Linux one: on Windows a file or folder of that name is yours (a copy of the source).
export const appPrograms = (win = process.platform === 'win32') => (win ? ['Comedy Harness.exe'] : ['Comedy Harness.exe', 'comedy-harness']);

// Everything else, by exact name (on Windows without regard to case).
export const APP_FILES = ['resources', 'locales', 'swiftshader', 'LICENSE', 'LICENSES.chromium.html', 'version',
  'vk_swiftshader_icd.json', 'chrome-sandbox', 'chrome_crashpad_handler', 'icudtl.dat', 'snapshot_blob.bin', 'v8_context_snapshot.bin', 'resources.pak',
  'chrome_100_percent.pak', 'chrome_200_percent.pak', 'd3dcompiler_47.dll', 'dxcompiler.dll', 'dxil.dll', 'electron_wer.dll', 'ffmpeg.dll', 'libEGL.dll',
  'libGLESv2.dll', 'vk_swiftshader.dll', 'vulkan-1.dll', 'libffmpeg.so', 'libvk_swiftshader.so', 'libvulkan.so.1', 'libEGL.so', 'libGLESv2.so',
  'uninstall.cmd', 'uninstall.sh'];
