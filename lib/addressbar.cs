// Windows: takes a Chromium-based browser to its own extensions page (lib/extensionspage.js builds and starts this).
//
// A browser doesn't open chrome://extensions when a program hands it over: it shows a new tab instead. So the browser is
// started with an empty tab (about:blank), and this program writes the address into that tab's address bar and sends
// Enter to that window. It goes through UI Automation, the way screen readers do it. Opera doesn't take a whole text that
// way, so it gets the letters one by one, sent to that window, too. No key is pressed: whatever the user types meanwhile
// goes where they type it, and no tab but the empty one is ever changed.
//
// addressbar.exe <the browser's folder> <address> <milliseconds> <milliseconds for its start>: says "shown" and ends with 0, or says why not
// and ends with 1. The first time counts from the browser's first window. Until there is one it waits up to the second time, as long as a program
// of that browser runs: the first start on a slow PC took 40 seconds.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

static class AddressBar
{
    const string Empty = "about:blank";
    delegate bool EachWindow(IntPtr win, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow each, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr win);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr win, out int pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr win, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr win, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr win, uint msg, IntPtr w, IntPtr l);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetLongPathName(string path, StringBuilder s, int n);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder s, ref int n);

    static int Main(string[] a)
    {
        string folder = Full(Path.GetFullPath(a[0])).TrimEnd('\\') + "\\"; string page = a[1]; int ms = int.Parse(a[2]); int start = a.Length > 3 ? int.Parse(a[3]) : 0;
        var time = Stopwatch.StartNew(); var all = Stopwatch.StartNew(); string why = "no window with the empty tab";
        while (time.ElapsedMilliseconds < ms)
        {
            List<IntPtr> wins = WindowsOf(folder);
            if (wins.Count == 0 && all.ElapsedMilliseconds < start && Runs(folder)) { Thread.Sleep(150); time.Restart(); continue; } // it is still starting
            foreach (IntPtr win in wins) // the one in front comes first
            {
                // A browser that calls its empty tab something else is known by its address bar, looked at when no title says so.
                bool named = Title(win).Contains(Empty);
                if (!named && time.ElapsedMilliseconds < 3000) continue;
                try
                {
                    AutomationElement bar = BarOf(win, page, named);
                    if (bar == null) { if (named) why = "no address bar"; continue; }
                    if (Go(win, bar, page)) { Console.WriteLine("shown"); return 0; }
                    why = "the browser didn't take it";
                }
                catch (Exception e) { why = e.GetType().Name; } // the window changed meanwhile: looked at again
            }
            Thread.Sleep(100);
        }
        Console.WriteLine(why);
        return 1;
    }

    static List<IntPtr> WindowsOf(string folder)
    {
        var found = new List<IntPtr>();
        EnumWindows((win, l) =>
        {
            var cls = new StringBuilder(64); GetClassName(win, cls, 64);
            if (cls.ToString().StartsWith("Chrome_WidgetWin_") && IsWindowVisible(win) && Title(win).Length > 0 && ProgramOf(win).StartsWith(folder, StringComparison.OrdinalIgnoreCase)) found.Add(win);
            return true;
        }, IntPtr.Zero);
        return found;
    }

    // A name in Windows' short form (C:\Users\RUNNER~1\...) in full. The folder can come that way, and a program too: Windows names it exactly as it
    // was started, so one and the same browser has two names. Both are compared in full.
    static string Full(string p) { var s = new StringBuilder(1024); int n = GetLongPathName(p, s, 1024); return n > 0 && n < 1024 ? s.ToString() : p; }

    // Whether a program of this browser runs, with or without a window.
    static bool Runs(string folder)
    {
        if (!Directory.Exists(folder)) return false;
        foreach (string exe in Directory.GetFiles(folder, "*.exe"))
            foreach (Process p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(exe)))
                using (p) if (FileOf(p.Id).StartsWith(folder, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    static string Title(IntPtr win) { var s = new StringBuilder(512); GetWindowText(win, s, 512); return s.ToString(); }

    static string ProgramOf(IntPtr win) { int pid; GetWindowThreadProcessId(win, out pid); return FileOf(pid); }
    static string FileOf(int pid)
    {
        IntPtr h = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if (h == IntPtr.Zero) return "";
        try { var s = new StringBuilder(1024); int n = 1024; return QueryFullProcessImageName(h, 0, s, ref n) ? Full(s.ToString()) : ""; }
        finally { CloseHandle(h); }
    }

    // The address bar of the empty tab: it says about:blank (or the page already, after an Enter that wasn't taken). One that
    // shows nothing for an empty tab counts when the window's title says the tab is empty and the bar has the cursor.
    static AutomationElement BarOf(IntPtr win, string page, bool named)
    {
        AutomationElement blank = null;
        var edits = AutomationElement.FromHandle(win).FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit));
        foreach (AutomationElement e in edits)
        {
            object p; if (!e.TryGetCurrentPattern(ValuePattern.Pattern, out p)) continue;
            string v = ((ValuePattern)p).Current.Value;
            if (v == Empty || (named && v == page)) return e;
            if (named && blank == null && v.Length == 0 && e.Current.HasKeyboardFocus) blank = e;
        }
        return blank;
    }

    // Empties the bar and writes the address into it. Delete at the end: the rest that the bar adds by itself, like the
    // /shortcuts of a page that was open before.
    // Each step waits for the one before: Chromium takes letters that already wait along with a key, and they are lost.
    static void Letters(IntPtr win, ValuePattern text, string page)
    {
        int old = text.Current.Value.Length;
        Key(win, 0x23, 0x4F); // End
        for (int i = 0; i < old; i++) Key(win, 8, 0x0E); // Backspace
        if (!Until(text, v => v.Length == 0)) return;
        foreach (char c in page) PostMessage(win, 0x102, (IntPtr)c, (IntPtr)1); // WM_CHAR
        if (!Until(text, v => v.StartsWith(page))) return;
        Key(win, 0x2E, 0x53);
        Until(text, v => v == page);
        Thread.Sleep(50);
    }
    static bool Until(ValuePattern text, Func<string, bool> ok)
    {
        for (int i = 0; i < 40; i++) { if (ok(text.Current.Value)) return true; Thread.Sleep(25); }
        return false;
    }

    // WM_KEYDOWN and WM_KEYUP, to this window only.
    static void Key(IntPtr win, int key, int scan)
    {
        PostMessage(win, 0x100, (IntPtr)key, (IntPtr)(1 | scan << 16));
        PostMessage(win, 0x101, (IntPtr)key, unchecked((IntPtr)(int)(0xC0000001 | (uint)scan << 16)));
    }

    static bool Go(IntPtr win, AutomationElement bar, string page)
    {
        var text = (ValuePattern)bar.GetCurrentPattern(ValuePattern.Pattern);
        string was = Title(win);
        if (!bar.Current.HasKeyboardFocus) { bar.SetFocus(); Thread.Sleep(50); } // Enter goes to what has the cursor in that window
        try { text.SetValue(page); Thread.Sleep(50); } catch (COMException) { } // (Opera: E_FAIL)
        if (text.Current.Value != page && bar.Current.HasKeyboardFocus && Title(win) == was) Letters(win, text, page);
        if (text.Current.Value != page || Title(win) != was) return false; // the user went to another tab: nothing is sent
        Key(win, 13, 0x1C); // Enter
        for (int i = 0; i < 40; i++) { Thread.Sleep(50); string now = Title(win); if (now != was && !now.Contains(Empty)) return true; }
        return false;
    }
}
