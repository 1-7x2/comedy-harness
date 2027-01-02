// A browser that is slow to start, played for extensions-page.test.mjs, on a desktop of its own: nobody sees a window, and the real one isn't touched.
//   slowbrowser.exe on <a copy of this file, as the browser> <milliseconds until its window, or "never"> <program> <arguments…>
//     makes the desktop, starts the browser and the program there, and ends with the program's answer. What the program writes goes to stdout.
//   slowbrowser.exe <milliseconds>: the browser. Its window has an address bar with about:blank; after Enter the title is the address.
using System; using System.Diagnostics; using System.Runtime.InteropServices; using System.Text; using System.Threading;
static class Slow
{
    delegate IntPtr Proc(IntPtr w, uint m, IntPtr a, IntPtr b);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct WNDCLASS { public uint style; public Proc proc; public int ce, we; public IntPtr inst, icon, cur, back; public string menu, name; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr w; public uint m; public IntPtr a, b; public uint t; public int x, y; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SI { public int cb; public string r, desktop, title; public int x, y, xs, ys, xc, yc, fill, flags; public short show, r2; public IntPtr r3, input, output, error; }
    [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr process, thread; public int pid, tid; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern ushort RegisterClass(ref WNDCLASS c);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateWindowEx(int ex, string cls, string title, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DefWindowProc(IntPtr w, uint m, IntPtr a, IntPtr b);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr w, uint a, uint b); [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr DispatchMessage(ref MSG m);
    [DllImport("user32.dll")] static extern IntPtr SetFocus(IntPtr w); [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SetWindowText(IntPtr w, string s);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string name, IntPtr dev, IntPtr mode, int flags, uint access, IntPtr sa);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string dir, ref SI si, out PI pi);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms); [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int code); [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h, uint code); [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int n);

    static IntPtr bar; static Proc keep;
    static int Main(string[] a)
    {
        if (a[0] != "on") return Browser(int.Parse(a[0]));
        string desk = "comedy-check-" + Process.GetCurrentProcess().Id; IntPtr d = CreateDesktop(desk, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero); if (d == IntPtr.Zero) { Console.WriteLine("no desktop " + Marshal.GetLastWin32Error()); return 9; }
        IntPtr browser = a[2] == "never" ? IntPtr.Zero : Start(desk, "\"" + a[1] + "\" " + a[2]); string line = "";
        for (int i = 3; i < a.Length; i++) line += (i > 3 ? " " : "") + "\"" + a[i].TrimEnd('\\') + "\"";
        IntPtr p = Start(desk, line); WaitForSingleObject(p, 60000); int code; GetExitCodeProcess(p, out code); if (browser != IntPtr.Zero) TerminateProcess(browser, 0); return code;
    }
    static IntPtr Start(string desk, string line)
    {
        var si = new SI(); si.cb = Marshal.SizeOf(typeof(SI)); si.desktop = desk; si.flags = 0x100; si.input = GetStdHandle(-10); si.output = GetStdHandle(-11); si.error = GetStdHandle(-12); PI pi;
        if (!CreateProcess(null, new StringBuilder(line), IntPtr.Zero, IntPtr.Zero, true, 0x08000000, IntPtr.Zero, null, ref si, out pi)) { Console.WriteLine("not started " + Marshal.GetLastWin32Error()); Environment.Exit(8); } return pi.process;
    }
    static int Browser(int ms)
    {
        Thread.Sleep(ms); keep = On; var c = new WNDCLASS { proc = keep, name = "Chrome_WidgetWin_1" }; RegisterClass(ref c);
        IntPtr w = CreateWindowEx(0, "Chrome_WidgetWin_1", "about:blank - Slow", 0x10CF0000, 10, 10, 500, 300, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        bar = CreateWindowEx(0, "EDIT", "about:blank", 0x50000080, 5, 5, 400, 24, w, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero); SetForegroundWindow(w); SetFocus(bar);
        MSG m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessage(ref m); } return 0;
    }
    static IntPtr On(IntPtr w, uint m, IntPtr a, IntPtr b)
    {
        if (m == 0x100 && (int)a == 13) { var s = new StringBuilder(300); GetWindowText(bar, s, 300); SetWindowText(w, "Extensions " + s); }
        return DefWindowProc(w, m, a, b);
    }
}
