// The controls of a window as a list, and finding one by its words, through UI Automation (the part of Windows that
// screen readers use). Three things make it quick and complete:
//   - the children of one control come in one request, and a part of the window that is out of view is not opened at
//     all: a web page of 4,700 controls takes about 0.1 s, and nothing is missed for being deep in the page;
//   - a browser or Electron window only describes its page once somebody asks, so the first look waits for it;
//   - a menu or a list that drops down is a window of its own: those above the front window are read with it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Threading;
using System.Windows.Automation;

namespace ComedyComputer
{
    internal static class Controls
    {
        private const int SoftMs = 6000;  // how long reading may take before it answers with what it has
        private const int HardMs = 8000;  // ...and before an app that does not answer is given up on
        private const int WakeMs = 1500;  // how long a page may take to describe itself for the first time
        private const int MostNodes = 8000;
        private const int MostDepth = 60;
        private const int MostWindows = 8; // how many other windows are searched when the front one has nothing

        private sealed class Node
        {
            public AutomationElement El;
            public Node Parent;
            public int Depth;
            public int At; // its place in the order one reads the window in
            public readonly List<Node> Kids = new List<Node>();
            public Dictionary<string, object> Info;
            public string Type;
            public string Name;
            public bool Usable; // something to click, choose or type in
            public bool Off;    // out of view
            public int X, Y, W, H;
        }

        private sealed class Reading
        {
            public IntPtr Hwnd;
            public Node Root;
            public readonly List<Node> All = new List<Node>(); // in the order one reads the window in
            public int Count;
            public bool Cut;     // it stopped before the end
            public bool Skipped; // some parts are out of view and were not opened
            public bool HasPage; // a web page that describes itself
        }

        private sealed class Hit
        {
            public Node Node;
            public Reading In;
            public int Score;
            public bool Covered;
        }

        private static readonly HashSet<long> Awake = new HashSet<long>(); // web windows that describe their page

        // Types that are there to be used. A row or an item of a web page is only text, unless it can do something.
        private static readonly HashSet<string> UsableTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Button", "CheckBox", "ComboBox", "Edit", "Hyperlink", "MenuItem", "RadioButton", "Slider", "Spinner",
            "SplitButton", "TabItem", "TreeItem", "Document"
        };
        // Rows one can choose, also with buttons of their own in them.
        private static readonly HashSet<string> Rows = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "ListItem", "DataItem", "TreeItem" };

        private static bool IsWeb(IntPtr hwnd)
        {
            string cls = WindowOps.ClassOf(hwnd);
            return cls.StartsWith("Chrome_WidgetWin_", StringComparison.Ordinal) || cls == "MozillaWindowClass";
        }

        // ---- reading

        private static Node Make(AutomationElement el, Node parent)
        {
            Dictionary<string, object> info = UiaOps.ExtractElementInfo(el, 0, true);
            Node n = new Node();
            n.El = el;
            n.Parent = parent;
            n.Depth = parent == null ? 0 : parent.Depth + 1;
            n.Info = info;
            n.Type = (string)info["type"];
            n.Name = ((string)info["name"]).Trim();
            n.Off = (bool)info["offscreen"];
            n.X = (int)info["x"];
            n.Y = (int)info["y"];
            n.W = (int)info["width"];
            n.H = (int)info["height"];
            List<string> can = (List<string>)info["patterns"];
            n.Usable = UsableTypes.Contains(n.Type) || can.Contains("invoke") || can.Contains("toggle") || can.Contains("selectionitem")
                || can.Contains("expandcollapse") || can.Contains("rangevalue") || (can.Contains("value") && !info.ContainsKey("readonly"));
            return n;
        }

        private static Reading ReadOnce(IntPtr hwnd, bool everything, Stopwatch sw, UiaOps.CancelFlag cancel)
        {
            Reading r = new Reading();
            r.Hwnd = hwnd;
            CacheRequest cr = UiaOps.BuildCacheRequest();
            // All of a page at once: a browser answers that quickly. Other apps may have lists without an end.
            bool atOnce = everything && IsWeb(hwnd);
            if (atOnce) cr.TreeScope = TreeScope.Subtree;
            using (cr.Activate())
            {
                r.Root = Make(AutomationElement.FromHandle(hwnd), null);
                Queue<Node> todo = new Queue<Node>();
                todo.Enqueue(r.Root);
                while (todo.Count > 0)
                {
                    if (cancel.Cancelled || sw.ElapsedMilliseconds >= SoftMs || r.Count >= MostNodes)
                    {
                        r.Cut = true;
                        break;
                    }
                    Node n = todo.Dequeue();
                    AutomationElementCollection kids;
                    try { kids = atOnce ? n.El.CachedChildren : n.El.FindAll(TreeScope.Children, Automation.ControlViewCondition); }
                    catch { continue; } // it went away meanwhile
                    foreach (AutomationElement k in kids)
                    {
                        Node c;
                        try { c = Make(k, n); }
                        catch { continue; }
                        n.Kids.Add(c);
                        r.Count++;
                        if (c.Type == "Document") r.HasPage = true;
                        // Out of view: nothing in it can be seen. A box without a size only holds others, so it is opened.
                        if (c.Off && !everything && c.W > 0 && c.H > 0) { r.Skipped = true; continue; }
                        if (c.Depth < MostDepth) todo.Enqueue(c);
                    }
                }
            }
            Stack<Node> order = new Stack<Node>();
            order.Push(r.Root);
            while (order.Count > 0)
            {
                Node n = order.Pop();
                n.At = r.All.Count;
                r.All.Add(n);
                for (int i = n.Kids.Count - 1; i >= 0; i--) order.Push(n.Kids[i]);
            }
            // A page listens to clicks on whole parts of itself. What only holds other controls is none by itself.
            HashSet<Node> holds = new HashSet<Node>();
            for (int i = r.All.Count - 1; i > 0; i--)
            {
                Node n = r.All[i];
                if (holds.Contains(n) && !Rows.Contains(n.Type) && !UsableTypes.Contains(n.Type)) n.Usable = false;
                if (n.Usable || holds.Contains(n)) holds.Add(n.Parent);
            }
            return r;
        }

        // A page that was never asked about itself starts to when it is, and answers with nothing until it is done.
        private static Reading Read(IntPtr hwnd, bool everything, Stopwatch sw, UiaOps.CancelFlag cancel)
        {
            Reading r = ReadOnce(hwnd, everything, sw, cancel);
            long id = hwnd.ToInt64();
            if (Awake.Contains(id) || !IsWeb(hwnd)) return r;
            long until = sw.ElapsedMilliseconds + WakeMs;
            bool grew = true;
            while ((!r.HasPage || grew) && sw.ElapsedMilliseconds < until && !cancel.Cancelled)
            {
                Thread.Sleep(120);
                Reading next = ReadOnce(hwnd, everything, sw, cancel);
                grew = next.Count != r.Count;
                r = next;
            }
            Awake.Add(id);
            return r;
        }

        // ---- words

        // Lower case, without accents, and everything that is no letter or number as one space: "&Save As..." = "save as".
        private static string Plain(string s)
        {
            if (s.Length > 400) s = s.Substring(0, 400);
            bool ascii = true;
            for (int i = 0; i < s.Length && ascii; i++) ascii = s[i] < 128;
            StringBuilder sb = new StringBuilder(s.Length);
            bool gap = false;
            foreach (char c in ascii ? s : s.Normalize(NormalizationForm.FormD))
            {
                if (c == '&' || (!ascii && CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)) continue;
                if (char.IsLetterOrDigit(c) || char.IsSurrogate(c))
                {
                    if (gap && sb.Length > 0) sb.Append(' ');
                    gap = false;
                    sb.Append(char.ToLowerInvariant(c));
                }
                else gap = true;
            }
            return sb.ToString();
        }

        // How well `name` says `want` (0: not at all, 100: exactly). plain: want through Plain, and its words.
        private static int Says(string name, string want, string plain, string[] words)
        {
            if (string.IsNullOrEmpty(name)) return 0;
            if (string.Equals(name.Trim(), want, StringComparison.OrdinalIgnoreCase)) return 100;
            if (plain.Length == 0) return name.IndexOf(want, StringComparison.OrdinalIgnoreCase) >= 0 ? 55 : 0;
            string p = Plain(name);
            if (p.Length == 0) return 0;
            if (p == plain) return 95;
            // The longer the rest, the less it is what was meant.
            int rest = Math.Min(12, (p.Length - plain.Length) / 12);
            if (p.StartsWith(plain + " ", StringComparison.Ordinal)) return 80 - rest;
            string padded = " " + p + " ";
            if (padded.IndexOf(" " + plain + " ", StringComparison.Ordinal) >= 0) return 72 - rest;
            if (p.IndexOf(plain, StringComparison.Ordinal) >= 0) return 58 - rest;
            if (words.Length < 2) return 0;
            foreach (string w in words) if (padded.IndexOf(" " + w, StringComparison.Ordinal) < 0) return 0;
            return 46 - rest;
        }

        private static string Text(Node n, string key)
        {
            object v;
            return n.Info.TryGetValue(key, out v) && v is string ? (string)v : "";
        }

        private static int Score(Node n, string want, string plain, string[] words)
        {
            if (want.Length == 0) return 50;
            int s = Says(n.Name, want, plain, words);
            if (s > 0 && n.Usable) s += 8;
            s = Math.Max(s, Says(Text(n, "help"), want, plain, words) - 12);
            s = Math.Max(s, Says(Text(n, "automationId"), want, plain, words) - 35);
            if (n.Type != "Document") s = Math.Max(s, Says(Text(n, "value"), want, plain, words) - 25);
            return s;
        }

        // The control a piece of text belongs to: the words on a button are a text inside the button.
        private static Node Owner(Node n)
        {
            if (n.Usable) return n;
            Node up = n.Parent;
            for (int i = 0; i < 4 && up != null; i++, up = up.Parent)
            {
                if (!up.Usable) continue;
                if (up.Type == "Document" || up.Type == "Edit") return n;
                bool same = up.Name.Length == 0 || Plain(up.Name).IndexOf(Plain(n.Name), StringComparison.Ordinal) >= 0;
                return same && up.H <= Math.Max(80, n.H * 4) ? up : n;
            }
            return n;
        }

        // A text that stands for itself, not the words on a control: what somebody who cannot see needs read out.
        private static bool IsText(Node n)
        {
            return !n.Usable && n.Type == "Text" && n.Name.Length > 0 && Owner(n) == n;
        }

        // What the row or group around a control says, to tell five "Delete" buttons apart.
        private static string Around(Node n)
        {
            Node a = n.Parent;
            for (int i = 0; i < 6 && a != null; i++, a = a.Parent)
            {
                if (a.Type == "Window" || a.Type == "Document") return "";
                if (a.Name.Length > 0 && a.Name != n.Name) return a.Name;
                int seen = 0;
                string t = OtherText(a, n, ref seen);
                if (t.Length > 0) return t;
            }
            return "";
        }

        private static string OtherText(Node a, Node not, ref int seen)
        {
            foreach (Node k in a.Kids)
            {
                if (k == not || ++seen > 40) continue;
                if (k.Name.Length > 0 && k.Name != not.Name && (k.Type == "Text" || k.Type == "Hyperlink" || k.Type == "HeaderItem" || k.Type == "Edit")) return k.Name;
                string t = OtherText(k, not, ref seen);
                if (t.Length > 0) return t;
            }
            return "";
        }

        // The words inside a control that has no name of its own (a card one can click).
        private static string Inside(Node n)
        {
            StringBuilder sb = new StringBuilder();
            Stack<Node> todo = new Stack<Node>();
            todo.Push(n);
            int seen = 0;
            while (todo.Count > 0 && sb.Length < 80 && seen++ < 60)
            {
                Node k = todo.Pop();
                if (k != n && k.Name.Length > 0 && sb.ToString().IndexOf(k.Name, StringComparison.Ordinal) < 0)
                {
                    if (sb.Length > 0) sb.Append(' ');
                    sb.Append(k.Name);
                }
                for (int i = k.Kids.Count - 1; i >= 0; i--) todo.Push(k.Kids[i]);
            }
            return sb.ToString();
        }

        // ---- which windows

        private static uint PidOf(IntPtr hwnd)
        {
            uint pid;
            Win32.GetWindowThreadProcessId(hwnd, out pid);
            return pid;
        }

        // The windows to look in, the topmost first: `front` with the menus and lists that dropped down over it, then
        // (others) the ones behind it, without the app's own (skip) and what cannot be seen.
        private static void Windows(IntPtr front, HashSet<int> skip, out List<IntPtr> near, out List<IntPtr> others)
        {
            List<IntPtr> above = new List<IntPtr>();
            List<IntPtr> below = new List<IntPtr>();
            HashSet<long> ours = WindowOps.GetExcludedHandles();
            uint frontPid = PidOf(front);
            bool passed = false;
            Win32.EnumWindows(delegate(IntPtr h, IntPtr p)
            {
                if (h == front) { passed = true; return true; }
                if (ours.Contains(h.ToInt64()) || !Win32.IsWindowVisible(h) || Win32.IsIconic(h) || WindowOps.IsCloaked(h)) return true;
                uint pid = PidOf(h);
                if ((int)pid == Program.SelfPid || skip.Contains((int)pid)) return true;
                Win32.RECT r;
                if (!Win32.GetWindowRect(h, out r) || r.Right - r.Left < 8 || r.Bottom - r.Top < 8) return true;
                if (!passed)
                {
                    bool own = pid == frontPid && Win32.GetWindowTextLength(h) == 0;
                    if (own || Win32.GetWindow(h, Win32.GW_OWNER) == front || WindowOps.ClassOf(h) == "#32768") { above.Add(h); return true; }
                }
                string cls = WindowOps.ClassOf(h);
                if (Win32.GetWindowTextLength(h) == 0 && cls != "Shell_TrayWnd") return true;
                below.Add(h);
                return true;
            }, IntPtr.Zero);
            near = above;
            near.Add(front);
            others = below;
        }

        private static IntPtr Target(Dictionary<string, object> args)
        {
            if (!Args.Has(args, "hwnd")) return WindowOps.GetEffectiveForegroundHwnd();
            long hv = Args.GetLong(args, "hwnd", 0);
            IntPtr h = new IntPtr(hv);
            if (h == IntPtr.Zero || !Win32.IsWindow(h)) throw new Exception("Window not found: " + hv);
            return h;
        }

        private static HashSet<int> Skip(Dictionary<string, object> args)
        {
            HashSet<int> set = new HashSet<int>();
            List<object> list = Args.GetList(args, "skip_pids");
            if (list != null) foreach (object o in list) set.Add(Convert.ToInt32(o));
            return set;
        }

        // ---- the commands

        // UI Automation asks other programs, and one of them may never answer: the work has its own thread, and the
        // answer is what was there when the time was up.
        private static Dictionary<string, object> InTime(Action<Dictionary<string, object>, UiaOps.CancelFlag> work, string late)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            UiaOps.CancelFlag cancel = new UiaOps.CancelFlag();
            string error = null;
            Thread t = new Thread(delegate()
            {
                try { work(res, cancel); }
                catch (Exception ex) { error = ex.Message; }
            });
            t.IsBackground = true;
            t.Start();
            if (!t.Join(HardMs))
            {
                cancel.Cancelled = true;
                Dictionary<string, object> none = new Dictionary<string, object>();
                none["elements"] = new List<object>();
                none["truncated"] = true;
                none["warning"] = late;
                return none;
            }
            if (error != null) throw new Exception(error);
            return res;
        }

        private static Dictionary<string, object> Out(Node n)
        {
            if (!n.Info.ContainsKey("usable")) n.Info["ref"] = UiaOps.RegisterRef(n.El); // a text needs no number
            n.Info["depth"] = n.Depth;
            if (n.Name.Length == 0 && n.Usable)
            {
                string inside = Inside(n);
                if (inside.Length > 0) n.Info["name"] = inside;
            }
            return n.Info;
        }

        // Things that are called the same say what is around them.
        private static void TellApart(List<Node> list)
        {
            Dictionary<string, int> times = new Dictionary<string, int>();
            foreach (Node n in list)
            {
                string key = n.Type + "\n" + n.Name;
                int c;
                times.TryGetValue(key, out c);
                times[key] = c + 1;
            }
            foreach (Node n in list)
            {
                if (times[n.Type + "\n" + n.Name] < 2) continue;
                string around = Around(n);
                if (around.Length > 0) n.Info["in"] = around;
            }
        }

        // { hwnd?, point?, interactive_only, texts, max, depth, fresh, all_parts } -> { window, elements, truncated, more }.
        // texts: also the texts between the controls (usable: false).
        public static Dictionary<string, object> List(Dictionary<string, object> args)
        {
            int max = Math.Max(1, Math.Min(5000, Args.GetInt(args, "max", 300)));
            int deepest = Args.GetInt(args, "depth", MostDepth);
            bool only = Args.GetBool(args, "interactive_only", false);
            bool texts = Args.GetBool(args, "texts", false);
            bool everything = Args.GetBool(args, "all_parts", false);
            if (Args.GetBool(args, "fresh", false)) UiaOps.ClearRefs();
            IntPtr front = Target(args);
            Dictionary<string, object> pt = Args.GetDict(args, "point");
            if (pt != null)
            {
                Win32.POINT p = new Win32.POINT();
                p.X = Args.GetInt(pt, "x", 0);
                p.Y = Args.GetInt(pt, "y", 0);
                IntPtr at = Win32.GetAncestor(Win32.WindowFromPoint(p), Win32.GA_ROOT);
                if (at != IntPtr.Zero) front = at;
            }
            HashSet<int> skip = Skip(args);
            return InTime(delegate(Dictionary<string, object> res, UiaOps.CancelFlag cancel)
            {
                List<object> outs = new List<object>();
                res["window"] = null;
                res["elements"] = outs;
                res["truncated"] = false;
                if (front == IntPtr.Zero) return;
                res["window"] = WindowOps.BuildWindowInfo(front, WindowOps.GetEffectiveForegroundHwnd(), 0, null, null);
                Stopwatch sw = Stopwatch.StartNew();
                List<IntPtr> near, others;
                Windows(front, skip, out near, out others);
                List<Node> list = new List<Node>();
                bool cut = false;
                bool more = false;
                foreach (IntPtr h in near)
                {
                    Reading r;
                    try { r = Read(h, everything, sw, cancel); }
                    catch (Exception ex)
                    {
                        if (h != front) continue;
                        if (!UiaOps.IsDenied(ex)) throw;
                        res["warning"] = UiaOps.DeniedWords;
                        continue;
                    }
                    cut |= r.Cut;
                    more |= r.Skipped;
                    foreach (Node n in r.All)
                    {
                        bool text = texts && IsText(n);
                        if (n.Depth > deepest || (only && ((!n.Usable && !text) || n.W < 2 || n.H < 2))) continue;
                        if (only && n.Off && !everything) { more = true; continue; }
                        if (h != front) n.Info["popup"] = true;
                        if (text) n.Info["usable"] = false;
                        list.Add(n);
                    }
                }
                if (list.Count > max) { cut = true; list.RemoveRange(max, list.Count - max); }
                TellApart(list);
                Dictionary<Node, int> refs = new Dictionary<Node, int>();
                foreach (Node n in list)
                {
                    Dictionary<string, object> info = Out(n);
                    if (info.ContainsKey("ref")) refs[n] = (int)info["ref"];
                    info["parent"] = null;
                    for (Node a = n.Parent; a != null; a = a.Parent)
                    {
                        int id;
                        if (!refs.TryGetValue(a, out id)) continue;
                        info["parent"] = id;
                        break;
                    }
                    outs.Add(info);
                }
                res["truncated"] = cut;
                res["more"] = more;
                res["ms"] = (int)sw.ElapsedMilliseconds;
            }, "The app did not answer in " + (HardMs / 1000) + " s, so there is no list of its controls");
        }

        private static bool CoveredAt(Node n, IntPtr top)
        {
            Win32.POINT p = new Win32.POINT();
            p.X = n.X + n.W / 2;
            p.Y = n.Y + n.H / 2;
            IntPtr h = Win32.WindowFromPoint(p);
            if (h == IntPtr.Zero) return false;
            IntPtr root = Win32.GetAncestor(h, Win32.GA_ROOT);
            return root != IntPtr.Zero && root != top && (int)PidOf(root) != Program.SelfPid;
        }

        private static void Search(Reading r, string want, string type, List<Hit> hits)
        {
            string plain = Plain(want);
            string[] words = plain.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            Dictionary<Node, Hit> best = new Dictionary<Node, Hit>();
            foreach (Node n in r.All)
            {
                if (n == r.Root) continue; // the window itself is not on the window
                int s = Score(n, want, plain, words);
                if (s <= 0) continue;
                Node owner = Owner(n);
                if (type.Length > 0 && !string.Equals(owner.Type, type, StringComparison.OrdinalIgnoreCase))
                {
                    if (!string.Equals(n.Type, type, StringComparison.OrdinalIgnoreCase)) continue;
                    owner = n;
                }
                Hit h;
                if (!best.TryGetValue(owner, out h))
                {
                    h = new Hit();
                    h.Node = owner;
                    h.In = r;
                    best[owner] = h;
                }
                h.Score = Math.Max(h.Score, s);
            }
            // The same words twice, once inside the other (a link and its text, a list item and its button): one thing.
            foreach (Hit h in best.Values)
            {
                bool twice = false;
                Node a = h.Node.Parent;
                for (int i = 0; i < 6 && a != null && !twice; i++, a = a.Parent)
                {
                    Hit up;
                    if (!best.TryGetValue(a, out up) || Plain(up.Node.Name) != Plain(h.Node.Name)) continue;
                    if (h.Node.Usable && !up.Node.Usable) up.Score = 0;
                    else if (up.Score >= h.Score) twice = true;
                }
                if (twice) h.Score = 0;
            }
            foreach (Hit h in best.Values) if (h.Score > 0) hits.Add(h);
        }

        // { text, type?, hwnd?, skip_pids, others, fresh, max } -> { elements, truncated, where, looked }. It looks at
        // what can be seen in the front window first, then at what is out of view there, then in the other windows.
        public static Dictionary<string, object> Find(Dictionary<string, object> args)
        {
            string want = Args.GetString(args, "text", "").Trim();
            string type = Args.GetString(args, "type", "").Trim();
            if (type.StartsWith("ControlType.", StringComparison.OrdinalIgnoreCase)) type = type.Substring("ControlType.".Length);
            int max = Math.Max(1, Math.Min(100, Args.GetInt(args, "max", 20)));
            bool alsoOthers = Args.GetBool(args, "others", false);
            if (Args.GetBool(args, "fresh", false)) UiaOps.ClearRefs();
            IntPtr front = Target(args);
            HashSet<int> skip = Skip(args);
            return InTime(delegate(Dictionary<string, object> res, UiaOps.CancelFlag cancel)
            {
                List<object> outs = new List<object>();
                res["elements"] = outs;
                res["truncated"] = false;
                if (front == IntPtr.Zero) return;
                Stopwatch sw = Stopwatch.StartNew();
                List<IntPtr> near, others;
                Windows(front, skip, out near, out others);
                List<Hit> hits = new List<Hit>();
                bool cut = false;
                bool skipped = false;
                int looked = 0;
                string denied = null;
                foreach (IntPtr h in near)
                {
                    try
                    {
                        Reading r = Read(h, false, sw, cancel);
                        looked += r.Count;
                        cut |= r.Cut;
                        skipped |= r.Skipped && h == front;
                        Search(r, want, type, hits);
                    }
                    catch (Exception ex) { if (h == front) denied = UiaOps.IsDenied(ex) ? UiaOps.DeniedWords : ex.Message; }
                }
                string where = "front";
                bool seen = hits.Exists(delegate(Hit h) { return !h.Node.Off; });
                if (!seen && skipped && !cut)
                {
                    try
                    {
                        Reading r = Read(front, true, sw, cancel);
                        looked = Math.Max(looked, r.Count);
                        hits.Clear();
                        Search(r, want, type, hits);
                        if (hits.Count > 0) where = "out of view";
                    }
                    catch { }
                }
                if (hits.Count == 0 && alsoOthers)
                {
                    int n = 0;
                    foreach (IntPtr h in others)
                    {
                        if (n++ >= MostWindows || sw.ElapsedMilliseconds > SoftMs / 2 || cancel.Cancelled) break;
                        try
                        {
                            Reading r = Read(h, false, sw, cancel);
                            looked += r.Count;
                            List<Hit> here = new List<Hit>();
                            Search(r, want, type, here);
                            foreach (Hit x in here)
                            {
                                if (x.Node.Off) continue;
                                x.Covered = CoveredAt(x.Node, h);
                                hits.Add(x);
                            }
                        }
                        catch { }
                    }
                    if (hits.Count > 0) where = "other windows";
                }
                hits.Sort(delegate(Hit a, Hit b)
                {
                    if (a.Node.Off != b.Node.Off) return a.Node.Off ? 1 : -1;
                    if (a.Covered != b.Covered) return a.Covered ? 1 : -1;
                    if (a.Score != b.Score) return b.Score.CompareTo(a.Score);
                    if (a.In != b.In) return 0;
                    return a.Node.At.CompareTo(b.Node.At);
                });
                if (hits.Count > max) { cut = true; hits.RemoveRange(max, hits.Count - max); }
                List<Node> nodes = new List<Node>();
                foreach (Hit h in hits) nodes.Add(h.Node);
                TellApart(nodes);
                foreach (Hit h in hits)
                {
                    Dictionary<string, object> info = Out(h.Node);
                    info["score"] = h.Score;
                    if (h.In.Hwnd != front)
                    {
                        info["hwnd"] = h.In.Hwnd.ToInt64();
                        info["window"] = WindowOps.TitleOf(h.In.Hwnd);
                        if (h.Covered) info["covered"] = true;
                    }
                    outs.Add(info);
                }
                res["truncated"] = cut;
                res["where"] = where;
                res["looked"] = looked;
                res["ms"] = (int)sw.ElapsedMilliseconds;
                if (denied != null) res["warning"] = denied;
            }, "UI Automation search timed out after " + (HardMs / 1000) + "s; the app did not answer");
        }

        // ---- one place on the screen

        // The control right under a point, asked for by itself: a tenth of the time of reading the whole window. Null when
        // that is not one of the plain kinds (a web page also listens to clicks on whole parts of itself).
        private static Dictionary<string, object> RightAt(int x, int y)
        {
            try
            {
                AutomationElement el = AutomationElement.FromPoint(new System.Windows.Point(x, y));
                for (int i = 0; i < 5 && el != null; i++)
                {
                    Node n = Make(el.GetUpdatedCache(UiaOps.BuildCacheRequest()), null);
                    if (n.El.Current.ProcessId == Program.SelfPid || x < n.X || y < n.Y || x >= n.X + n.W || y >= n.Y + n.H) return null;
                    if (n.Type == "Document" || n.Type == "Window") return null;
                    if (UsableTypes.Contains(n.Type) || Rows.Contains(n.Type)) return Out(n);
                    el = TreeWalker.ControlViewWalker.GetParent(el);
                }
            }
            catch { }
            return null;
        }

        // What can be used at a point: the button under it, or the one it misses by at most `near` pixels (off_by says
        // by how many). usable: false when there is nothing like that, with what is there instead.
        public static Dictionary<string, object> NextTo(int x, int y, int near)
        {
            Dictionary<string, object> right = RightAt(x, y);
            if (right != null) return right;
            Win32.POINT p = new Win32.POINT();
            p.X = x;
            p.Y = y;
            IntPtr top = Win32.GetAncestor(Win32.WindowFromPoint(p), Win32.GA_ROOT);
            if (top == IntPtr.Zero || (int)PidOf(top) == Program.SelfPid) return null;
            Reading r = Read(top, false, Stopwatch.StartNew(), new UiaOps.CancelFlag());
            // The smallest thing under the point is what is there, and it may be a text on a button. A page can be typed in
            // or not; as a whole it is no thing one clicks.
            Node under = null;
            foreach (Node n in r.All)
            {
                if (n.Off || x < n.X || y < n.Y || x >= n.X + n.W || y >= n.Y + n.H) continue;
                if (under == null || (long)n.W * n.H <= (long)under.W * under.H) under = n;
            }
            if (under == null) return null;
            Node own = under;
            for (int i = 0; i < 6 && own != null && !own.Usable; i++) own = own.Parent;
            if (own != null && own.Usable && !(own.Type == "Document" && IsWeb(top))) return Out(own);
            // Only what lies inside it can be meant by a near miss: next to a drawing area, a toolbar is something else.
            Node best = null;
            double least = near + 0.5;
            Stack<Node> todo = new Stack<Node>();
            todo.Push(under);
            while (todo.Count > 0)
            {
                Node n = todo.Pop();
                foreach (Node k in n.Kids) todo.Push(k);
                if (n == under || !n.Usable || n.Off || n.W < 2 || n.H < 2 || n.Type == "Document") continue;
                double dx = Math.Max(Math.Max(n.X - x, 0), x - (n.X + n.W - 1));
                double dy = Math.Max(Math.Max(n.Y - y, 0), y - (n.Y + n.H - 1));
                double d = Math.Sqrt(dx * dx + dy * dy);
                if (d < least) { least = d; best = n; }
            }
            Dictionary<string, object> info = Out(best ?? under);
            if (best == null) info["usable"] = false;
            else info["off_by"] = (int)Math.Ceiling(least);
            return info;
        }
    }
}
