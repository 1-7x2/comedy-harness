// Comedy Harness native Windows Computer Use helper.
// Speaks newline-delimited UTF-8 JSON on stdin/stdout; all coordinates are physical desktop pixels.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;

namespace ComedyComputer
{
    public static class Program
    {
        private static readonly object WriteLock = new object();
        private static readonly object QueueLock = new object();
        private static readonly Queue<CommandRequest> CommandQueue = new Queue<CommandRequest>();
        private static StreamWriter _stdout;
        private static JavaScriptSerializer _writerJson;
        private static string _dpiAwareness = "unaware";
        private static bool _selfElevated;
        private static int _selfPid;
        private static volatile bool _shuttingDown;

        private sealed class CommandRequest
        {
            public object Id;
            public string Cmd;
            public Dictionary<string, object> Args;
        }

        public static int Main(string[] args)
        {
            // DPI awareness must be set before any Win32/GDI/UIA call so all coordinates are physical pixels.
            _dpiAwareness = InitDpiAwareness();
            _selfPid = Process.GetCurrentProcess().Id;
            _selfElevated = Win32.IsProcessElevated((uint)_selfPid);

            UTF8Encoding utf8NoBom = new UTF8Encoding(false);
            StreamReader stdin = new StreamReader(Console.OpenStandardInput(), utf8NoBom, false, 65536);
            _stdout = new StreamWriter(Console.OpenStandardOutput(), utf8NoBom, 65536);
            _stdout.AutoFlush = true;

            _writerJson = CreateSerializer();

            Overlay.Start(Emit);

            Thread worker = new Thread(WorkerLoop);
            worker.IsBackground = true;
            worker.Name = "CommandWorker";
            worker.Start();

            JavaScriptSerializer readerJson = CreateSerializer();
            try
            {
                string line;
                while ((line = stdin.ReadLine()) != null)
                {
                    if (line.Length == 0) continue;
                    line = line.Trim();
                    if (line.Length == 0) continue;

                    Dictionary<string, object> msg;
                    try
                    {
                        msg = readerJson.Deserialize<Dictionary<string, object>>(line);
                    }
                    catch (Exception ex)
                    {
                        WriteError(null, "Invalid JSON: " + ex.Message);
                        continue;
                    }

                    if (msg == null)
                    {
                        WriteError(null, "Expected a JSON object");
                        continue;
                    }

                    object id = null;
                    msg.TryGetValue("id", out id);
                    string cmd = Args.GetString(msg, "cmd", "");

                    // Handle quit directly on the stdin thread so a slow UIA call can never block shutdown.
                    if (cmd == "quit")
                    {
                        _shuttingDown = true;
                        WriteOk(id, null);
                        Shutdown();
                        return 0;
                    }

                    CommandRequest req = new CommandRequest();
                    req.Id = id;
                    req.Cmd = cmd;
                    req.Args = msg;

                    lock (QueueLock)
                    {
                        CommandQueue.Enqueue(req);
                        Monitor.Pulse(QueueLock);
                    }
                }
            }
            catch
            {
                // Parent pipe closed or errored; fall through to clean shutdown.
            }

            _shuttingDown = true;
            Shutdown();
            return 0;
        }

        private static void Shutdown()
        {
            try { InputWatcher.Stop(); } catch { }
            try { Overlay.Stop(); } catch { }
            lock (WriteLock)
            {
                try { if (_stdout != null) _stdout.Flush(); } catch { }
            }
            // Terminate immediately so a blocked UIA COM call on a background thread cannot leave an orphan.
            Environment.Exit(0);
        }

        private static void WorkerLoop()
        {
            while (!_shuttingDown)
            {
                CommandRequest req = null;
                lock (QueueLock)
                {
                    while (CommandQueue.Count == 0 && !_shuttingDown)
                    {
                        Monitor.Wait(QueueLock);
                    }
                    if (_shuttingDown) return;
                    req = CommandQueue.Dequeue();
                }

                try
                {
                    Dictionary<string, object> result = Dispatch(req.Cmd, req.Args);
                    WriteOk(req.Id, result);
                }
                catch (Exception ex)
                {
                    WriteError(req.Id, ex.Message);
                }
            }
        }

        private static Dictionary<string, object> Dispatch(string cmd, Dictionary<string, object> args)
        {
            if (string.IsNullOrEmpty(cmd))
            {
                throw new Exception("Missing command name");
            }

            if (cmd.StartsWith("overlay_", StringComparison.Ordinal))
            {
                return Overlay.Handle(cmd, args);
            }

            switch (cmd)
            {
                case "hello":
                    return HandleHello();
                case "ping":
                    return new Dictionary<string, object>();
                case "screens":
                    return ScreenOps.GetScreensResponse();
                case "capture":
                    return CaptureOps.Capture(args);
                case "windows":
                    return WindowOps.ListWindows(Args.GetBool(args, "all", false));
                case "foreground":
                    return WindowOps.GetForeground();
                case "window":
                    return WindowOps.OperateWindow(args);
                case "cursor":
                    return InputOps.GetCursor();
                case "mouse":
                    return InputOps.Mouse(args);
                case "key":
                    return InputOps.Key(args);
                case "type":
                    return InputOps.TypeText(args);
                case "element_tree":
                    return UiaOps.ElementTree(args);
                case "element":
                    return UiaOps.ElementAction(args);
                case "element_at":
                    return UiaOps.ElementAt(args);
                case "focused_element":
                    return UiaOps.FocusedElement();
                case "find":
                    return UiaOps.FindElements(args);
                case "watch":
                    return InputWatcher.Handle(args);
                default:
                    throw new Exception("Unknown command: " + cmd);
            }
        }

        private static Dictionary<string, object> HandleHello()
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["version"] = "1";
            res["pid"] = _selfPid;
            res["dpiAwareness"] = _dpiAwareness;
            res["osVersion"] = Win32.GetOsVersionString();
            return res;
        }

        public static void Emit(Dictionary<string, object> evt)
        {
            if (evt == null) return;
            WriteLine(evt);
        }

        public static bool SelfElevated
        {
            get { return _selfElevated; }
        }

        public static int SelfPid
        {
            get { return _selfPid; }
        }

        private static void WriteOk(object id, Dictionary<string, object> fields)
        {
            Dictionary<string, object> msg = new Dictionary<string, object>();
            if (id != null) msg["id"] = id;
            msg["ok"] = true;
            if (fields != null)
            {
                foreach (KeyValuePair<string, object> kv in fields)
                {
                    if (kv.Key == "id" || kv.Key == "ok") continue;
                    msg[kv.Key] = kv.Value;
                }
            }
            WriteLine(msg);
        }

        private static void WriteError(object id, string error)
        {
            Dictionary<string, object> msg = new Dictionary<string, object>();
            if (id != null) msg["id"] = id;
            msg["ok"] = false;
            msg["error"] = string.IsNullOrEmpty(error) ? "Unknown error" : error;
            WriteLine(msg);
        }

        private static void WriteLine(Dictionary<string, object> obj)
        {
            lock (WriteLock)
            {
                if (_stdout == null) return;
                try
                {
                    string json = _writerJson.Serialize(obj);
                    _stdout.WriteLine(json);
                    _stdout.Flush();
                }
                catch
                {
                    // Pipe closed.
                }
            }
        }

        internal static JavaScriptSerializer CreateSerializer()
        {
            JavaScriptSerializer js = new JavaScriptSerializer();
            js.MaxJsonLength = int.MaxValue;
            js.RecursionLimit = 256;
            return js;
        }

        private static string InitDpiAwareness()
        {
            try
            {
                // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = (DPI_AWARENESS_CONTEXT)-4
                if (Win32.SetProcessDpiAwarenessContext(new IntPtr(-4)))
                {
                    return "per_monitor_v2";
                }
            }
            catch (EntryPointNotFoundException) { }
            catch (DllNotFoundException) { }

            try
            {
                // PROCESS_PER_MONITOR_DPI_AWARE = 2
                int hr = Win32.SetProcessDpiAwareness(2);
                if (hr == 0 || hr == unchecked((int)0x80070005))
                {
                    return "per_monitor";
                }
            }
            catch (EntryPointNotFoundException) { }
            catch (DllNotFoundException) { }

            try
            {
                if (Win32.SetProcessDPIAware())
                {
                    return "system";
                }
            }
            catch { }

            return "unaware";
        }
    }

    internal static class Args
    {
        public static bool Has(Dictionary<string, object> d, string key)
        {
            object v;
            return d != null && d.TryGetValue(key, out v) && v != null;
        }

        public static string GetString(Dictionary<string, object> d, string key, string defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return defVal;
            return Convert.ToString(v);
        }

        public static bool GetBool(Dictionary<string, object> d, string key, bool defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return defVal;
            if (v is bool) return (bool)v;
            string s = Convert.ToString(v);
            bool b;
            if (bool.TryParse(s, out b)) return b;
            return defVal;
        }

        public static int GetInt(Dictionary<string, object> d, string key, int defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return defVal;
            try { return Convert.ToInt32(v); }
            catch { return defVal; }
        }

        public static long GetLong(Dictionary<string, object> d, string key, long defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return defVal;
            try { return Convert.ToInt64(v); }
            catch { return defVal; }
        }

        public static double GetDouble(Dictionary<string, object> d, string key, double defVal)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return defVal;
            try
            {
                double val = Convert.ToDouble(v);
                if (double.IsNaN(val) || double.IsInfinity(val)) return defVal;
                return val;
            }
            catch { return defVal; }
        }

        public static Dictionary<string, object> GetDict(Dictionary<string, object> d, string key)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return null;
            return v as Dictionary<string, object>;
        }

        public static List<object> GetList(Dictionary<string, object> d, string key)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null) return null;
            if (v is string) return null;
            IEnumerable seq = v as IEnumerable;
            if (seq == null) return null;
            List<object> list = new List<object>();
            foreach (object item in seq) list.Add(item);
            return list;
        }
    }

    internal static class ScreenOps
    {
        public sealed class ScreenData
        {
            public int Index;
            public string Name;
            public bool Primary;
            public int X;
            public int Y;
            public int Width;
            public int Height;
            public int WorkX;
            public int WorkY;
            public int WorkWidth;
            public int WorkHeight;
            public double Scale;
        }

        public static List<ScreenData> EnumerateScreens()
        {
            List<ScreenData> raw = new List<ScreenData>();
            Win32.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr hMon, IntPtr hdc, ref Win32.RECT lprc, IntPtr dwData)
            {
                Win32.MONITORINFOEX mi = new Win32.MONITORINFOEX();
                mi.cbSize = Marshal.SizeOf(typeof(Win32.MONITORINFOEX));
                if (Win32.GetMonitorInfo(hMon, ref mi))
                {
                    ScreenData sd = new ScreenData();
                    sd.Name = mi.szDevice ?? "";
                    sd.Primary = (mi.dwFlags & Win32.MONITORINFOF_PRIMARY) != 0;
                    sd.X = mi.rcMonitor.Left;
                    sd.Y = mi.rcMonitor.Top;
                    sd.Width = mi.rcMonitor.Right - mi.rcMonitor.Left;
                    sd.Height = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                    sd.WorkX = mi.rcWork.Left;
                    sd.WorkY = mi.rcWork.Top;
                    sd.WorkWidth = mi.rcWork.Right - mi.rcWork.Left;
                    sd.WorkHeight = mi.rcWork.Bottom - mi.rcWork.Top;
                    sd.Scale = GetMonitorScale(hMon);
                    raw.Add(sd);
                }
                return true;
            }, IntPtr.Zero);

            // Put primary monitor at index 0, then order left-to-right, top-to-bottom.
            raw.Sort(delegate(ScreenData a, ScreenData b)
            {
                if (a.Primary != b.Primary) return a.Primary ? -1 : 1;
                if (a.X != b.X) return a.X.CompareTo(b.X);
                return a.Y.CompareTo(b.Y);
            });

            for (int i = 0; i < raw.Count; i++)
            {
                raw[i].Index = i;
            }
            return raw;
        }

        private static double GetMonitorScale(IntPtr hMonitor)
        {
            try
            {
                uint dpiX;
                uint dpiY;
                if (Win32.GetDpiForMonitor(hMonitor, 0, out dpiX, out dpiY) == 0 && dpiX > 0)
                {
                    return Math.Round(dpiX / 96.0, 4);
                }
            }
            catch (EntryPointNotFoundException) { }
            catch (DllNotFoundException) { }

            IntPtr hdc = Win32.GetDC(IntPtr.Zero);
            if (hdc != IntPtr.Zero)
            {
                try
                {
                    int logX = Win32.GetDeviceCaps(hdc, Win32.LOGPIXELSX);
                    if (logX > 0) return Math.Round(logX / 96.0, 4);
                }
                finally
                {
                    Win32.ReleaseDC(IntPtr.Zero, hdc);
                }
            }
            return 1.0;
        }

        public static Win32.RECT GetVirtualScreenRect()
        {
            Win32.RECT r = new Win32.RECT();
            r.Left = Win32.GetSystemMetrics(Win32.SM_XVIRTUALSCREEN);
            r.Top = Win32.GetSystemMetrics(Win32.SM_YVIRTUALSCREEN);
            r.Right = r.Left + Win32.GetSystemMetrics(Win32.SM_CXVIRTUALSCREEN);
            r.Bottom = r.Top + Win32.GetSystemMetrics(Win32.SM_CYVIRTUALSCREEN);
            return r;
        }

        public static Dictionary<string, object> GetScreensResponse()
        {
            List<ScreenData> list = EnumerateScreens();
            List<object> screensJson = new List<object>(list.Count);
            for (int i = 0; i < list.Count; i++)
            {
                ScreenData s = list[i];
                Dictionary<string, object> work = new Dictionary<string, object>();
                work["x"] = s.WorkX;
                work["y"] = s.WorkY;
                work["width"] = s.WorkWidth;
                work["height"] = s.WorkHeight;

                Dictionary<string, object> item = new Dictionary<string, object>();
                item["index"] = s.Index;
                item["name"] = s.Name;
                item["primary"] = s.Primary;
                item["x"] = s.X;
                item["y"] = s.Y;
                item["width"] = s.Width;
                item["height"] = s.Height;
                item["workArea"] = work;
                item["scale"] = s.Scale;
                screensJson.Add(item);
            }

            Win32.RECT v = GetVirtualScreenRect();
            Dictionary<string, object> virt = new Dictionary<string, object>();
            virt["x"] = v.Left;
            virt["y"] = v.Top;
            virt["width"] = v.Right - v.Left;
            virt["height"] = v.Bottom - v.Top;

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["screens"] = screensJson;
            res["virtual"] = virt;
            return res;
        }
    }

    internal static class WindowOps
    {
        public static HashSet<long> GetExcludedHandles()
        {
            HashSet<long> set = new HashSet<long>();
            try
            {
                IntPtr[] handles = Overlay.Handles();
                if (handles != null)
                {
                    for (int i = 0; i < handles.Length; i++)
                    {
                        if (handles[i] != IntPtr.Zero) set.Add(handles[i].ToInt64());
                    }
                }
            }
            catch { }
            return set;
        }

        private static bool IsOwnOrOverlay(IntPtr hwnd, uint pid, HashSet<long> overlayHandles)
        {
            if (hwnd == IntPtr.Zero) return true;
            if ((int)pid == Program.SelfPid) return true;
            if (overlayHandles != null && overlayHandles.Contains(hwnd.ToInt64())) return true;
            return false;
        }

        public static Dictionary<string, object> BuildWindowInfo(
            IntPtr hwnd,
            IntPtr fgHwnd,
            int z,
            Dictionary<uint, string> procCache,
            Dictionary<uint, bool> elevCache)
        {
            uint pid;
            Win32.GetWindowThreadProcessId(hwnd, out pid);

            string title = GetWindowTitle(hwnd);
            string className = GetWindowClassName(hwnd);

            string procName;
            if (procCache != null && procCache.TryGetValue(pid, out procName))
            {
                // cached
            }
            else
            {
                procName = Win32.GetProcessExeName(pid);
                if (procCache != null) procCache[pid] = procName;
            }

            bool elevated;
            if (elevCache != null && elevCache.TryGetValue(pid, out elevated))
            {
                // cached
            }
            else
            {
                elevated = Win32.IsProcessElevated(pid);
                if (elevCache != null) elevCache[pid] = elevated;
            }

            Win32.RECT rect;
            if (!Win32.GetWindowRect(hwnd, out rect))
            {
                rect = new Win32.RECT();
            }

            long exStyle = Win32.GetWindowLongPtr(hwnd, Win32.GWL_EXSTYLE).ToInt64();

            Dictionary<string, object> info = new Dictionary<string, object>();
            info["hwnd"] = hwnd.ToInt64();
            info["title"] = title;
            info["className"] = className;
            info["process"] = procName;
            info["pid"] = (int)pid;
            info["x"] = rect.Left;
            info["y"] = rect.Top;
            info["width"] = Math.Max(0, rect.Right - rect.Left);
            info["height"] = Math.Max(0, rect.Bottom - rect.Top);
            info["visible"] = Win32.IsWindowVisible(hwnd);
            info["minimized"] = Win32.IsIconic(hwnd);
            info["maximized"] = Win32.IsZoomed(hwnd);
            info["foreground"] = (hwnd == fgHwnd);
            info["topmost"] = (exStyle & Win32.WS_EX_TOPMOST) != 0;
            info["elevated"] = elevated;
            info["z"] = z;
            return info;
        }

        private static string GetWindowTitle(IntPtr hwnd)
        {
            int len = Win32.GetWindowTextLength(hwnd);
            if (len <= 0) return "";
            StringBuilder sb = new StringBuilder(len + 1);
            Win32.GetWindowText(hwnd, sb, sb.Capacity);
            return sb.ToString();
        }

        private static string GetWindowClassName(IntPtr hwnd)
        {
            StringBuilder sb = new StringBuilder(256);
            int len = Win32.GetClassName(hwnd, sb, sb.Capacity);
            return len > 0 ? sb.ToString() : "";
        }

        private static bool IsCloaked(IntPtr hwnd)
        {
            try
            {
                int cloaked = 0;
                int hr = Win32.DwmGetWindowAttribute(hwnd, Win32.DWMWA_CLOAKED, out cloaked, sizeof(int));
                return hr == 0 && cloaked != 0;
            }
            catch
            {
                return false;
            }
        }

        public static IntPtr GetEffectiveForegroundHwnd()
        {
            HashSet<long> overlayHandles = GetExcludedHandles();
            IntPtr fg = Win32.GetForegroundWindow();
            if (fg == IntPtr.Zero || !Win32.IsWindow(fg))
            {
                return IntPtr.Zero;
            }
            uint pid;
            Win32.GetWindowThreadProcessId(fg, out pid);
            if (!IsOwnOrOverlay(fg, pid, overlayHandles))
            {
                return fg;
            }

            // If our own overlay temporarily held focus, pick the topmost non-overlay visible window.
            IntPtr fallback = IntPtr.Zero;
            Win32.EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
            {
                uint wpid;
                Win32.GetWindowThreadProcessId(hwnd, out wpid);
                if (IsOwnOrOverlay(hwnd, wpid, overlayHandles)) return true;
                if (!Win32.IsWindowVisible(hwnd)) return true;
                if (IsCloaked(hwnd)) return true;
                long exStyle = Win32.GetWindowLongPtr(hwnd, Win32.GWL_EXSTYLE).ToInt64();
                if ((exStyle & Win32.WS_EX_TOOLWINDOW) != 0) return true;
                if (Win32.GetWindowTextLength(hwnd) == 0) return true;
                fallback = hwnd;
                return false;
            }, IntPtr.Zero);
            return fallback;
        }

        public static Dictionary<string, object> ListWindows(bool includeAll)
        {
            HashSet<long> overlayHandles = GetExcludedHandles();
            IntPtr fg = GetEffectiveForegroundHwnd();
            List<object> result = new List<object>();
            Dictionary<uint, string> procCache = new Dictionary<uint, string>();
            Dictionary<uint, bool> elevCache = new Dictionary<uint, bool>();
            int z = 0;

            Win32.EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
            {
                uint pid;
                Win32.GetWindowThreadProcessId(hwnd, out pid);
                if (IsOwnOrOverlay(hwnd, pid, overlayHandles)) return true;

                bool visible = Win32.IsWindowVisible(hwnd);
                int titleLen = Win32.GetWindowTextLength(hwnd);

                if (!includeAll)
                {
                    if (!visible) return true;
                    if (titleLen == 0) return true;
                    if (IsCloaked(hwnd)) return true;
                    long exStyle = Win32.GetWindowLongPtr(hwnd, Win32.GWL_EXSTYLE).ToInt64();
                    if ((exStyle & Win32.WS_EX_TOOLWINDOW) != 0) return true;
                }
                else
                {
                    // Skip hundreds of invisible message-only/untitled helper windows even with all:true.
                    if (!visible && titleLen == 0) return true;
                }

                Dictionary<string, object> info = BuildWindowInfo(hwnd, fg, z, procCache, elevCache);
                if (!includeAll && string.IsNullOrWhiteSpace(Convert.ToString(info["title"])))
                {
                    return true;
                }
                result.Add(info);
                z++;
                return true;
            }, IntPtr.Zero);

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["windows"] = result;
            return res;
        }

        public static Dictionary<string, object> GetForeground()
        {
            IntPtr fg = GetEffectiveForegroundHwnd();
            if (fg == IntPtr.Zero)
            {
                Dictionary<string, object> empty = new Dictionary<string, object>();
                empty["hwnd"] = 0L;
                empty["title"] = "";
                empty["className"] = "";
                empty["process"] = "";
                empty["pid"] = 0;
                empty["x"] = 0;
                empty["y"] = 0;
                empty["width"] = 0;
                empty["height"] = 0;
                empty["visible"] = false;
                empty["minimized"] = false;
                empty["maximized"] = false;
                empty["foreground"] = false;
                empty["topmost"] = false;
                empty["elevated"] = false;
                empty["z"] = -1;
                return empty;
            }
            return BuildWindowInfo(fg, fg, 0, null, null);
        }

        public static bool FocusWindow(IntPtr hwnd)
        {
            if (Win32.IsIconic(hwnd))
            {
                Win32.ShowWindow(hwnd, Win32.SW_RESTORE);
                Thread.Sleep(40);
            }

            if (Win32.GetForegroundWindow() == hwnd) return true;

            Win32.AllowSetForegroundWindow(Win32.ASFW_ANY);
            Win32.BringWindowToTop(hwnd);
            if (Win32.SetForegroundWindow(hwnd) && Win32.GetForegroundWindow() == hwnd)
            {
                return true;
            }

            // Background processes hit Windows' foreground lock; attach input queues to unlock SetForegroundWindow.
            IntPtr curFg = Win32.GetForegroundWindow();
            uint myThread = Win32.GetCurrentThreadId();
            uint dummyPid;
            uint fgThread = curFg != IntPtr.Zero ? Win32.GetWindowThreadProcessId(curFg, out dummyPid) : 0;
            uint targetThread = Win32.GetWindowThreadProcessId(hwnd, out dummyPid);

            bool attachedFg = false;
            bool attachedTarget = false;
            try
            {
                if (fgThread != 0 && fgThread != myThread)
                {
                    attachedFg = Win32.AttachThreadInput(myThread, fgThread, true);
                }
                if (targetThread != 0 && targetThread != myThread && targetThread != fgThread)
                {
                    attachedTarget = Win32.AttachThreadInput(myThread, targetThread, true);
                }

                Win32.BringWindowToTop(hwnd);
                Win32.SetForegroundWindow(hwnd);
            }
            finally
            {
                if (attachedTarget) Win32.AttachThreadInput(myThread, targetThread, false);
                if (attachedFg) Win32.AttachThreadInput(myThread, fgThread, false);
            }

            if (Win32.GetForegroundWindow() == hwnd) return true;

            // Final fallback: tapping an extended Alt key clears the foreground lock timeout.
            Win32.INPUT[] altDown = new Win32.INPUT[1];
            altDown[0].type = Win32.INPUT_KEYBOARD;
            altDown[0].U.ki.wVk = Win32.VK_MENU;
            altDown[0].U.ki.wScan = (ushort)Win32.MapVirtualKey(Win32.VK_MENU, 0);
            altDown[0].U.ki.dwFlags = Win32.KEYEVENTF_EXTENDEDKEY;

            Win32.INPUT[] altUp = new Win32.INPUT[1];
            altUp[0].type = Win32.INPUT_KEYBOARD;
            altUp[0].U.ki.wVk = Win32.VK_MENU;
            altUp[0].U.ki.wScan = (ushort)Win32.MapVirtualKey(Win32.VK_MENU, 0);
            altUp[0].U.ki.dwFlags = Win32.KEYEVENTF_EXTENDEDKEY | Win32.KEYEVENTF_KEYUP;

            Win32.SendInput(1, altDown, Marshal.SizeOf(typeof(Win32.INPUT)));
            try
            {
                Win32.BringWindowToTop(hwnd);
                Win32.SetForegroundWindow(hwnd);
            }
            finally
            {
                Win32.SendInput(1, altUp, Marshal.SizeOf(typeof(Win32.INPUT)));
            }

            for (int i = 0; i < 6; i++)
            {
                if (Win32.GetForegroundWindow() == hwnd) return true;
                Thread.Sleep(15);
            }
            return Win32.GetForegroundWindow() == hwnd;
        }

        public static Dictionary<string, object> OperateWindow(Dictionary<string, object> args)
        {
            long hwndVal = Args.GetLong(args, "hwnd", 0);
            if (hwndVal == 0) throw new Exception("Missing hwnd");
            IntPtr hwnd = new IntPtr(hwndVal);
            if (!Win32.IsWindow(hwnd)) throw new Exception("Window not found: " + hwndVal);

            string op = Args.GetString(args, "op", "").ToLowerInvariant();
            if (string.IsNullOrEmpty(op)) throw new Exception("Missing window op");

            Dictionary<string, object> preCloseInfo = null;
            bool? focusedResult = null;

            switch (op)
            {
                case "focus":
                    focusedResult = FocusWindow(hwnd);
                    break;
                case "minimize":
                    Win32.ShowWindow(hwnd, Win32.SW_MINIMIZE);
                    break;
                case "maximize":
                    Win32.ShowWindow(hwnd, Win32.SW_MAXIMIZE);
                    break;
                case "restore":
                    Win32.ShowWindow(hwnd, Win32.SW_RESTORE);
                    break;
                case "close":
                    preCloseInfo = BuildWindowInfo(hwnd, Win32.GetForegroundWindow(), 0, null, null);
                    if (!Win32.PostMessage(hwnd, Win32.WM_CLOSE, IntPtr.Zero, IntPtr.Zero))
                    {
                        throw new Exception("Failed to send close message to window (it may be elevated)");
                    }
                    Thread.Sleep(50);
                    break;
                case "move":
                {
                    if (!Args.Has(args, "x") || !Args.Has(args, "y"))
                    {
                        throw new Exception("move requires x and y");
                    }
                    if (Win32.IsIconic(hwnd) || Win32.IsZoomed(hwnd))
                    {
                        Win32.ShowWindow(hwnd, Win32.SW_RESTORE);
                    }
                    int x = Args.GetInt(args, "x", 0);
                    int y = Args.GetInt(args, "y", 0);
                    bool hasSize = Args.Has(args, "width") && Args.Has(args, "height");
                    int w = Args.GetInt(args, "width", 0);
                    int h = Args.GetInt(args, "height", 0);
                    uint flags = Win32.SWP_NOZORDER | Win32.SWP_NOACTIVATE | (hasSize ? 0u : Win32.SWP_NOSIZE);
                    if (!Win32.SetWindowPos(hwnd, IntPtr.Zero, x, y, w, h, flags))
                    {
                        throw new Exception("Failed to move window (it may be elevated)");
                    }
                    break;
                }
                case "resize":
                {
                    if (!Args.Has(args, "width") || !Args.Has(args, "height"))
                    {
                        throw new Exception("resize requires width and height");
                    }
                    if (Win32.IsIconic(hwnd) || Win32.IsZoomed(hwnd))
                    {
                        Win32.ShowWindow(hwnd, Win32.SW_RESTORE);
                    }
                    int w = Args.GetInt(args, "width", 0);
                    int h = Args.GetInt(args, "height", 0);
                    bool hasPos = Args.Has(args, "x") && Args.Has(args, "y");
                    int x = Args.GetInt(args, "x", 0);
                    int y = Args.GetInt(args, "y", 0);
                    uint flags = Win32.SWP_NOZORDER | Win32.SWP_NOACTIVATE | (hasPos ? 0u : Win32.SWP_NOMOVE);
                    if (!Win32.SetWindowPos(hwnd, IntPtr.Zero, x, y, w, h, flags))
                    {
                        throw new Exception("Failed to resize window (it may be elevated)");
                    }
                    break;
                }
                case "topmost":
                    if (!Win32.SetWindowPos(hwnd, new IntPtr(-1), 0, 0, 0, 0, Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE))
                    {
                        throw new Exception("Failed to set window topmost (it may be elevated)");
                    }
                    break;
                case "not_topmost":
                    if (!Win32.SetWindowPos(hwnd, new IntPtr(-2), 0, 0, 0, 0, Win32.SWP_NOMOVE | Win32.SWP_NOSIZE | Win32.SWP_NOACTIVATE))
                    {
                        throw new Exception("Failed to clear window topmost (it may be elevated)");
                    }
                    break;
                default:
                    throw new Exception("Unknown window op: " + op);
            }

            Dictionary<string, object> winInfo;
            if (Win32.IsWindow(hwnd))
            {
                winInfo = BuildWindowInfo(hwnd, GetEffectiveForegroundHwnd(), 0, null, null);
            }
            else if (preCloseInfo != null)
            {
                preCloseInfo["visible"] = false;
                preCloseInfo["foreground"] = false;
                winInfo = preCloseInfo;
            }
            else
            {
                winInfo = new Dictionary<string, object>();
                winInfo["hwnd"] = hwndVal;
                winInfo["visible"] = false;
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["window"] = winInfo;
            if (focusedResult.HasValue)
            {
                res["focused"] = focusedResult.Value;
            }
            return res;
        }
    }

    internal static class CaptureOps
    {
        public static Dictionary<string, object> Capture(Dictionary<string, object> args)
        {
            int srcX = 0, srcY = 0, srcW = 0, srcH = 0;
            Bitmap rawBmp = null;

            try
            {
                if (Args.Has(args, "window"))
                {
                    long hwndVal = Args.GetLong(args, "window", 0);
                    IntPtr hwnd = new IntPtr(hwndVal);
                    if (hwnd == IntPtr.Zero || !Win32.IsWindow(hwnd))
                    {
                        throw new Exception("Window not found: " + hwndVal);
                    }
                    if (Win32.IsIconic(hwnd))
                    {
                        throw new Exception("Cannot capture a minimized window");
                    }
                    Win32.RECT r;
                    if (!Win32.GetWindowRect(hwnd, out r))
                    {
                        throw new Exception("Failed to get window bounds");
                    }
                    srcX = r.Left;
                    srcY = r.Top;
                    srcW = r.Right - r.Left;
                    srcH = r.Bottom - r.Top;
                    if (srcW <= 0 || srcH <= 0)
                    {
                        throw new Exception("Window has empty dimensions");
                    }
                    rawBmp = CaptureWindow(hwnd, srcX, srcY, srcW, srcH);
                }
                else if (Args.Has(args, "width") && Args.Has(args, "height"))
                {
                    srcX = Args.GetInt(args, "x", 0);
                    srcY = Args.GetInt(args, "y", 0);
                    srcW = Args.GetInt(args, "width", 0);
                    srcH = Args.GetInt(args, "height", 0);
                    if (srcW <= 0 || srcH <= 0)
                    {
                        throw new Exception("Capture region width and height must be positive");
                    }
                    rawBmp = CaptureScreenRect(srcX, srcY, srcW, srcH);
                }
                else if (Args.Has(args, "screen"))
                {
                    int idx = Args.GetInt(args, "screen", 0);
                    List<ScreenOps.ScreenData> screens = ScreenOps.EnumerateScreens();
                    if (idx < 0 || idx >= screens.Count)
                    {
                        throw new Exception("Screen index out of range: " + idx);
                    }
                    ScreenOps.ScreenData sc = screens[idx];
                    srcX = sc.X;
                    srcY = sc.Y;
                    srcW = sc.Width;
                    srcH = sc.Height;
                    rawBmp = CaptureScreenRect(srcX, srcY, srcW, srcH);
                }
                else
                {
                    List<ScreenOps.ScreenData> screens = ScreenOps.EnumerateScreens();
                    if (screens.Count == 0)
                    {
                        throw new Exception("No monitors detected");
                    }
                    ScreenOps.ScreenData primary = screens[0];
                    srcX = primary.X;
                    srcY = primary.Y;
                    srcW = primary.Width;
                    srcH = primary.Height;
                    rawBmp = CaptureScreenRect(srcX, srcY, srcW, srcH);
                }

                Win32.POINT cursorPt;
                Win32.GetCursorPos(out cursorPt);

                bool drawCursor = Args.GetBool(args, "cursor", true);
                if (drawCursor)
                {
                    DrawCursorOnto(rawBmp, srcX, srcY);
                }

                // Compute optional grayscale thumbnail from the clean image before adding grid/marks.
                string thumbBase64 = null;
                int thumbW = 0;
                int thumbH = 0;
                Dictionary<string, object> thumbArg = Args.GetDict(args, "thumb");
                if (thumbArg != null)
                {
                    thumbW = Args.GetInt(thumbArg, "width", 0);
                    thumbH = Args.GetInt(thumbArg, "height", 0);
                    if (thumbW > 0 && thumbH > 0)
                    {
                        thumbBase64 = BuildGrayscaleThumb(rawBmp, thumbW, thumbH);
                    }
                }

                // Compute target dimensions. Never upscale, unless upscale: true asks for a magnified close-up (zoom):
                // then scale (up to 8) enlarges with hard pixel edges, so every physical pixel stays visible.
                bool upscale = Args.GetBool(args, "upscale", false);
                double wantScale = Args.Has(args, "scale") ? Args.GetDouble(args, "scale", 1.0) : 1.0;
                double targetScale = upscale && wantScale > 1.0 ? Math.Min(8.0, wantScale) : 1.0;
                if (!(upscale && wantScale > 1.0) && wantScale > 0 && wantScale < targetScale) targetScale = wantScale;
                int maxW = Args.GetInt(args, "maxWidth", 0);
                int maxH = Args.GetInt(args, "maxHeight", 0);
                if (maxW > 0)
                {
                    double sw = (double)maxW / (double)srcW;
                    if (sw < targetScale) targetScale = sw;
                }
                if (maxH > 0)
                {
                    double sh = (double)maxH / (double)srcH;
                    if (sh < targetScale) targetScale = sh;
                }
                if (targetScale > 1.0 && !upscale) targetScale = 1.0;
                if (targetScale <= 0.0) targetScale = 1.0;

                int outW = Math.Max(1, (int)Math.Round(srcW * targetScale));
                int outH = Math.Max(1, (int)Math.Round(srcH * targetScale));
                if (maxW > 0 && outW > maxW) outW = maxW;
                if (maxH > 0 && outH > maxH) outH = maxH;
                double actualScaleX = (double)outW / (double)srcW;
                double actualScaleY = (double)outH / (double)srcH;

                using (Bitmap outBmp = new Bitmap(outW, outH, PixelFormat.Format24bppRgb))
                {
                    using (Graphics g = Graphics.FromImage(outBmp))
                    {
                        if (outW > srcW || outH > srcH)
                        {
                            g.InterpolationMode = InterpolationMode.NearestNeighbor;
                            g.PixelOffsetMode = PixelOffsetMode.Half;
                            g.DrawImage(rawBmp, new Rectangle(0, 0, outW, outH), 0, 0, srcW, srcH, GraphicsUnit.Pixel);
                        }
                        else if (outW != srcW || outH != srcH)
                        {
                            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                            g.SmoothingMode = SmoothingMode.HighQuality;
                            g.CompositingQuality = CompositingQuality.HighQuality;
                            using (ImageAttributes ia = new ImageAttributes())
                            {
                                ia.SetWrapMode(WrapMode.TileFlipXY);
                                g.DrawImage(rawBmp, new Rectangle(0, 0, outW, outH), 0, 0, srcW, srcH, GraphicsUnit.Pixel, ia);
                            }
                        }
                        else
                        {
                            g.DrawImageUnscaled(rawBmp, 0, 0);
                        }

                        int gridSpacing = Args.GetInt(args, "grid", 0);
                        if (gridSpacing > 0)
                        {
                            DrawGrid(g, outW, outH, gridSpacing);
                        }

                        List<object> marks = Args.GetList(args, "marks");
                        if (marks != null && marks.Count > 0)
                        {
                            DrawMarks(g, marks, srcX, srcY, actualScaleX, actualScaleY, outW, outH);
                        }
                    }

                    string format = Args.GetString(args, "format", "png").ToLowerInvariant();
                    int quality = Args.GetInt(args, "quality", 80);
                    if (quality < 1) quality = 1;
                    if (quality > 100) quality = 100;

                    string outPath = Args.GetString(args, "out", "");
                    Dictionary<string, object> res = new Dictionary<string, object>();

                    // ruler: { x, y, unit, step }: x/y = the value at the picture's left/top edge, unit = value per
                    // output pixel, step = the distance between labelled ticks. The picture keeps all its pixels: the
                    // rulers sit on bands outside it, and res.ruler says how wide the bands are.
                    Dictionary<string, object> rulerArg = Args.GetDict(args, "ruler");
                    Bitmap ruled = rulerArg != null ? DrawRulers(outBmp, rulerArg) : null;
                    Bitmap finalBmp = ruled ?? outBmp;
                    if (ruled != null)
                    {
                        Dictionary<string, object> band = new Dictionary<string, object>();
                        band["left"] = RulerLeft;
                        band["top"] = RulerTop;
                        res["ruler"] = band;
                    }

                    if (!string.IsNullOrEmpty(outPath))
                    {
                        string dir = Path.GetDirectoryName(outPath);
                        if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
                        {
                            Directory.CreateDirectory(dir);
                        }
                        using (FileStream fs = new FileStream(outPath, FileMode.Create, FileAccess.Write, FileShare.Read))
                        {
                            EncodeImage(finalBmp, format, quality, fs);
                        }
                        res["path"] = outPath;
                    }
                    else
                    {
                        using (MemoryStream ms = new MemoryStream())
                        {
                            EncodeImage(finalBmp, format, quality, ms);
                            res["data"] = Convert.ToBase64String(ms.ToArray());
                        }
                    }
                    if (ruled != null) ruled.Dispose();

                    Dictionary<string, object> sourceDict = new Dictionary<string, object>();
                    sourceDict["x"] = srcX;
                    sourceDict["y"] = srcY;
                    sourceDict["width"] = srcW;
                    sourceDict["height"] = srcH;

                    Dictionary<string, object> cursorDict = new Dictionary<string, object>();
                    cursorDict["x"] = cursorPt.X;
                    cursorDict["y"] = cursorPt.Y;

                    res["width"] = finalBmp == outBmp ? outW : outW + RulerLeft;
                    res["height"] = finalBmp == outBmp ? outH : outH + RulerTop;
                    res["source"] = sourceDict;
                    res["scale"] = actualScaleX;
                    res["cursor"] = cursorDict;

                    if (thumbBase64 != null)
                    {
                        res["thumb"] = thumbBase64;
                        res["thumbWidth"] = thumbW;
                        res["thumbHeight"] = thumbH;
                    }

                    return res;
                }
            }
            finally
            {
                if (rawBmp != null) rawBmp.Dispose();
            }
        }

        private static Bitmap CaptureScreenRect(int x, int y, int w, int h)
        {
            Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppRgb);
            IntPtr screenDc = Win32.GetDC(IntPtr.Zero);
            if (screenDc == IntPtr.Zero)
            {
                bmp.Dispose();
                throw new Exception("Failed to acquire screen DC");
            }
            try
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    IntPtr dstDc = g.GetHdc();
                    try
                    {
                        if (!Win32.BitBlt(dstDc, 0, 0, w, h, screenDc, x, y, Win32.SRCCOPY | Win32.CAPTUREBLT))
                        {
                            int err = Marshal.GetLastWin32Error();
                            if (err == Win32.ERROR_ACCESS_DENIED)
                            {
                                throw new Exception("Screen capture blocked by Windows (BitBlt error 5: desktop may be locked, UAC secure desktop active, or running in a non-interactive desktop)");
                            }
                            throw new Exception("Screen BitBlt failed (error " + err + ")");
                        }
                    }
                    finally
                    {
                        g.ReleaseHdc(dstDc);
                    }
                }
                return bmp;
            }
            catch
            {
                bmp.Dispose();
                throw;
            }
            finally
            {
                Win32.ReleaseDC(IntPtr.Zero, screenDc);
            }
        }

        private static Bitmap CaptureWindow(IntPtr hwnd, int x, int y, int w, int h)
        {
            Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppRgb);
            bool ok = false;
            try
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.Clear(Color.Black);
                    IntPtr hdc = g.GetHdc();
                    try
                    {
                        ok = Win32.PrintWindow(hwnd, hdc, Win32.PW_RENDERFULLCONTENT);
                    }
                    finally
                    {
                        g.ReleaseHdc(hdc);
                    }
                }

                if (ok && !IsBitmapBlank(bmp))
                {
                    return bmp;
                }
            }
            catch
            {
                ok = false;
            }

            // PrintWindow failed or returned blank (common with some hardware-accelerated windows): copy screen rect.
            bmp.Dispose();
            return CaptureScreenRect(x, y, w, h);
        }

        private static bool IsBitmapBlank(Bitmap bmp)
        {
            Rectangle rect = new Rectangle(0, 0, bmp.Width, bmp.Height);
            BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
            try
            {
                int stride = Math.Abs(data.Stride);
                int bytes = stride * bmp.Height;
                byte[] buf = new byte[bytes];
                Marshal.Copy(data.Scan0, buf, 0, bytes);

                int stepY = Math.Max(1, bmp.Height / 64);
                int stepX = Math.Max(1, bmp.Width / 64);
                for (int y = 0; y < bmp.Height; y += stepY)
                {
                    int row = y * stride;
                    for (int x = 0; x < bmp.Width; x += stepX)
                    {
                        int off = row + x * 4;
                        if (buf[off] != 0 || buf[off + 1] != 0 || buf[off + 2] != 0)
                        {
                            return false;
                        }
                    }
                }
                return true;
            }
            finally
            {
                bmp.UnlockBits(data);
            }
        }

        private static void DrawCursorOnto(Bitmap bmp, int srcX, int srcY)
        {
            Win32.CURSORINFO ci = new Win32.CURSORINFO();
            ci.cbSize = Marshal.SizeOf(typeof(Win32.CURSORINFO));
            if (!Win32.GetCursorInfo(ref ci)) return;
            if ((ci.flags & Win32.CURSOR_SHOWING) == 0 || ci.hCursor == IntPtr.Zero) return;

            int hotX = 0, hotY = 0;
            Win32.ICONINFO ii;
            if (Win32.GetIconInfo(ci.hCursor, out ii))
            {
                hotX = ii.xHotspot;
                hotY = ii.yHotspot;
                if (ii.hbmMask != IntPtr.Zero) Win32.DeleteObject(ii.hbmMask);
                if (ii.hbmColor != IntPtr.Zero) Win32.DeleteObject(ii.hbmColor);
            }

            int drawX = ci.ptScreenPos.X - hotX - srcX;
            int drawY = ci.ptScreenPos.Y - hotY - srcY;
            if (drawX < -128 || drawY < -128 || drawX >= bmp.Width + 128 || drawY >= bmp.Height + 128)
            {
                return;
            }

            using (Graphics g = Graphics.FromImage(bmp))
            {
                IntPtr hdc = g.GetHdc();
                try
                {
                    Win32.DrawIconEx(hdc, drawX, drawY, ci.hCursor, 0, 0, 0, IntPtr.Zero, Win32.DI_NORMAL);
                }
                finally
                {
                    g.ReleaseHdc(hdc);
                }
            }
        }

        private static string BuildGrayscaleThumb(Bitmap src, int w, int h)
        {
            if (w == src.Width && h == src.Height)
            {
                // Exact 1:1 grayscale conversion without resampling blur (used by pixel-exact measurement).
                BitmapData data = src.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
                try
                {
                    int stride = Math.Abs(data.Stride);
                    byte[] bgra = new byte[stride * h];
                    Marshal.Copy(data.Scan0, bgra, 0, bgra.Length);
                    byte[] gray = new byte[w * h];
                    int dst = 0;
                    for (int y = 0; y < h; y++)
                    {
                        int row = y * stride;
                        for (int x = 0; x < w; x++)
                        {
                            int off = row + x * 4;
                            int b = bgra[off];
                            int gr = bgra[off + 1];
                            int r = bgra[off + 2];
                            gray[dst++] = (byte)((77 * r + 150 * gr + 29 * b) >> 8);
                        }
                    }
                    return Convert.ToBase64String(gray);
                }
                finally
                {
                    src.UnlockBits(data);
                }
            }

            using (Bitmap thumb = new Bitmap(w, h, PixelFormat.Format24bppRgb))
            {
                using (Graphics g = Graphics.FromImage(thumb))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(src, new Rectangle(0, 0, w, h), 0, 0, src.Width, src.Height, GraphicsUnit.Pixel);
                }

                BitmapData data = thumb.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
                try
                {
                    int stride = Math.Abs(data.Stride);
                    byte[] rgb = new byte[stride * h];
                    Marshal.Copy(data.Scan0, rgb, 0, rgb.Length);
                    byte[] gray = new byte[w * h];
                    int dst = 0;
                    for (int y = 0; y < h; y++)
                    {
                        int row = y * stride;
                        for (int x = 0; x < w; x++)
                        {
                            int off = row + x * 3;
                            int b = rgb[off];
                            int gr = rgb[off + 1];
                            int r = rgb[off + 2];
                            gray[dst++] = (byte)((77 * r + 150 * gr + 29 * b) >> 8);
                        }
                    }
                    return Convert.ToBase64String(gray);
                }
                finally
                {
                    thumb.UnlockBits(data);
                }
            }
        }

        public const int RulerLeft = 46;
        public const int RulerTop = 20;

        // The picture on a dark frame with rulers: labelled ticks every step, small ticks every half step.
        private static Bitmap DrawRulers(Bitmap src, Dictionary<string, object> r)
        {
            double x0 = Args.GetDouble(r, "x", 0), y0 = Args.GetDouble(r, "y", 0);
            double unit = Args.GetDouble(r, "unit", 1.0);
            double step = Args.GetDouble(r, "step", 50);
            if (unit <= 0) unit = 1.0;
            if (step <= 0) step = 50;
            int w = src.Width, h = src.Height;
            Bitmap dst = new Bitmap(w + RulerLeft, h + RulerTop, PixelFormat.Format24bppRgb);
            using (Graphics g = Graphics.FromImage(dst))
            using (Brush bg = new SolidBrush(Color.FromArgb(31, 31, 31)))
            using (Pen tick = new Pen(Color.FromArgb(200, 200, 200), 1f))
            using (Pen minor = new Pen(Color.FromArgb(110, 110, 110), 1f))
            using (Brush text = new SolidBrush(Color.FromArgb(235, 235, 235)))
            using (Font font = new Font("Consolas", 11f, System.Drawing.FontStyle.Regular, GraphicsUnit.Pixel))
            {
                g.FillRectangle(bg, 0, 0, dst.Width, dst.Height);
                g.DrawImageUnscaled(src, RulerLeft, RulerTop);
                g.SmoothingMode = SmoothingMode.None;
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; // grey text: no colour fringes in the picture
                double half = step / 2.0;
                for (double v = Math.Ceiling(x0 / half) * half; ; v += half)
                {
                    int px = (int)Math.Round((v - x0) / unit);
                    if (px >= w) break;
                    if (px < 0) continue;
                    bool major = Math.Abs(v / step - Math.Round(v / step)) < 1e-6;
                    g.DrawLine(major ? tick : minor, RulerLeft + px, major ? RulerTop - 7 : RulerTop - 4, RulerLeft + px, RulerTop - 1);
                    if (!major) continue;
                    string s = Math.Round(v).ToString();
                    SizeF sz = g.MeasureString(s, font, PointF.Empty, StringFormat.GenericTypographic);
                    float tx = RulerLeft + px - sz.Width / 2f;
                    if (tx < RulerLeft) tx = RulerLeft;
                    if (tx + sz.Width > dst.Width) tx = dst.Width - sz.Width;
                    g.DrawString(s, font, text, tx, 2, StringFormat.GenericTypographic);
                }
                for (double v = Math.Ceiling(y0 / half) * half; ; v += half)
                {
                    int py = (int)Math.Round((v - y0) / unit);
                    if (py >= h) break;
                    if (py < 0) continue;
                    bool major = Math.Abs(v / step - Math.Round(v / step)) < 1e-6;
                    g.DrawLine(major ? tick : minor, major ? RulerLeft - 7 : RulerLeft - 4, RulerTop + py, RulerLeft - 1, RulerTop + py);
                    if (!major) continue;
                    string s = Math.Round(v).ToString();
                    SizeF sz = g.MeasureString(s, font, PointF.Empty, StringFormat.GenericTypographic);
                    float ty = RulerTop + py - sz.Height / 2f;
                    if (ty < RulerTop) ty = RulerTop;
                    if (ty + sz.Height > dst.Height) ty = dst.Height - sz.Height;
                    g.DrawString(s, font, text, RulerLeft - 9 - sz.Width, ty, StringFormat.GenericTypographic);
                }
            }
            return dst;
        }

        private static void DrawGrid(Graphics g, int width, int height, int spacing)
        {
            g.SmoothingMode = SmoothingMode.None;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

            float fontSize = spacing < 60 ? 9f : 10f;
            using (Pen darkPen = new Pen(Color.FromArgb(90, 20, 20, 20), 1f))
            using (Pen lightPen = new Pen(Color.FromArgb(65, 255, 255, 255), 1f))
            using (Font font = new Font("Consolas", fontSize, System.Drawing.FontStyle.Bold, GraphicsUnit.Pixel))
            using (Brush haloBrush = new SolidBrush(Color.FromArgb(215, 255, 255, 255)))
            using (Brush textBrush = new SolidBrush(Color.FromArgb(235, 18, 18, 18)))
            {
                for (int x = spacing; x < width; x += spacing)
                {
                    g.DrawLine(darkPen, x, 0, x, height);
                    if (x + 1 < width) g.DrawLine(lightPen, x + 1, 0, x + 1, height);
                    DrawHaloText(g, x.ToString(), font, textBrush, haloBrush, x + 2, 2);
                }

                for (int y = spacing; y < height; y += spacing)
                {
                    g.DrawLine(darkPen, 0, y, width, y);
                    if (y + 1 < height) g.DrawLine(lightPen, 0, y + 1, width, y + 1);
                    DrawHaloText(g, y.ToString(), font, textBrush, haloBrush, 2, y + 2);
                }

                // Label every 2nd intersection so models can read coordinates directly inside the frame.
                int step2 = spacing * 2;
                for (int x = step2; x < width; x += step2)
                {
                    for (int y = step2; y < height; y += step2)
                    {
                        string lbl = string.Format("{0},{1}", x, y);
                        DrawHaloText(g, lbl, font, textBrush, haloBrush, x + 3, y + 2);
                    }
                }
            }
        }

        private static void DrawHaloText(Graphics g, string text, Font font, Brush textBrush, Brush haloBrush, float x, float y)
        {
            g.DrawString(text, font, haloBrush, x - 1, y - 1);
            g.DrawString(text, font, haloBrush, x, y - 1);
            g.DrawString(text, font, haloBrush, x + 1, y - 1);
            g.DrawString(text, font, haloBrush, x - 1, y);
            g.DrawString(text, font, haloBrush, x + 1, y);
            g.DrawString(text, font, haloBrush, x - 1, y + 1);
            g.DrawString(text, font, haloBrush, x, y + 1);
            g.DrawString(text, font, haloBrush, x + 1, y + 1);
            g.DrawString(text, font, textBrush, x, y);
        }

        private static void DrawMarks(
            Graphics g,
            List<object> marks,
            int srcX,
            int srcY,
            double scaleX,
            double scaleY,
            int outW,
            int outH)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

            Color accent = Color.FromArgb(255, 0xed, 0x25, 0x53);
            using (Pen whiteOutline = new Pen(Color.White, 4f))
            using (Pen accentPen = new Pen(accent, 2f))
            using (Brush whiteBrush = new SolidBrush(Color.White))
            using (Brush accentBrush = new SolidBrush(accent))
            using (Pen pillBorder = new Pen(Color.White, 1f))
            using (Font labelFont = new Font("Segoe UI", 11f, System.Drawing.FontStyle.Bold, GraphicsUnit.Pixel))
            {
                for (int i = 0; i < marks.Count; i++)
                {
                    Dictionary<string, object> m = marks[i] as Dictionary<string, object>;
                    if (m == null) continue;

                    double px = Args.GetDouble(m, "x", 0);
                    double py = Args.GetDouble(m, "y", 0);
                    float ox = (float)((px - srcX) * scaleX);
                    float oy = (float)((py - srcY) * scaleY);
                    string kind = Args.GetString(m, "kind", "cross").ToLowerInvariant();
                    string label = Args.GetString(m, "label", "");

                    float lblX = ox + 8f;
                    float lblY = oy - 16f;

                    if (kind == "dot")
                    {
                        float r = 5f;
                        g.FillEllipse(whiteBrush, ox - r - 1.5f, oy - r - 1.5f, (r + 1.5f) * 2f, (r + 1.5f) * 2f);
                        g.FillEllipse(accentBrush, ox - r, oy - r, r * 2f, r * 2f);
                    }
                    else if (kind == "box")
                    {
                        float bw = (float)(Args.GetDouble(m, "w", 20) * scaleX);
                        float bh = (float)(Args.GetDouble(m, "h", 20) * scaleY);
                        g.DrawRectangle(whiteOutline, ox, oy, bw, bh);
                        g.DrawRectangle(accentPen, ox, oy, bw, bh);
                        lblX = ox;
                        lblY = oy - 16f;
                    }
                    else
                    {
                        float arm = 10f;
                        g.DrawLine(whiteOutline, ox - arm, oy, ox + arm, oy);
                        g.DrawLine(whiteOutline, ox, oy - arm, ox, oy + arm);
                        g.DrawLine(accentPen, ox - arm, oy, ox + arm, oy);
                        g.DrawLine(accentPen, ox, oy - arm, ox, oy + arm);
                    }

                    if (!string.IsNullOrEmpty(label))
                    {
                        SizeF sz = g.MeasureString(label, labelFont);
                        float pw = sz.Width + 4f;
                        float ph = sz.Height + 1f;
                        if (lblX + pw > outW - 2) lblX = Math.Max(2f, outW - pw - 2f);
                        if (lblX < 2f) lblX = 2f;
                        if (lblY < 2f) lblY = Math.Min(outH - ph - 2f, oy + 8f);
                        if (lblY + ph > outH - 2) lblY = Math.Max(2f, outH - ph - 2f);

                        RectangleF pill = new RectangleF(lblX, lblY, pw, ph);
                        g.FillRectangle(accentBrush, pill);
                        g.DrawRectangle(pillBorder, pill.X, pill.Y, pill.Width, pill.Height);
                        g.DrawString(label, labelFont, whiteBrush, lblX + 2f, lblY + 0.5f);
                    }
                }
            }
        }

        private static void EncodeImage(Bitmap bmp, string format, int quality, Stream stream)
        {
            if (format == "jpeg" || format == "jpg")
            {
                ImageCodecInfo jpegCodec = FindCodec("image/jpeg");
                if (jpegCodec != null)
                {
                    using (EncoderParameters ep = new EncoderParameters(1))
                    {
                        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality);
                        bmp.Save(stream, jpegCodec, ep);
                        return;
                    }
                }
                bmp.Save(stream, ImageFormat.Jpeg);
            }
            else if (format == "png")
            {
                bmp.Save(stream, ImageFormat.Png);
            }
            else
            {
                throw new Exception("Unsupported capture format: " + format);
            }
        }

        private static ImageCodecInfo FindCodec(string mime)
        {
            ImageCodecInfo[] codecs = ImageCodecInfo.GetImageEncoders();
            for (int i = 0; i < codecs.Length; i++)
            {
                if (string.Equals(codecs[i].MimeType, mime, StringComparison.OrdinalIgnoreCase))
                {
                    return codecs[i];
                }
            }
            return null;
        }
    }

    internal static class InputOps
    {
        private static readonly Dictionary<string, ushort> NamedKeys = BuildNamedKeys();
        private static readonly HashSet<ushort> ExtendedKeys = BuildExtendedKeys();

        private static Dictionary<string, ushort> BuildNamedKeys()
        {
            Dictionary<string, ushort> m = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase);
            for (char c = 'a'; c <= 'z'; c++) m[c.ToString()] = (ushort)(0x41 + (c - 'a'));
            for (char c = '0'; c <= '9'; c++) m[c.ToString()] = (ushort)(0x30 + (c - '0'));
            for (int i = 1; i <= 24; i++) m["f" + i] = (ushort)(0x70 + (i - 1));
            for (int i = 0; i <= 9; i++) m["numpad" + i] = (ushort)(0x60 + i);

            m["enter"] = 0x0D; m["return"] = 0x0D;
            m["tab"] = 0x09;
            m["esc"] = 0x1B; m["escape"] = 0x1B;
            m["space"] = 0x20; m[" "] = 0x20;
            m["backspace"] = 0x08; m["bs"] = 0x08;
            m["delete"] = 0x2E; m["del"] = 0x2E;
            m["insert"] = 0x2D; m["ins"] = 0x2D;
            m["home"] = 0x24;
            m["end"] = 0x23;
            m["pageup"] = 0x21; m["pgup"] = 0x21;
            m["pagedown"] = 0x22; m["pgdn"] = 0x22;
            m["up"] = 0x26;
            m["down"] = 0x28;
            m["left"] = 0x25;
            m["right"] = 0x27;

            m["ctrl"] = 0x11; m["control"] = 0x11; m["lctrl"] = 0xA2; m["rctrl"] = 0xA3;
            m["shift"] = 0x10; m["lshift"] = 0xA0; m["rshift"] = 0xA1;
            m["alt"] = 0x12; m["option"] = 0x12; m["lalt"] = 0xA4; m["ralt"] = 0xA5;
            m["win"] = 0x5B; m["meta"] = 0x5B; m["cmd"] = 0x5B; m["super"] = 0x5B; m["lwin"] = 0x5B; m["rwin"] = 0x5C;

            m["capslock"] = 0x14; m["caps"] = 0x14;
            m["numlock"] = 0x90;
            m["scrolllock"] = 0x91;
            m["printscreen"] = 0x2C; m["prtsc"] = 0x2C;
            m["pause"] = 0x13;
            m["menu"] = 0x5D; m["apps"] = 0x5D;

            m["volume_up"] = 0xAF;
            m["volume_down"] = 0xAE;
            m["volume_mute"] = 0xAD;
            m["media_play_pause"] = 0xB3;
            m["media_next"] = 0xB0;
            m["media_prev"] = 0xB1;
            m["media_stop"] = 0xB2;

            m["numpad_multiply"] = 0x6A;
            m["numpad_add"] = 0x6B;
            m["numpad_subtract"] = 0x6D;
            m["numpad_decimal"] = 0x6E;
            m["numpad_divide"] = 0x6F;
            return m;
        }

        private static HashSet<ushort> BuildExtendedKeys()
        {
            HashSet<ushort> s = new HashSet<ushort>();
            ushort[] ext = new ushort[]
            {
                0x2D, 0x2E, 0x24, 0x23, 0x21, 0x22, // Insert, Delete, Home, End, PageUp, PageDown
                0x26, 0x28, 0x25, 0x27,             // Arrows
                0xA3, 0xA5, 0x5B, 0x5C, 0x5D,       // RCtrl, RAlt, LWin, RWin, Apps
                0x2C, 0x90, 0x6F,                   // PrintScreen, NumLock, NumpadDivide
                0xAD, 0xAE, 0xAF, 0xB0, 0xB1, 0xB2, 0xB3 // Volume & Media
            };
            for (int i = 0; i < ext.Length; i++) s.Add(ext[i]);
            return s;
        }

        public static Dictionary<string, object> GetCursor()
        {
            Win32.POINT pt;
            Win32.GetCursorPos(out pt);
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["x"] = pt.X;
            res["y"] = pt.Y;
            return res;
        }

        public static void EnsureTargetPointNotElevated(int x, int y)
        {
            if (Program.SelfElevated) return;
            Win32.POINT pt = new Win32.POINT();
            pt.X = x;
            pt.Y = y;
            IntPtr h = Win32.WindowFromPoint(pt);
            if (h == IntPtr.Zero) return;
            IntPtr root = Win32.GetAncestor(h, Win32.GA_ROOT);
            if (root != IntPtr.Zero) h = root;
            uint pid;
            Win32.GetWindowThreadProcessId(h, out pid);
            if (pid == 0 || (int)pid == Program.SelfPid) return;
            if (Win32.IsProcessElevated(pid))
            {
                string proc = Win32.GetProcessExeName(pid);
                throw new Exception("Target window (" + proc + ") is running as administrator (elevated); Windows blocks simulated input to elevated windows.");
            }
        }

        public static void EnsureForegroundNotElevated()
        {
            if (Program.SelfElevated) return;
            IntPtr fg = Win32.GetForegroundWindow();
            if (fg == IntPtr.Zero) return;
            uint pid;
            Win32.GetWindowThreadProcessId(fg, out pid);
            if (pid == 0 || (int)pid == Program.SelfPid) return;
            if (Win32.IsProcessElevated(pid))
            {
                string proc = Win32.GetProcessExeName(pid);
                throw new Exception("Foreground window (" + proc + ") is running as administrator (elevated); Windows blocks simulated input to elevated windows.");
            }
        }

        private static void ToAbsoluteCoords(int x, int y, out int dx, out int dy)
        {
            Win32.RECT v = ScreenOps.GetVirtualScreenRect();
            int vw = Math.Max(1, v.Right - v.Left);
            int vh = Math.Max(1, v.Bottom - v.Top);
            // Offset by +0.5 pixel so Win32's integer truncation lands on the exact physical pixel.
            dx = (int)Math.Floor(((double)(x - v.Left) + 0.5) * 65536.0 / (double)vw);
            dy = (int)Math.Floor(((double)(y - v.Top) + 0.5) * 65536.0 / (double)vh);
            if (dx < 0) dx = 0;
            if (dx > 65535) dx = 65535;
            if (dy < 0) dy = 0;
            if (dy > 65535) dy = 65535;
        }

        private static void SendChecked(Win32.INPUT[] inputs, bool throwOnFail)
        {
            if (inputs == null || inputs.Length == 0) return;
            uint sent = Win32.SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(Win32.INPUT)));
            if (sent == 0 && throwOnFail)
            {
                int err = Marshal.GetLastWin32Error();
                throw new Exception("Windows blocked simulated input (SendInput failed, error " + err + "; target window may be elevated or desktop locked/inactive)");
            }
        }

        public static void MoveMouseInstant(int x, int y)
        {
            int dx, dy;
            ToAbsoluteCoords(x, y, out dx, out dy);
            Win32.INPUT[] inp = new Win32.INPUT[1];
            inp[0].type = Win32.INPUT_MOUSE;
            inp[0].U.mi.dx = dx;
            inp[0].U.mi.dy = dy;
            inp[0].U.mi.dwFlags = Win32.MOUSEEVENTF_MOVE | Win32.MOUSEEVENTF_ABSOLUTE | Win32.MOUSEEVENTF_VIRTUALDESK;
            SendChecked(inp, true);
        }

        public static void MoveMouseSmooth(int toX, int toY, int durationMs)
        {
            if (durationMs <= 0)
            {
                MoveMouseInstant(toX, toY);
                return;
            }
            Win32.POINT start;
            Win32.GetCursorPos(out start);
            if (start.X == toX && start.Y == toY)
            {
                MoveMouseInstant(toX, toY);
                return;
            }

            Stopwatch sw = Stopwatch.StartNew();
            int lastX = start.X;
            int lastY = start.Y;
            while (true)
            {
                double elapsed = sw.Elapsed.TotalMilliseconds;
                double t = elapsed / (double)durationMs;
                if (t >= 1.0) break;
                // Smoothstep ease-in-out
                double e = t * t * (3.0 - 2.0 * t);
                int cx = (int)Math.Round(start.X + (toX - start.X) * e);
                int cy = (int)Math.Round(start.Y + (toY - start.Y) * e);
                if (cx != lastX || cy != lastY)
                {
                    MoveMouseInstant(cx, cy);
                    lastX = cx;
                    lastY = cy;
                }
                Thread.Sleep(8);
            }
            MoveMouseInstant(toX, toY);
        }

        private static void SendMouseFlag(uint flag, uint mouseData)
        {
            SendMouseFlag(flag, mouseData, true);
        }

        private static void SendMouseFlag(uint flag, uint mouseData, bool throwOnFail)
        {
            Win32.INPUT[] inp = new Win32.INPUT[1];
            inp[0].type = Win32.INPUT_MOUSE;
            inp[0].U.mi.mouseData = mouseData;
            inp[0].U.mi.dwFlags = flag;
            SendChecked(inp, throwOnFail);
        }

        private static void GetButtonFlags(string button, out uint downFlag, out uint upFlag)
        {
            switch ((button ?? "left").ToLowerInvariant())
            {
                case "left":
                    downFlag = Win32.MOUSEEVENTF_LEFTDOWN;
                    upFlag = Win32.MOUSEEVENTF_LEFTUP;
                    break;
                case "right":
                    downFlag = Win32.MOUSEEVENTF_RIGHTDOWN;
                    upFlag = Win32.MOUSEEVENTF_RIGHTUP;
                    break;
                case "middle":
                    downFlag = Win32.MOUSEEVENTF_MIDDLEDOWN;
                    upFlag = Win32.MOUSEEVENTF_MIDDLEUP;
                    break;
                default:
                    throw new Exception("Unknown mouse button: " + button);
            }
        }

        public static void ClickAt(int x, int y, string button)
        {
            EnsureTargetPointNotElevated(x, y);
            uint downFlag, upFlag;
            GetButtonFlags(button, out downFlag, out upFlag);
            MoveMouseInstant(x, y);
            Thread.Sleep(10);
            SendMouseFlag(downFlag, 0);
            Thread.Sleep(15);
            SendMouseFlag(upFlag, 0);
        }

        public static Dictionary<string, object> Mouse(Dictionary<string, object> args)
        {
            string action = Args.GetString(args, "action", "").ToLowerInvariant();
            if (string.IsNullOrEmpty(action)) throw new Exception("Missing mouse action");

            string button = Args.GetString(args, "button", "left");
            bool hasXY = Args.Has(args, "x") && Args.Has(args, "y");
            Win32.POINT cur;
            Win32.GetCursorPos(out cur);
            int x = hasXY ? Args.GetInt(args, "x", cur.X) : cur.X;
            int y = hasXY ? Args.GetInt(args, "y", cur.Y) : cur.Y;

            // Check elevation before performing any input.
            EnsureTargetPointNotElevated(x, y);
            if (action == "drag")
            {
                if (!Args.Has(args, "to_x") || !Args.Has(args, "to_y"))
                {
                    throw new Exception("drag requires to_x and to_y");
                }
                EnsureTargetPointNotElevated(Args.GetInt(args, "to_x", x), Args.GetInt(args, "to_y", y));
            }

            List<ushort> heldMods = ParseModifierList(Args.GetList(args, "modifiers"));
            List<ushort> pressedMods = new List<ushort>();
            try
            {
                for (int i = 0; i < heldMods.Count; i++)
                {
                    SendVk(heldMods[i], false);
                    pressedMods.Add(heldMods[i]);
                }

                uint downFlag, upFlag;
                GetButtonFlags(button, out downFlag, out upFlag);

                switch (action)
                {
                    case "move":
                    {
                        int dur = Args.GetInt(args, "duration_ms", 0);
                        MoveMouseSmooth(x, y, dur);
                        break;
                    }
                    case "click":
                    {
                        if (hasXY)
                        {
                            MoveMouseInstant(x, y);
                            Thread.Sleep(10);
                        }
                        SendMouseFlag(downFlag, 0);
                        Thread.Sleep(15);
                        SendMouseFlag(upFlag, 0);
                        break;
                    }
                    case "double_click":
                    case "triple_click":
                    {
                        int count = (action == "triple_click") ? 3 : 2;
                        uint dblMs = Win32.GetDoubleClickTime();
                        int gap = (int)Math.Min(Math.Max(dblMs / 5, 30u), 80u);
                        if (hasXY)
                        {
                            MoveMouseInstant(x, y);
                            Thread.Sleep(10);
                        }
                        for (int c = 0; c < count; c++)
                        {
                            SendMouseFlag(downFlag, 0);
                            Thread.Sleep(15);
                            SendMouseFlag(upFlag, 0);
                            if (c + 1 < count) Thread.Sleep(gap);
                        }
                        break;
                    }
                    case "down":
                    {
                        if (hasXY)
                        {
                            MoveMouseInstant(x, y);
                            Thread.Sleep(10);
                        }
                        SendMouseFlag(downFlag, 0);
                        break;
                    }
                    case "up":
                    {
                        if (hasXY)
                        {
                            MoveMouseInstant(x, y);
                            Thread.Sleep(10);
                        }
                        SendMouseFlag(upFlag, 0);
                        break;
                    }
                    case "drag":
                    {
                        int toX = Args.GetInt(args, "to_x", x);
                        int toY = Args.GetInt(args, "to_y", y);
                        int dur = Args.GetInt(args, "duration_ms", 300);
                        if (hasXY)
                        {
                            MoveMouseInstant(x, y);
                            Thread.Sleep(15);
                        }
                        SendMouseFlag(downFlag, 0);
                        try
                        {
                            Thread.Sleep(30);
                            MoveMouseSmooth(toX, toY, dur);
                            Thread.Sleep(30);
                        }
                        finally
                        {
                            SendMouseFlag(upFlag, 0, false);
                        }
                        break;
                    }
                    case "scroll":
                    {
                        if (hasXY)
                        {
                            MoveMouseInstant(x, y);
                            Thread.Sleep(10);
                        }
                        double amount = Args.GetDouble(args, "amount", 3.0);
                        bool horizontal = Args.GetBool(args, "horizontal", false);
                        // Windows vertical WHEEL uses negative for down; horizontal HWHEEL uses positive for right.
                        int delta = horizontal
                            ? (int)Math.Round(amount * 120.0)
                            : (int)Math.Round(-amount * 120.0);
                        if (delta != 0)
                        {
                            uint flag = horizontal ? Win32.MOUSEEVENTF_HWHEEL : Win32.MOUSEEVENTF_WHEEL;
                            SendMouseFlag(flag, unchecked((uint)delta));
                        }
                        break;
                    }
                    default:
                        throw new Exception("Unknown mouse action: " + action);
                }
            }
            finally
            {
                for (int i = pressedMods.Count - 1; i >= 0; i--)
                {
                    SendVk(pressedMods[i], true, false);
                }
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["cursor"] = GetCursor();
            return res;
        }

        private static List<ushort> ParseModifierList(List<object> raw)
        {
            List<ushort> result = new List<ushort>();
            if (raw == null) return result;
            for (int i = 0; i < raw.Count; i++)
            {
                string name = Convert.ToString(raw[i] ?? "").Trim();
                if (name.Length == 0) continue;
                ushort vk;
                byte shift;
                ResolveKey(name, out vk, out shift);
                if (!result.Contains(vk)) result.Add(vk);
            }
            return result;
        }

        private static void ResolveKey(string token, out ushort vk, out byte shiftState)
        {
            shiftState = 0;
            if (token == " ")
            {
                vk = 0x20;
                return;
            }
            string t = token.Trim();
            if (t.Length == 0) throw new Exception("Empty key name");

            if (NamedKeys.TryGetValue(t, out vk))
            {
                return;
            }

            // Punctuation aliases
            string lower = t.ToLowerInvariant();
            char? aliasChar = null;
            if (lower == "plus") aliasChar = '+';
            else if (lower == "minus") aliasChar = '-';
            else if (lower == "equal" || lower == "equals") aliasChar = '=';
            else if (lower == "comma") aliasChar = ',';
            else if (lower == "period" || lower == "dot") aliasChar = '.';
            else if (lower == "slash") aliasChar = '/';
            else if (lower == "backslash") aliasChar = '\\';
            else if (lower == "semicolon") aliasChar = ';';
            else if (lower == "quote" || lower == "apostrophe") aliasChar = '\'';
            else if (lower == "backtick" || lower == "grave") aliasChar = '`';
            else if (lower == "bracketleft") aliasChar = '[';
            else if (lower == "bracketright") aliasChar = ']';

            char ch;
            if (aliasChar.HasValue)
            {
                ch = aliasChar.Value;
            }
            else if (t.Length == 1)
            {
                ch = t[0];
            }
            else
            {
                throw new Exception("Unknown key name: " + token);
            }

            IntPtr fg = Win32.GetForegroundWindow();
            uint dummyPid;
            uint fgThread = fg != IntPtr.Zero ? Win32.GetWindowThreadProcessId(fg, out dummyPid) : 0;
            IntPtr hkl = Win32.GetKeyboardLayout(fgThread);
            if (hkl == IntPtr.Zero) hkl = Win32.GetKeyboardLayout(0);

            short scanned = Win32.VkKeyScanEx(ch, hkl);
            if (scanned == -1)
            {
                throw new Exception("Key not available on current keyboard layout: " + token);
            }
            vk = (ushort)(scanned & 0xFF);
            shiftState = (byte)((scanned >> 8) & 0xFF);
        }

        private static List<string> SplitChord(string chord)
        {
            List<string> parts = new List<string>();
            if (chord == "+")
            {
                parts.Add("+");
                return parts;
            }
            int i = 0;
            StringBuilder cur = new StringBuilder();
            while (i < chord.Length)
            {
                if (chord[i] == '+')
                {
                    if (cur.Length > 0)
                    {
                        parts.Add(cur.ToString());
                        cur.Length = 0;
                    }
                    else
                    {
                        // Leading or doubled '+' means a literal '+' key (e.g. "ctrl++").
                        parts.Add("+");
                    }
                }
                else
                {
                    cur.Append(chord[i]);
                }
                i++;
            }
            if (cur.Length > 0) parts.Add(cur.ToString());
            return parts;
        }

        private static void SendVk(ushort vk, bool keyUp)
        {
            SendVk(vk, keyUp, true);
        }

        private static void SendVk(ushort vk, bool keyUp, bool throwOnFail)
        {
            Win32.INPUT[] inp = new Win32.INPUT[1];
            inp[0].type = Win32.INPUT_KEYBOARD;
            inp[0].U.ki.wVk = vk;
            inp[0].U.ki.wScan = (ushort)Win32.MapVirtualKey(vk, 0);
            uint flags = 0;
            if (ExtendedKeys.Contains(vk)) flags |= Win32.KEYEVENTF_EXTENDEDKEY;
            if (keyUp) flags |= Win32.KEYEVENTF_KEYUP;
            inp[0].U.ki.dwFlags = flags;
            SendChecked(inp, throwOnFail);
        }

        public static Dictionary<string, object> Key(Dictionary<string, object> args)
        {
            EnsureForegroundNotElevated();

            List<string> chords = new List<string>();
            object rawKeys;
            if (!args.TryGetValue("keys", out rawKeys) || rawKeys == null)
            {
                throw new Exception("Missing keys");
            }
            if (rawKeys is string)
            {
                chords.Add((string)rawKeys);
            }
            else if (rawKeys is IEnumerable)
            {
                foreach (object item in (IEnumerable)rawKeys)
                {
                    string s = Convert.ToString(item ?? "");
                    if (s.Length > 0) chords.Add(s);
                }
            }
            else
            {
                throw new Exception("keys must be a string or an array of strings");
            }
            if (chords.Count == 0) throw new Exception("keys cannot be empty");

            int repeat = Args.GetInt(args, "repeat", 1);
            if (repeat < 1) repeat = 1;
            int holdMs = Args.GetInt(args, "hold_ms", 0);
            if (holdMs < 0) holdMs = 0;

            for (int r = 0; r < repeat; r++)
            {
                for (int c = 0; c < chords.Count; c++)
                {
                    SendChord(chords[c], holdMs);
                    if (c + 1 < chords.Count || r + 1 < repeat)
                    {
                        Thread.Sleep(15);
                    }
                }
            }

            return new Dictionary<string, object>();
        }

        private static void SendChord(string chord, int holdMs)
        {
            List<string> tokens = SplitChord(chord);
            if (tokens.Count == 0) throw new Exception("Empty key chord");

            List<ushort> vks = new List<ushort>();
            for (int i = 0; i < tokens.Count; i++)
            {
                ushort vk;
                byte shift;
                ResolveKey(tokens[i], out vk, out shift);
                // If punctuation via VkKeyScanEx needs Shift/Ctrl/Alt, inject them before the key.
                if ((shift & 1) != 0 && !vks.Contains(0x10)) vks.Add(0x10);
                if ((shift & 2) != 0 && !vks.Contains(0x11)) vks.Add(0x11);
                if ((shift & 4) != 0 && !vks.Contains(0x12)) vks.Add(0x12);
                vks.Add(vk);
            }

            List<ushort> pressed = new List<ushort>();
            try
            {
                // Press modifiers first, then the final key.
                for (int i = 0; i < vks.Count; i++)
                {
                    SendVk(vks[i], false);
                    pressed.Add(vks[i]);
                    if (i + 1 < vks.Count) Thread.Sleep(5);
                }
                if (holdMs > 0) Thread.Sleep(holdMs);
            }
            finally
            {
                for (int i = pressed.Count - 1; i >= 0; i--)
                {
                    SendVk(pressed[i], true, false);
                }
            }
        }

        public static Dictionary<string, object> TypeText(Dictionary<string, object> args)
        {
            EnsureForegroundNotElevated();

            if (!Args.Has(args, "text")) throw new Exception("Missing text");
            string raw = Args.GetString(args, "text", "");
            int delayMs = Args.GetInt(args, "delay_ms", 0);
            if (delayMs < 0) delayMs = 0;

            // Normalize CRLF/CR to LF so Windows does not receive double Enter presses.
            string text = raw.Replace("\r\n", "\n").Replace("\r", "\n");
            int typed = 0;

            if (delayMs > 0)
            {
                for (int i = 0; i < text.Length; i++)
                {
                    char c = text[i];
                    if (c == '\n')
                    {
                        SendVk(0x0D, false);
                        SendVk(0x0D, true);
                        typed++;
                    }
                    else if (c == '\t')
                    {
                        SendVk(0x09, false);
                        SendVk(0x09, true);
                        typed++;
                    }
                    else if (char.IsHighSurrogate(c) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]))
                    {
                        Win32.INPUT[] pair = new Win32.INPUT[4];
                        FillUnicodePair(pair, 0, c);
                        FillUnicodePair(pair, 2, text[i + 1]);
                        SendChecked(pair, true);
                        i++;
                        typed += 2;
                    }
                    else
                    {
                        Win32.INPUT[] one = new Win32.INPUT[2];
                        FillUnicodePair(one, 0, c);
                        SendChecked(one, true);
                        typed++;
                    }
                    if (i + 1 < text.Length) Thread.Sleep(delayMs);
                }
            }
            else
            {
                // Batch up to 64 INPUT events per SendInput call while keeping surrogate pairs atomic.
                List<Win32.INPUT> batch = new List<Win32.INPUT>(64);
                int i = 0;
                while (i < text.Length)
                {
                    char c = text[i];
                    int needed = (char.IsHighSurrogate(c) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1])) ? 4 : 2;
                    if (batch.Count + needed > 64)
                    {
                        FlushInputs(batch);
                        Thread.Sleep(1);
                    }

                    if (c == '\n')
                    {
                        AppendVkPair(batch, 0x0D);
                        typed++;
                        i++;
                    }
                    else if (c == '\t')
                    {
                        AppendVkPair(batch, 0x09);
                        typed++;
                        i++;
                    }
                    else if (needed == 4)
                    {
                        AppendUnicodePair(batch, c);
                        AppendUnicodePair(batch, text[i + 1]);
                        typed += 2;
                        i += 2;
                    }
                    else
                    {
                        AppendUnicodePair(batch, c);
                        typed++;
                        i++;
                    }
                }
                if (batch.Count > 0) FlushInputs(batch);
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["typed"] = typed;
            return res;
        }

        private static void FillUnicodePair(Win32.INPUT[] arr, int offset, char ch)
        {
            arr[offset].type = Win32.INPUT_KEYBOARD;
            arr[offset].U.ki.wVk = 0;
            arr[offset].U.ki.wScan = (ushort)ch;
            arr[offset].U.ki.dwFlags = Win32.KEYEVENTF_UNICODE;

            arr[offset + 1].type = Win32.INPUT_KEYBOARD;
            arr[offset + 1].U.ki.wVk = 0;
            arr[offset + 1].U.ki.wScan = (ushort)ch;
            arr[offset + 1].U.ki.dwFlags = Win32.KEYEVENTF_UNICODE | Win32.KEYEVENTF_KEYUP;
        }

        private static void AppendUnicodePair(List<Win32.INPUT> list, char ch)
        {
            Win32.INPUT down = new Win32.INPUT();
            down.type = Win32.INPUT_KEYBOARD;
            down.U.ki.wVk = 0;
            down.U.ki.wScan = (ushort)ch;
            down.U.ki.dwFlags = Win32.KEYEVENTF_UNICODE;
            list.Add(down);

            Win32.INPUT up = new Win32.INPUT();
            up.type = Win32.INPUT_KEYBOARD;
            up.U.ki.wVk = 0;
            up.U.ki.wScan = (ushort)ch;
            up.U.ki.dwFlags = Win32.KEYEVENTF_UNICODE | Win32.KEYEVENTF_KEYUP;
            list.Add(up);
        }

        private static void AppendVkPair(List<Win32.INPUT> list, ushort vk)
        {
            ushort scan = (ushort)Win32.MapVirtualKey(vk, 0);
            Win32.INPUT down = new Win32.INPUT();
            down.type = Win32.INPUT_KEYBOARD;
            down.U.ki.wVk = vk;
            down.U.ki.wScan = scan;
            down.U.ki.dwFlags = 0;
            list.Add(down);

            Win32.INPUT up = new Win32.INPUT();
            up.type = Win32.INPUT_KEYBOARD;
            up.U.ki.wVk = vk;
            up.U.ki.wScan = scan;
            up.U.ki.dwFlags = Win32.KEYEVENTF_KEYUP;
            list.Add(up);
        }

        private static void FlushInputs(List<Win32.INPUT> batch)
        {
            if (batch.Count == 0) return;
            Win32.INPUT[] arr = batch.ToArray();
            batch.Clear();
            SendChecked(arr, true);
        }
    }

    internal static class UiaOps
    {
        private const int UiaTimeoutMs = 8000;
        private const int UiaSoftDeadlineMs = 7500;
        private static readonly object RefLock = new object();
        private static readonly Dictionary<int, AutomationElement> Refs = new Dictionary<int, AutomationElement>();
        private static int _nextRef = 1;

        private static readonly HashSet<string> InteractiveTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Button", "CheckBox", "ComboBox", "Edit", "Hyperlink",
            "ListItem", "MenuItem", "RadioButton", "Slider", "Spinner",
            "SplitButton", "TabItem", "TreeItem", "DataItem", "Document"
        };

        private sealed class TreeQueueNode
        {
            public AutomationElement Element;
            public int Depth;
            public int? ParentRef;
        }

        private sealed class FindMatch
        {
            public AutomationElement Element;
            public Dictionary<string, object> Info;
            public int Score;
        }

        private sealed class CancelFlag
        {
            public volatile bool Cancelled;
        }

        private static CacheRequest BuildCacheRequest()
        {
            CacheRequest cr = new CacheRequest();
            cr.AutomationElementMode = AutomationElementMode.Full;
            cr.TreeScope = TreeScope.Element;
            cr.Add(AutomationElement.ControlTypeProperty);
            cr.Add(AutomationElement.NameProperty);
            cr.Add(AutomationElement.AutomationIdProperty);
            cr.Add(AutomationElement.ClassNameProperty);
            cr.Add(AutomationElement.BoundingRectangleProperty);
            cr.Add(AutomationElement.IsEnabledProperty);
            cr.Add(AutomationElement.IsOffscreenProperty);
            cr.Add(AutomationElement.HasKeyboardFocusProperty);
            cr.Add(AutomationElement.IsPasswordProperty);
            cr.Add(AutomationElement.NativeWindowHandleProperty);
            cr.Add(AutomationElement.IsInvokePatternAvailableProperty);
            cr.Add(AutomationElement.IsTogglePatternAvailableProperty);
            cr.Add(AutomationElement.IsValuePatternAvailableProperty);
            cr.Add(AutomationElement.IsExpandCollapsePatternAvailableProperty);
            cr.Add(AutomationElement.IsSelectionItemPatternAvailableProperty);
            cr.Add(AutomationElement.IsScrollPatternAvailableProperty);
            cr.Add(AutomationElement.IsScrollItemPatternAvailableProperty);
            cr.Add(AutomationElement.IsRangeValuePatternAvailableProperty);
            cr.Add(AutomationElement.IsTextPatternAvailableProperty);
            cr.Add(TogglePattern.ToggleStateProperty);
            cr.Add(ExpandCollapsePattern.ExpandCollapseStateProperty);
            cr.Add(SelectionItemPattern.IsSelectedProperty);
            return cr;
        }

        private static int RegisterRef(AutomationElement el)
        {
            lock (RefLock)
            {
                int id = _nextRef++;
                Refs[id] = el;
                return id;
            }
        }

        private static void ClearRefs()
        {
            lock (RefLock)
            {
                Refs.Clear();
            }
        }

        private static AutomationElement LookupRef(int id)
        {
            lock (RefLock)
            {
                AutomationElement el;
                if (Refs.TryGetValue(id, out el)) return el;
                return null;
            }
        }

        private static object SafeProp(AutomationElement el, AutomationProperty prop, bool useCached)
        {
            try
            {
                return useCached
                    ? el.GetCachedPropertyValue(prop, true)
                    : el.GetCurrentPropertyValue(prop, true);
            }
            catch
            {
                return AutomationElement.NotSupported;
            }
        }

        private static bool SafeBoolProp(AutomationElement el, AutomationProperty prop, bool useCached, bool defVal)
        {
            object v = SafeProp(el, prop, useCached);
            if (v is bool) return (bool)v;
            return defVal;
        }

        private static string SafeStringProp(AutomationElement el, AutomationProperty prop, bool useCached)
        {
            object v = SafeProp(el, prop, useCached);
            if (v == null || v == AutomationElement.NotSupported) return "";
            return Convert.ToString(v) ?? "";
        }

        private static string FormatControlType(object ctObj)
        {
            ControlType ct = ctObj as ControlType;
            if (ct == null) return "Custom";
            string prog = ct.ProgrammaticName ?? "Custom";
            if (prog.StartsWith("ControlType.", StringComparison.Ordinal))
            {
                return prog.Substring("ControlType.".Length);
            }
            return prog;
        }

        private static Dictionary<string, object> ExtractElementInfo(
            AutomationElement el,
            int refId,
            int? parentRef,
            int depth,
            bool useCached,
            out bool isInteractive)
        {
            string typeName = FormatControlType(SafeProp(el, AutomationElement.ControlTypeProperty, useCached));
            string name = SafeStringProp(el, AutomationElement.NameProperty, useCached);
            string autoId = SafeStringProp(el, AutomationElement.AutomationIdProperty, useCached);
            string className = SafeStringProp(el, AutomationElement.ClassNameProperty, useCached);
            bool enabled = SafeBoolProp(el, AutomationElement.IsEnabledProperty, useCached, true);
            bool offscreen = SafeBoolProp(el, AutomationElement.IsOffscreenProperty, useCached, false);
            bool focused = SafeBoolProp(el, AutomationElement.HasKeyboardFocusProperty, useCached, false);
            bool password = SafeBoolProp(el, AutomationElement.IsPasswordProperty, useCached, false);

            int x = 0, y = 0, w = 0, h = 0;
            object rectObj = SafeProp(el, AutomationElement.BoundingRectangleProperty, useCached);
            if (rectObj is Rect)
            {
                Rect r = (Rect)rectObj;
                if (!r.IsEmpty && !double.IsInfinity(r.X) && !double.IsNaN(r.X) && !double.IsInfinity(r.Width) && !double.IsNaN(r.Width))
                {
                    x = (int)Math.Round(r.X);
                    y = (int)Math.Round(r.Y);
                    w = Math.Max(0, (int)Math.Round(r.Width));
                    h = Math.Max(0, (int)Math.Round(r.Height));
                }
            }

            List<string> patterns = new List<string>();
            bool hasInvoke = SafeBoolProp(el, AutomationElement.IsInvokePatternAvailableProperty, useCached, false);
            bool hasToggle = SafeBoolProp(el, AutomationElement.IsTogglePatternAvailableProperty, useCached, false);
            bool hasValue = SafeBoolProp(el, AutomationElement.IsValuePatternAvailableProperty, useCached, false);
            bool hasExpand = SafeBoolProp(el, AutomationElement.IsExpandCollapsePatternAvailableProperty, useCached, false);
            bool hasSelect = SafeBoolProp(el, AutomationElement.IsSelectionItemPatternAvailableProperty, useCached, false);
            bool hasScroll = SafeBoolProp(el, AutomationElement.IsScrollPatternAvailableProperty, useCached, false);
            bool hasScrollItem = SafeBoolProp(el, AutomationElement.IsScrollItemPatternAvailableProperty, useCached, false);
            bool hasRange = SafeBoolProp(el, AutomationElement.IsRangeValuePatternAvailableProperty, useCached, false);
            bool hasText = SafeBoolProp(el, AutomationElement.IsTextPatternAvailableProperty, useCached, false);

            if (hasInvoke) patterns.Add("invoke");
            if (hasToggle) patterns.Add("toggle");
            if (hasValue) patterns.Add("value");
            if (hasExpand) patterns.Add("expandcollapse");
            if (hasSelect) patterns.Add("selectionitem");
            if (hasScroll) patterns.Add("scroll");
            if (hasScrollItem) patterns.Add("scrollitem");
            if (hasRange) patterns.Add("rangevalue");
            if (hasText) patterns.Add("text");

            isInteractive = hasInvoke || hasToggle || hasValue || hasExpand || hasSelect || hasRange
                || focused || InteractiveTypes.Contains(typeName);

            Dictionary<string, object> info = new Dictionary<string, object>();
            if (refId > 0) info["ref"] = refId;
            if (parentRef.HasValue) info["parent"] = parentRef.Value;
            if (depth >= 0) info["depth"] = depth;
            info["type"] = typeName;
            info["name"] = name;
            info["automationId"] = autoId;
            info["className"] = className;
            info["x"] = x;
            info["y"] = y;
            info["width"] = w;
            info["height"] = h;
            info["enabled"] = enabled;
            info["offscreen"] = offscreen;
            info["focused"] = focused;
            info["password"] = password;

            // Never expose password box values over IPC.
            if (!password)
            {
                if (hasValue)
                {
                    object valObj = SafeProp(el, ValuePattern.ValueProperty, false);
                    if (valObj != null && valObj != AutomationElement.NotSupported)
                    {
                        string valStr = Convert.ToString(valObj) ?? "";
                        if (valStr.Length > 4000) valStr = valStr.Substring(0, 4000);
                        info["value"] = valStr;
                    }
                }
                else if (hasText)
                {
                    try
                    {
                        object tpObj;
                        if (el.TryGetCurrentPattern(TextPattern.Pattern, out tpObj) && tpObj is TextPattern)
                        {
                            string txt = ((TextPattern)tpObj).DocumentRange.GetText(4000) ?? "";
                            info["value"] = txt;
                        }
                    }
                    catch { }
                }
            }

            if (hasToggle)
            {
                object togObj = SafeProp(el, TogglePattern.ToggleStateProperty, useCached);
                if (togObj is ToggleState)
                {
                    ToggleState ts = (ToggleState)togObj;
                    if (ts == ToggleState.On) info["toggle"] = "on";
                    else if (ts == ToggleState.Off) info["toggle"] = "off";
                    else info["toggle"] = "indeterminate";
                }
            }

            if (hasExpand)
            {
                object expObj = SafeProp(el, ExpandCollapsePattern.ExpandCollapseStateProperty, useCached);
                if (expObj is ExpandCollapseState)
                {
                    ExpandCollapseState es = (ExpandCollapseState)expObj;
                    if (es != ExpandCollapseState.LeafNode)
                    {
                        info["expanded"] = (es == ExpandCollapseState.Expanded || es == ExpandCollapseState.PartiallyExpanded);
                    }
                }
            }

            if (hasSelect)
            {
                object selObj = SafeProp(el, SelectionItemPattern.IsSelectedProperty, useCached);
                if (selObj is bool)
                {
                    info["selected"] = (bool)selObj;
                }
            }

            info["patterns"] = patterns;
            return info;
        }

        private static IntPtr ResolveTopHwnd(AutomationElement el)
        {
            if (el == null) return IntPtr.Zero;
            try
            {
                AutomationElement cur = el;
                TreeWalker walker = TreeWalker.ControlViewWalker;
                for (int i = 0; i < 32 && cur != null; i++)
                {
                    object nh = SafeProp(cur, AutomationElement.NativeWindowHandleProperty, false);
                    if (nh is int && (int)nh != 0)
                    {
                        IntPtr h = new IntPtr((int)nh);
                        IntPtr root = Win32.GetAncestor(h, Win32.GA_ROOT);
                        return root != IntPtr.Zero ? root : h;
                    }
                    AutomationElement parent = walker.GetParent(cur);
                    if (parent == null || parent == AutomationElement.RootElement) break;
                    cur = parent;
                }
            }
            catch { }
            return IntPtr.Zero;
        }

        public static Dictionary<string, object> ElementTree(Dictionary<string, object> args)
        {
            int maxDepth = Args.GetInt(args, "depth", 6);
            if (maxDepth < 0) maxDepth = 0;
            if (maxDepth > 12) maxDepth = 12;

            int maxElements = Args.GetInt(args, "max", 300);
            if (maxElements < 1) maxElements = 1;
            if (maxElements > 5000) maxElements = 5000;

            bool interactiveOnly = Args.GetBool(args, "interactive_only", false);

            ClearRefs();

            object stateLock = new object();
            List<object> collected = new List<object>();
            Dictionary<string, object> windowInfo = null;
            bool truncated = false;
            string workerError = null;
            CancelFlag cancel = new CancelFlag();

            Thread t = new Thread(delegate()
            {
                try
                {
                    Stopwatch sw = Stopwatch.StartNew();
                    CacheRequest cr = BuildCacheRequest();
                    AutomationElement root = null;
                    IntPtr targetHwnd = IntPtr.Zero;

                    if (Args.Has(args, "hwnd"))
                    {
                        long hv = Args.GetLong(args, "hwnd", 0);
                        targetHwnd = new IntPtr(hv);
                        if (targetHwnd == IntPtr.Zero || !Win32.IsWindow(targetHwnd))
                        {
                            workerError = "Window not found: " + hv;
                            return;
                        }
                        root = AutomationElement.FromHandle(targetHwnd);
                    }
                    else if (Args.Has(args, "point"))
                    {
                        Dictionary<string, object> pt = Args.GetDict(args, "point");
                        if (pt == null)
                        {
                            workerError = "point must be an object with x and y";
                            return;
                        }
                        double px = Args.GetDouble(pt, "x", 0);
                        double py = Args.GetDouble(pt, "y", 0);
                        root = AutomationElement.FromPoint(new System.Windows.Point(px, py));
                        targetHwnd = ResolveTopHwnd(root);
                    }
                    else
                    {
                        targetHwnd = WindowOps.GetEffectiveForegroundHwnd();
                        if (targetHwnd != IntPtr.Zero)
                        {
                            root = AutomationElement.FromHandle(targetHwnd);
                        }
                        else
                        {
                            try
                            {
                                root = AutomationElement.FocusedElement;
                                targetHwnd = ResolveTopHwnd(root);
                            }
                            catch { }
                        }
                    }

                    if (targetHwnd != IntPtr.Zero && Win32.IsWindow(targetHwnd))
                    {
                        Dictionary<string, object> wi = WindowOps.BuildWindowInfo(targetHwnd, WindowOps.GetEffectiveForegroundHwnd(), 0, null, null);
                        lock (stateLock) { windowInfo = wi; }
                    }

                    if (root == null) return;

                    bool rootCached = false;
                    try
                    {
                        root = root.GetUpdatedCache(cr);
                        rootCached = true;
                    }
                    catch { }

                    TreeWalker walker = TreeWalker.ControlViewWalker;
                    Queue<TreeQueueNode> q = new Queue<TreeQueueNode>();
                    TreeQueueNode rootNode = new TreeQueueNode();
                    rootNode.Element = root;
                    rootNode.Depth = 0;
                    rootNode.ParentRef = null;
                    q.Enqueue(rootNode);
                    bool first = true;

                    while (q.Count > 0 && !cancel.Cancelled)
                    {
                        if (sw.ElapsedMilliseconds >= UiaSoftDeadlineMs)
                        {
                            lock (stateLock) { truncated = true; }
                            cancel.Cancelled = true;
                            break;
                        }

                        TreeQueueNode cur = q.Dequeue();
                        bool useCached = first ? rootCached : true;
                        first = false;

                        bool isInteractive;
                        Dictionary<string, object> info;
                        try
                        {
                            info = ExtractElementInfo(cur.Element, 0, cur.ParentRef, cur.Depth, useCached, out isInteractive);
                        }
                        catch
                        {
                            continue;
                        }

                        int? nextParentRef = cur.ParentRef;
                        if (!interactiveOnly || isInteractive)
                        {
                            int countNow;
                            lock (stateLock) { countNow = collected.Count; }
                            if (countNow >= maxElements)
                            {
                                lock (stateLock) { truncated = true; }
                                break;
                            }
                            int refId = RegisterRef(cur.Element);
                            info["ref"] = refId;
                            if (cur.ParentRef.HasValue) info["parent"] = cur.ParentRef.Value;
                            else info["parent"] = null;
                            lock (stateLock) { collected.Add(info); }
                            nextParentRef = refId;
                        }

                        if (cur.Depth < maxDepth)
                        {
                            AutomationElement child = null;
                            try { child = walker.GetFirstChild(cur.Element, cr); }
                            catch { child = null; }

                            while (child != null && !cancel.Cancelled)
                            {
                                if (sw.ElapsedMilliseconds >= UiaSoftDeadlineMs)
                                {
                                    lock (stateLock) { truncated = true; }
                                    cancel.Cancelled = true;
                                    break;
                                }
                                TreeQueueNode childNode = new TreeQueueNode();
                                childNode.Element = child;
                                childNode.Depth = cur.Depth + 1;
                                childNode.ParentRef = nextParentRef;
                                q.Enqueue(childNode);

                                try { child = walker.GetNextSibling(child, cr); }
                                catch { child = null; }
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    workerError = ex.Message;
                }
            });
            t.IsBackground = true;
            t.Start();

            bool finished = t.Join(UiaTimeoutMs);
            bool timedOut = !finished || cancel.Cancelled;
            if (!finished) cancel.Cancelled = true;

            if (workerError != null) throw new Exception(workerError);

            Dictionary<string, object> res = new Dictionary<string, object>();
            lock (stateLock)
            {
                res["window"] = windowInfo;
                res["elements"] = new List<object>(collected);
                res["truncated"] = truncated || timedOut;
            }
            if (timedOut)
            {
                res["warning"] = "UI Automation timed out after " + (UiaTimeoutMs / 1000) + "s; returning partial results";
            }
            return res;
        }

        public static Dictionary<string, object> ElementAt(Dictionary<string, object> args)
        {
            if (!Args.Has(args, "x") || !Args.Has(args, "y"))
            {
                throw new Exception("element_at requires x and y");
            }
            double x = Args.GetDouble(args, "x", 0);
            double y = Args.GetDouble(args, "y", 0);

            return RunSingleElementQuery(delegate()
            {
                AutomationElement el = AutomationElement.FromPoint(new System.Windows.Point(x, y));
                if (el == null) return null;
                CacheRequest cr = BuildCacheRequest();
                bool cached = false;
                try { el = el.GetUpdatedCache(cr); cached = true; } catch { }
                int refId = RegisterRef(el);
                bool unused;
                return ExtractElementInfo(el, refId, null, -1, cached, out unused);
            });
        }

        public static Dictionary<string, object> FocusedElement()
        {
            return RunSingleElementQuery(delegate()
            {
                AutomationElement el = AutomationElement.FocusedElement;
                if (el == null) return null;
                CacheRequest cr = BuildCacheRequest();
                bool cached = false;
                try { el = el.GetUpdatedCache(cr); cached = true; } catch { }
                int refId = RegisterRef(el);
                bool unused;
                return ExtractElementInfo(el, refId, null, -1, cached, out unused);
            });
        }

        private static Dictionary<string, object> RunSingleElementQuery(Func<Dictionary<string, object>> work)
        {
            Dictionary<string, object> result = null;
            string error = null;
            Thread t = new Thread(delegate()
            {
                try { result = work(); }
                catch (Exception ex) { error = ex.Message; }
            });
            t.IsBackground = true;
            t.Start();

            if (!t.Join(UiaTimeoutMs))
            {
                Dictionary<string, object> partial = new Dictionary<string, object>();
                partial["element"] = null;
                partial["warning"] = "UI Automation timed out after " + (UiaTimeoutMs / 1000) + "s";
                return partial;
            }
            if (error != null) throw new Exception(error);

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["element"] = result;
            return res;
        }

        public static Dictionary<string, object> ElementAction(Dictionary<string, object> args)
        {
            int refId = Args.GetInt(args, "ref", 0);
            if (refId <= 0) throw new Exception("Missing or invalid element ref");
            string action = Args.GetString(args, "action", "").ToLowerInvariant();
            if (string.IsNullOrEmpty(action)) throw new Exception("Missing element action");
            string setValue = Args.GetString(args, "value", "");

            AutomationElement el = LookupRef(refId);
            if (el == null)
            {
                throw new Exception("Element ref " + refId + " not found (re-run element_tree, element_at, focused_element, or find)");
            }

            Dictionary<string, object> refreshed = null;
            string error = null;

            Thread t = new Thread(delegate()
            {
                try
                {
                    // Snapshot pre-action info in case invoking closes the control/dialog.
                    Dictionary<string, object> before = null;
                    try
                    {
                        bool u;
                        before = ExtractElementInfo(el, refId, null, -1, false, out u);
                    }
                    catch { }

                    switch (action)
                    {
                        case "invoke":
                        {
                            object pat;
                            if (!el.TryGetCurrentPattern(InvokePattern.Pattern, out pat))
                            {
                                throw new Exception("Element does not support invoke");
                            }
                            ((InvokePattern)pat).Invoke();
                            break;
                        }
                        case "click":
                        {
                            System.Windows.Point pt;
                            if (!el.TryGetClickablePoint(out pt) || double.IsNaN(pt.X) || double.IsInfinity(pt.X))
                            {
                                Rect r = el.Current.BoundingRectangle;
                                if (r.IsEmpty || r.Width <= 0 || r.Height <= 0 || double.IsInfinity(r.X))
                                {
                                    throw new Exception("Element has no clickable point or visible bounds");
                                }
                                pt = new System.Windows.Point(r.X + r.Width / 2.0, r.Y + r.Height / 2.0);
                            }
                            InputOps.ClickAt((int)Math.Round(pt.X), (int)Math.Round(pt.Y), "left");
                            break;
                        }
                        case "toggle":
                        {
                            object pat;
                            if (!el.TryGetCurrentPattern(TogglePattern.Pattern, out pat))
                            {
                                throw new Exception("Element does not support toggle");
                            }
                            ((TogglePattern)pat).Toggle();
                            break;
                        }
                        case "expand":
                        {
                            object pat;
                            if (!el.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pat))
                            {
                                throw new Exception("Element does not support expand");
                            }
                            ((ExpandCollapsePattern)pat).Expand();
                            break;
                        }
                        case "collapse":
                        {
                            object pat;
                            if (!el.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pat))
                            {
                                throw new Exception("Element does not support collapse");
                            }
                            ((ExpandCollapsePattern)pat).Collapse();
                            break;
                        }
                        case "select":
                        {
                            object pat;
                            if (!el.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pat))
                            {
                                throw new Exception("Element does not support select");
                            }
                            ((SelectionItemPattern)pat).Select();
                            break;
                        }
                        case "set_value":
                        {
                            object pat;
                            if (!el.TryGetCurrentPattern(ValuePattern.Pattern, out pat))
                            {
                                throw new Exception("Element does not support set_value");
                            }
                            ((ValuePattern)pat).SetValue(setValue);
                            break;
                        }
                        case "focus":
                        {
                            el.SetFocus();
                            break;
                        }
                        case "scroll_into_view":
                        {
                            object pat;
                            if (!el.TryGetCurrentPattern(ScrollItemPattern.Pattern, out pat))
                            {
                                throw new Exception("Element does not support scroll_into_view");
                            }
                            ((ScrollItemPattern)pat).ScrollIntoView();
                            break;
                        }
                        default:
                            throw new Exception("Unknown element action: " + action);
                    }

                    // Give the target UI a brief moment to update state before reading fresh info.
                    Thread.Sleep(25);
                    try
                    {
                        CacheRequest cr = BuildCacheRequest();
                        AutomationElement updated = el.GetUpdatedCache(cr);
                        bool u;
                        refreshed = ExtractElementInfo(updated, refId, null, -1, true, out u);
                    }
                    catch
                    {
                        refreshed = before;
                    }
                }
                catch (UnauthorizedAccessException)
                {
                    error = "Access denied by Windows (the target window may be elevated)";
                }
                catch (Exception ex)
                {
                    error = ex.Message;
                }
            });
            t.IsBackground = true;
            t.Start();

            if (!t.Join(UiaTimeoutMs))
            {
                throw new Exception("UI Automation action timed out after " + (UiaTimeoutMs / 1000) + "s");
            }
            if (error != null) throw new Exception(error);

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["element"] = refreshed;
            return res;
        }

        public static Dictionary<string, object> FindElements(Dictionary<string, object> args)
        {
            string queryText = Args.GetString(args, "text", "").Trim();
            string queryType = Args.GetString(args, "type", "").Trim();
            if (queryType.StartsWith("ControlType.", StringComparison.OrdinalIgnoreCase))
            {
                queryType = queryType.Substring("ControlType.".Length);
            }

            object stateLock = new object();
            List<FindMatch> matches = new List<FindMatch>();
            string workerError = null;
            CancelFlag cancel = new CancelFlag();

            Thread t = new Thread(delegate()
            {
                try
                {
                    Stopwatch sw = Stopwatch.StartNew();
                    IntPtr targetHwnd;
                    if (Args.Has(args, "hwnd"))
                    {
                        long hv = Args.GetLong(args, "hwnd", 0);
                        targetHwnd = new IntPtr(hv);
                        if (targetHwnd == IntPtr.Zero || !Win32.IsWindow(targetHwnd))
                        {
                            workerError = "Window not found: " + hv;
                            return;
                        }
                    }
                    else
                    {
                        targetHwnd = WindowOps.GetEffectiveForegroundHwnd();
                    }

                    if (targetHwnd == IntPtr.Zero) return;
                    AutomationElement root = AutomationElement.FromHandle(targetHwnd);
                    if (root == null) return;

                    CacheRequest cr = BuildCacheRequest();
                    bool rootCached = false;
                    try { root = root.GetUpdatedCache(cr); rootCached = true; } catch { }

                    TreeWalker walker = TreeWalker.ControlViewWalker;
                    Queue<TreeQueueNode> q = new Queue<TreeQueueNode>();
                    TreeQueueNode rn = new TreeQueueNode();
                    rn.Element = root;
                    rn.Depth = 0;
                    q.Enqueue(rn);

                    int visited = 0;
                    bool first = true;

                    while (q.Count > 0 && !cancel.Cancelled && visited < 1500)
                    {
                        if (sw.ElapsedMilliseconds >= UiaSoftDeadlineMs)
                        {
                            cancel.Cancelled = true;
                            break;
                        }

                        TreeQueueNode cur = q.Dequeue();
                        bool useCached = first ? rootCached : true;
                        first = false;
                        visited++;

                        bool unused;
                        Dictionary<string, object> info;
                        try
                        {
                            info = ExtractElementInfo(cur.Element, 0, null, cur.Depth, useCached, out unused);
                        }
                        catch
                        {
                            continue;
                        }

                        string typeName = Convert.ToString(info["type"] ?? "");
                        bool typeOk = string.IsNullOrEmpty(queryType)
                            || string.Equals(typeName, queryType, StringComparison.OrdinalIgnoreCase);

                        if (typeOk)
                        {
                            int score = ScoreMatch(info, queryText);
                            if (score > 0 || string.IsNullOrEmpty(queryText))
                            {
                                bool enabled = info.ContainsKey("enabled") && (bool)info["enabled"];
                                bool offscreen = info.ContainsKey("offscreen") && (bool)info["offscreen"];
                                if (enabled) score += 20;
                                if (!offscreen) score += 20;

                                FindMatch fm = new FindMatch();
                                fm.Element = cur.Element;
                                fm.Info = info;
                                fm.Score = score;
                                lock (stateLock) { matches.Add(fm); }
                            }
                        }

                        if (cur.Depth < 10)
                        {
                            AutomationElement child = null;
                            try { child = walker.GetFirstChild(cur.Element, cr); } catch { child = null; }
                            while (child != null && !cancel.Cancelled)
                            {
                                if (sw.ElapsedMilliseconds >= UiaSoftDeadlineMs)
                                {
                                    cancel.Cancelled = true;
                                    break;
                                }
                                TreeQueueNode cn = new TreeQueueNode();
                                cn.Element = child;
                                cn.Depth = cur.Depth + 1;
                                q.Enqueue(cn);
                                try { child = walker.GetNextSibling(child, cr); } catch { child = null; }
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    workerError = ex.Message;
                }
            });
            t.IsBackground = true;
            t.Start();

            bool finished = t.Join(UiaTimeoutMs);
            bool timedOut = !finished || cancel.Cancelled;
            if (!finished) cancel.Cancelled = true;

            if (workerError != null) throw new Exception(workerError);

            List<FindMatch> snapshot;
            lock (stateLock)
            {
                snapshot = new List<FindMatch>(matches);
            }

            snapshot.Sort(delegate(FindMatch a, FindMatch b)
            {
                return b.Score.CompareTo(a.Score);
            });

            int take = Math.Min(20, snapshot.Count);
            List<object> top = new List<object>(take);
            for (int i = 0; i < take; i++)
            {
                int refId = RegisterRef(snapshot[i].Element);
                snapshot[i].Info["ref"] = refId;
                top.Add(snapshot[i].Info);
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["elements"] = top;
            if (timedOut)
            {
                res["warning"] = "UI Automation search timed out after " + (UiaTimeoutMs / 1000) + "s; returning partial matches";
            }
            return res;
        }

        private static int ScoreMatch(Dictionary<string, object> info, string query)
        {
            if (string.IsNullOrEmpty(query)) return 1;
            string name = Convert.ToString(info["name"] ?? "");
            string autoId = Convert.ToString(info["automationId"] ?? "");
            string val = info.ContainsKey("value") ? Convert.ToString(info["value"] ?? "") : "";

            if (name.Length > 0)
            {
                if (string.Equals(name, query, StringComparison.OrdinalIgnoreCase)) return 100;
                if (name.StartsWith(query, StringComparison.OrdinalIgnoreCase)) return 75;
                if (name.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0) return 50;
            }
            if (autoId.Length > 0)
            {
                if (string.Equals(autoId, query, StringComparison.OrdinalIgnoreCase)) return 45;
                if (autoId.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0) return 35;
            }
            if (val.Length > 0 && val.IndexOf(query, StringComparison.OrdinalIgnoreCase) >= 0)
            {
                return 25;
            }
            return 0;
        }
    }

    internal static class InputWatcher
    {
        private static readonly object StateLock = new object();
        private static readonly object EmitQueueLock = new object();
        private static readonly Queue<Dictionary<string, object>> EmitQueue = new Queue<Dictionary<string, object>>();

        private static Thread _hookThread;
        private static Thread _emitThread;
        private static uint _hookThreadId;
        private static volatile bool _running;

        // Keep delegates rooted in static fields so GC cannot collect them while native hooks are active.
        private static readonly Win32.LowLevelProc MouseProc = OnMouse;
        private static readonly Win32.LowLevelProc KeyProc = OnKey;

        private static IntPtr _mouseHook = IntPtr.Zero;
        private static IntPtr _keyHook = IntPtr.Zero;
        private static int _lastMouseX;
        private static int _lastMouseY;
        private static long _lastEmitTick;
        private static readonly Stopwatch Clock = Stopwatch.StartNew();

        public static Dictionary<string, object> Handle(Dictionary<string, object> args)
        {
            bool on = Args.GetBool(args, "on", false);
            if (on) Start();
            else Stop();
            return new Dictionary<string, object>();
        }

        public static void Start()
        {
            lock (StateLock)
            {
                if (_running) return;

                if (_emitThread == null || !_emitThread.IsAlive)
                {
                    _emitThread = new Thread(EmitLoop);
                    _emitThread.IsBackground = true;
                    _emitThread.Name = "WatchEmitter";
                    _emitThread.Start();
                }

                Win32.POINT pt;
                Win32.GetCursorPos(out pt);
                _lastMouseX = pt.X;
                _lastMouseY = pt.Y;
                _lastEmitTick = -1000;

                ManualResetEvent ready = new ManualResetEvent(false);
                string startError = null;

                _hookThread = new Thread(delegate()
                {
                    _hookThreadId = Win32.GetCurrentThreadId();
                    // Force Win32 message queue creation before signalling ready so PostThreadMessage never races.
                    Win32.MSG initMsg;
                    Win32.PeekMessage(out initMsg, IntPtr.Zero, 0, 0, 0);

                    IntPtr hMod = Win32.GetModuleHandle(null);
                    _mouseHook = Win32.SetWindowsHookEx(Win32.WH_MOUSE_LL, MouseProc, hMod, 0);
                    _keyHook = Win32.SetWindowsHookEx(Win32.WH_KEYBOARD_LL, KeyProc, hMod, 0);

                    if (_mouseHook == IntPtr.Zero || _keyHook == IntPtr.Zero)
                    {
                        startError = "Failed to install low-level input hooks (error " + Marshal.GetLastWin32Error() + ")";
                        if (_mouseHook != IntPtr.Zero) { Win32.UnhookWindowsHookEx(_mouseHook); _mouseHook = IntPtr.Zero; }
                        if (_keyHook != IntPtr.Zero) { Win32.UnhookWindowsHookEx(_keyHook); _keyHook = IntPtr.Zero; }
                        ready.Set();
                        return;
                    }

                    _running = true;
                    ready.Set();

                    Win32.MSG msg;
                    while (Win32.GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
                    {
                        Win32.TranslateMessage(ref msg);
                        Win32.DispatchMessage(ref msg);
                    }

                    if (_mouseHook != IntPtr.Zero) { Win32.UnhookWindowsHookEx(_mouseHook); _mouseHook = IntPtr.Zero; }
                    if (_keyHook != IntPtr.Zero) { Win32.UnhookWindowsHookEx(_keyHook); _keyHook = IntPtr.Zero; }
                    _running = false;
                });
                _hookThread.IsBackground = true;
                _hookThread.Name = "InputHookLoop";
                _hookThread.Start();

                ready.WaitOne(5000);
                ready.Close();

                if (startError != null)
                {
                    throw new Exception(startError);
                }
            }
        }

        public static void Stop()
        {
            Thread toJoin = null;
            lock (StateLock)
            {
                if (!_running && _hookThread == null) return;
                if (_hookThreadId != 0)
                {
                    Win32.PostThreadMessage(_hookThreadId, Win32.WM_QUIT, IntPtr.Zero, IntPtr.Zero);
                }
                toJoin = _hookThread;
                _hookThread = null;
                _hookThreadId = 0;
                _running = false;
            }
            if (toJoin != null && toJoin.IsAlive)
            {
                toJoin.Join(2000);
            }
        }

        private static IntPtr OnMouse(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                Win32.MSLLHOOKSTRUCT ms = (Win32.MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(Win32.MSLLHOOKSTRUCT));
                bool injected = (ms.flags & (Win32.LLMHF_INJECTED | Win32.LLMHF_LOWER_IL_INJECTED)) != 0;
                int msg = wParam.ToInt32();

                if (injected)
                {
                    // Keep baseline aligned with injected cursor jumps so tiny real jitter does not look like a big move.
                    if (msg == Win32.WM_MOUSEMOVE)
                    {
                        _lastMouseX = ms.pt.X;
                        _lastMouseY = ms.pt.Y;
                    }
                    return Win32.CallNextHookEx(_mouseHook, nCode, wParam, lParam);
                }

                bool trigger = false;
                string button = "move";
                if (msg == Win32.WM_MOUSEMOVE)
                {
                    int dx = ms.pt.X - _lastMouseX;
                    int dy = ms.pt.Y - _lastMouseY;
                    if (dx * dx + dy * dy > 9)
                    {
                        _lastMouseX = ms.pt.X;
                        _lastMouseY = ms.pt.Y;
                        trigger = true;
                    }
                }
                else if (msg == Win32.WM_LBUTTONDOWN || msg == Win32.WM_RBUTTONDOWN
                    || msg == Win32.WM_MBUTTONDOWN || msg == Win32.WM_XBUTTONDOWN
                    || msg == Win32.WM_MOUSEWHEEL || msg == Win32.WM_MOUSEHWHEEL)
                {
                    _lastMouseX = ms.pt.X;
                    _lastMouseY = ms.pt.Y;
                    trigger = true;
                    button = msg == Win32.WM_LBUTTONDOWN ? "left" : msg == Win32.WM_RBUTTONDOWN ? "right" : msg == Win32.WM_MBUTTONDOWN ? "middle" : msg == Win32.WM_XBUTTONDOWN ? "x" : "wheel";
                }

                if (trigger)
                {
                    long now = Clock.ElapsedMilliseconds;
                    if (button != "move" || now - _lastEmitTick >= 250)
                    {
                        _lastEmitTick = now;
                        Dictionary<string, object> evt = new Dictionary<string, object>();
                        evt["event"] = "user_input";
                        evt["kind"] = "mouse";
                        evt["button"] = button;
                        evt["x"] = ms.pt.X;
                        evt["y"] = ms.pt.Y;
                        EnqueueEvent(evt);
                    }
                }
            }
            return Win32.CallNextHookEx(_mouseHook, nCode, wParam, lParam);
        }

        private static IntPtr OnKey(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                if (msg == Win32.WM_KEYDOWN || msg == Win32.WM_SYSKEYDOWN)
                {
                    Win32.KBDLLHOOKSTRUCT kb = (Win32.KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(Win32.KBDLLHOOKSTRUCT));
                    bool injected = (kb.flags & (Win32.LLKHF_INJECTED | Win32.LLKHF_LOWER_IL_INJECTED)) != 0;
                    if (!injected)
                    {
                        if (kb.vkCode == Win32.VK_ESCAPE)
                        {
                            Dictionary<string, object> esc = new Dictionary<string, object>();
                            esc["event"] = "user_escape";
                            EnqueueEvent(esc);
                        }
                        else
                        {
                            long now = Clock.ElapsedMilliseconds;
                            if (now - _lastEmitTick >= 250)
                            {
                                _lastEmitTick = now;
                                Dictionary<string, object> evt = new Dictionary<string, object>();
                                evt["event"] = "user_input";
                                evt["kind"] = "key";
                                evt["x"] = _lastMouseX;
                                evt["y"] = _lastMouseY;
                                EnqueueEvent(evt);
                            }
                        }
                    }
                }
            }
            return Win32.CallNextHookEx(_keyHook, nCode, wParam, lParam);
        }

        private static void EnqueueEvent(Dictionary<string, object> evt)
        {
            lock (EmitQueueLock)
            {
                if (EmitQueue.Count < 64)
                {
                    EmitQueue.Enqueue(evt);
                    Monitor.Pulse(EmitQueueLock);
                }
            }
        }

        private static void EmitLoop()
        {
            while (true)
            {
                Dictionary<string, object> evt;
                lock (EmitQueueLock)
                {
                    while (EmitQueue.Count == 0)
                    {
                        Monitor.Wait(EmitQueueLock);
                    }
                    evt = EmitQueue.Dequeue();
                }
                Program.Emit(evt);
            }
        }
    }

    internal static class Win32
    {
        public const uint MONITORINFOF_PRIMARY = 1;
        public const int LOGPIXELSX = 88;
        public const int SM_XVIRTUALSCREEN = 76;
        public const int SM_YVIRTUALSCREEN = 77;
        public const int SM_CXVIRTUALSCREEN = 78;
        public const int SM_CYVIRTUALSCREEN = 79;

        public const uint SRCCOPY = 0x00CC0020;
        public const uint CAPTUREBLT = 0x40000000;
        public const uint PW_RENDERFULLCONTENT = 0x00000002;
        public const int CURSOR_SHOWING = 0x00000001;
        public const uint DI_NORMAL = 0x0003;

        public const int GWL_EXSTYLE = -20;
        public const long WS_EX_TOPMOST = 0x00000008;
        public const long WS_EX_TOOLWINDOW = 0x00000080;
        public const int DWMWA_CLOAKED = 14;
        public const uint GA_ROOT = 2;

        public const int SW_MAXIMIZE = 3;
        public const int SW_MINIMIZE = 6;
        public const int SW_RESTORE = 9;
        public const int ASFW_ANY = -1;
        public const uint WM_CLOSE = 0x0010;
        public const uint WM_QUIT = 0x0012;

        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOZORDER = 0x0004;
        public const uint SWP_NOACTIVATE = 0x0010;

        public const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
        public const uint TOKEN_QUERY = 0x0008;
        public const int TokenElevation = 20;
        public const int ERROR_ACCESS_DENIED = 5;

        public const uint INPUT_MOUSE = 0;
        public const uint INPUT_KEYBOARD = 1;

        public const uint MOUSEEVENTF_MOVE = 0x0001;
        public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        public const uint MOUSEEVENTF_LEFTUP = 0x0004;
        public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        public const uint MOUSEEVENTF_WHEEL = 0x0800;
        public const uint MOUSEEVENTF_HWHEEL = 0x01000;
        public const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
        public const uint MOUSEEVENTF_ABSOLUTE = 0x8000;

        public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
        public const uint KEYEVENTF_KEYUP = 0x0002;
        public const uint KEYEVENTF_UNICODE = 0x0004;

        public const ushort VK_MENU = 0x12;
        public const uint VK_ESCAPE = 0x1B;

        public const int WH_KEYBOARD_LL = 13;
        public const int WH_MOUSE_LL = 14;
        public const uint LLMHF_INJECTED = 0x00000001;
        public const uint LLMHF_LOWER_IL_INJECTED = 0x00000002;
        public const uint LLKHF_LOWER_IL_INJECTED = 0x00000002;
        public const uint LLKHF_INJECTED = 0x00000010;

        public const int WM_KEYDOWN = 0x0100;
        public const int WM_SYSKEYDOWN = 0x0104;
        public const int WM_MOUSEMOVE = 0x0200;
        public const int WM_LBUTTONDOWN = 0x0201;
        public const int WM_RBUTTONDOWN = 0x0204;
        public const int WM_MBUTTONDOWN = 0x0207;
        public const int WM_MOUSEWHEEL = 0x020A;
        public const int WM_XBUTTONDOWN = 0x020B;
        public const int WM_MOUSEHWHEEL = 0x020E;

        public delegate bool MonitorEnumProc(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData);
        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
        public delegate IntPtr LowLevelProc(int nCode, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct MONITORINFOEX
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
            public string szDevice;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct CURSORINFO
        {
            public int cbSize;
            public int flags;
            public IntPtr hCursor;
            public POINT ptScreenPos;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct ICONINFO
        {
            [MarshalAs(UnmanagedType.Bool)]
            public bool fIcon;
            public int xHotspot;
            public int yHotspot;
            public IntPtr hbmMask;
            public IntPtr hbmColor;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT
        {
            public uint type;
            public InputUnion U;
        }

        [StructLayout(LayoutKind.Explicit)]
        public struct InputUnion
        {
            [FieldOffset(0)]
            public MOUSEINPUT mi;
            [FieldOffset(0)]
            public KEYBDINPUT ki;
            [FieldOffset(0)]
            public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MSLLHOOKSTRUCT
        {
            public POINT pt;
            public uint mouseData;
            public uint flags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct KBDLLHOOKSTRUCT
        {
            public uint vkCode;
            public uint scanCode;
            public uint flags;
            public uint time;
            public UIntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public POINT pt;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct OSVERSIONINFO
        {
            public int dwOSVersionInfoSize;
            public int dwMajorVersion;
            public int dwMinorVersion;
            public int dwBuildNumber;
            public int dwPlatformId;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
            public string szCSDVersion;
        }

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [DllImport("shcore.dll")]
        public static extern int SetProcessDpiAwareness(int value);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetProcessDPIAware();

        [DllImport("shcore.dll")]
        public static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr lprcClip, MonitorEnumProc lpfnEnum, IntPtr dwData);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFOEX lpmi);

        [DllImport("user32.dll")]
        public static extern int GetSystemMetrics(int nIndex);

        [DllImport("user32.dll")]
        public static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("gdi32.dll")]
        public static extern int GetDeviceCaps(IntPtr hdc, int nIndex);

        [DllImport("gdi32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool BitBlt(IntPtr hdcDest, int xDest, int yDest, int width, int height, IntPtr hdcSrc, int xSrc, int ySrc, uint rop);

        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool DeleteObject(IntPtr hObject);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetCursorInfo(ref CURSORINFO pci);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO piconinfo);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool DrawIconEx(IntPtr hdc, int xLeft, int yTop, IntPtr hIcon, int cxWidth, int cyWidth, uint istepIfAniCur, IntPtr hbrFlickerFreeDraw, uint diFlags);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool IsZoomed(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowTextLength(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool BringWindowToTop(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool AllowSetForegroundWindow(int dwProcessId);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("kernel32.dll")]
        public static extern uint GetCurrentThreadId();

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

        [DllImport("user32.dll")]
        public static extern IntPtr WindowFromPoint(POINT Point);

        [DllImport("user32.dll")]
        public static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);

        [DllImport("user32.dll", EntryPoint = "GetWindowLong")]
        private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        public static IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex)
        {
            if (IntPtr.Size == 8) return GetWindowLongPtr64(hWnd, nIndex);
            return new IntPtr(GetWindowLong32(hWnd, nIndex));
        }

        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);

        [DllImport("kernel32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool CloseHandle(IntPtr hObject);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

        [DllImport("advapi32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool OpenProcessToken(IntPtr ProcessHandle, uint DesiredAccess, out IntPtr TokenHandle);

        [DllImport("advapi32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool GetTokenInformation(IntPtr TokenHandle, int TokenInformationClass, IntPtr TokenInformation, int TokenInformationLength, out int ReturnLength);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        public static extern uint GetDoubleClickTime();

        [DllImport("user32.dll")]
        public static extern uint MapVirtualKey(uint uCode, uint uMapType);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern short VkKeyScanEx(char ch, IntPtr dwhkl);

        [DllImport("user32.dll")]
        public static extern IntPtr GetKeyboardLayout(uint idThread);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr SetWindowsHookEx(int idHook, LowLevelProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll")]
        public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("user32.dll")]
        public static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool PeekMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax, uint wRemoveMsg);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        public static extern IntPtr DispatchMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool PostThreadMessage(uint idThread, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("ntdll.dll")]
        public static extern int RtlGetVersion(ref OSVERSIONINFO versionInfo);

        public static string GetOsVersionString()
        {
            try
            {
                OSVERSIONINFO info = new OSVERSIONINFO();
                info.dwOSVersionInfoSize = Marshal.SizeOf(typeof(OSVERSIONINFO));
                if (RtlGetVersion(ref info) == 0)
                {
                    return string.Format("Windows {0}.{1}.{2}", info.dwMajorVersion, info.dwMinorVersion, info.dwBuildNumber);
                }
            }
            catch { }
            return Environment.OSVersion.VersionString;
        }

        public static string GetProcessExeName(uint pid)
        {
            if (pid == 0) return "";
            IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (hProc != IntPtr.Zero)
            {
                try
                {
                    StringBuilder sb = new StringBuilder(1024);
                    int size = sb.Capacity;
                    if (QueryFullProcessImageName(hProc, 0, sb, ref size) && size > 0)
                    {
                        return Path.GetFileName(sb.ToString(0, size));
                    }
                }
                finally
                {
                    CloseHandle(hProc);
                }
            }
            try
            {
                using (Process p = Process.GetProcessById((int)pid))
                {
                    return p.ProcessName + ".exe";
                }
            }
            catch
            {
                return "";
            }
        }

        public static bool IsProcessElevated(uint pid)
        {
            if (pid == 0) return false;
            IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (hProc == IntPtr.Zero)
            {
                // Non-elevated callers get ACCESS_DENIED when opening protected/elevated processes.
                return Marshal.GetLastWin32Error() == ERROR_ACCESS_DENIED;
            }
            try
            {
                IntPtr hToken;
                if (!OpenProcessToken(hProc, TOKEN_QUERY, out hToken))
                {
                    return Marshal.GetLastWin32Error() == ERROR_ACCESS_DENIED;
                }
                try
                {
                    IntPtr ptr = Marshal.AllocHGlobal(sizeof(int));
                    try
                    {
                        int retLen;
                        if (GetTokenInformation(hToken, TokenElevation, ptr, sizeof(int), out retLen))
                        {
                            return Marshal.ReadInt32(ptr) != 0;
                        }
                        return false;
                    }
                    finally
                    {
                        Marshal.FreeHGlobal(ptr);
                    }
                }
                finally
                {
                    CloseHandle(hToken);
                }
            }
            finally
            {
                CloseHandle(hProc);
            }
        }
    }
}
