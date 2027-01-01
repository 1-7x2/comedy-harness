// A real Windows terminal without a window, for checks (scripts/checks/fixtures/terminal.mjs compiles it with the compiler Windows brings along):
// terminal.exe <columns> <rows>, the command line in CONPTY_CMD. What comes in on stdin is typed; what the program draws goes to stdout.
using System; using System.IO; using System.Runtime.InteropServices; using System.Text; using System.Threading; using Microsoft.Win32.SafeHandles;
static class P {
  [StructLayout(LayoutKind.Sequential)] struct COORD { public short X; public short Y; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct STARTUPINFO { public int cb; public string lpReserved; public string lpDesktop; public string lpTitle; public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags; public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct STARTUPINFOEX { public STARTUPINFO StartupInfo; public IntPtr lpAttributeList; }
  [StructLayout(LayoutKind.Sequential)] struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
  [DllImport("kernel32.dll", SetLastError = true)] static extern int CreatePseudoConsole(COORD size, SafeFileHandle hInput, SafeFileHandle hOutput, uint dwFlags, out IntPtr phPC);
  [DllImport("kernel32.dll", SetLastError = true)] static extern int ResizePseudoConsole(IntPtr hPC, COORD size);
  [DllImport("kernel32.dll")] static extern void ClosePseudoConsole(IntPtr hPC);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool CreatePipe(out SafeFileHandle hRead, out SafeFileHandle hWrite, IntPtr attr, int size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr cb, IntPtr prev, IntPtr ret);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string dir, ref STARTUPINFOEX si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms); [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h, uint code);
  static int Main(string[] a) {
    SafeFileHandle inR, inW, outR, outW; CreatePipe(out inR, out inW, IntPtr.Zero, 0); CreatePipe(out outR, out outW, IntPtr.Zero, 0);
    IntPtr pc; COORD size = new COORD { X = short.Parse(a[0]), Y = short.Parse(a[1]) }; int hr = CreatePseudoConsole(size, inR, outW, 0, out pc); if (hr != 0) { Console.Error.WriteLine("CreatePseudoConsole " + hr); return 1; }
    IntPtr len = IntPtr.Zero; InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref len); STARTUPINFOEX si = new STARTUPINFOEX(); si.StartupInfo.cb = Marshal.SizeOf(typeof(STARTUPINFOEX)); si.StartupInfo.dwFlags = 0x100; si.lpAttributeList = Marshal.AllocHGlobal(len); InitializeProcThreadAttributeList(si.lpAttributeList, 1, 0, ref len);
    UpdateProcThreadAttribute(si.lpAttributeList, 0, (IntPtr)0x00020016, pc, (IntPtr)IntPtr.Size, IntPtr.Zero, IntPtr.Zero); PROCESS_INFORMATION pi; string cmd = Environment.GetEnvironmentVariable("CONPTY_CMD");
    if (!CreateProcess(null, new StringBuilder(cmd), IntPtr.Zero, IntPtr.Zero, false, 0x00080000, IntPtr.Zero, null, ref si, out pi)) { Console.Error.WriteLine("CreateProcess " + Marshal.GetLastWin32Error()); return 2; }
    inR.Dispose(); outW.Dispose(); Stream stdout = Console.OpenStandardOutput(); Stream stdin = Console.OpenStandardInput(); FileStream r = new FileStream(outR, FileAccess.Read, 4096, false); FileStream w = new FileStream(inW, FileAccess.Write, 1, false);
    Thread t1 = new Thread(() => { byte[] b = new byte[65536]; try { int n; while ((n = r.Read(b, 0, b.Length)) > 0) { stdout.Write(b, 0, n); stdout.Flush(); } } catch { } }); t1.IsBackground = true; t1.Start();
    Thread t2 = new Thread(() => { byte[] b = new byte[65536]; try { int n; while ((n = stdin.Read(b, 0, b.Length)) > 0) { string s = Encoding.UTF8.GetString(b, 0, n); if (s.StartsWith("\0resize ")) { string[] p = s.Split(' '); ResizePseudoConsole(pc, new COORD { X = short.Parse(p[1]), Y = short.Parse(p[2]) }); continue; } w.Write(b, 0, n); w.Flush(); } } catch { } TerminateProcess(pi.hProcess, 9); }); t2.IsBackground = true; t2.Start();
    WaitForSingleObject(pi.hProcess, 0xFFFFFFFF); Thread.Sleep(200); ClosePseudoConsole(pc); t1.Join(1500); return 0;
  }
}
