// What the user sees while an AI uses their computer (computer use, lib/computer/index.js):
//   - a ripple where the AI is about to click (an "aim" ring that closes in, then the click itself),
//   - a thin pink-red frame around the screen the AI is working on,
//   - a small control bar with Pause / Take over / Stop, which turns into "The AI needs your help" (a CAPTCHA, a
//     password) with Done when the AI asks the user to step in,
//   - a notice in the middle of the screen when the user's own mouse or keys paused the AI: what did it, how to keep
//     it from happening again, and Done / Keep control / Stop.
// Every overlay window is click-through or never takes the focus, and is left out of screenshots
// (SetWindowDisplayAffinity WDA_EXCLUDEFROMCAPTURE), so the AI never sees or clicks its own overlay.
// Compiled together with helper.cs (lib/computer/build.js); C# 5, .NET Framework 4.x, no other files.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace ComedyComputer
{
    public static class Overlay
    {
        static Thread ui;
        static HostForm host;
        static BarForm bar;
        static NoticeForm notice;
        static readonly List<EdgeForm> edges = new List<EdgeForm>();
        static readonly List<RippleForm> ripples = new List<RippleForm>();
        static Action<Dictionary<string, object>> emit;
        static readonly ManualResetEvent ready = new ManualResetEvent(false);
        internal static bool excluded = true; // false when Windows can't leave our windows out of screenshots
        static bool guardHidden;

        // Comedy Harness's look: neutral dark gray with the pink-red accent, no glow.
        internal static readonly Color Accent = Color.FromArgb(0xED, 0x25, 0x53);
        internal static readonly Color AccentHover = Color.FromArgb(0xF2, 0x4A, 0x71);
        internal static readonly Color Bg = Color.FromArgb(0x1F, 0x1F, 0x1F);
        internal static readonly Color Line = Color.FromArgb(0x3A, 0x3A, 0x3A);
        internal static readonly Color Text = Color.FromArgb(0xEC, 0xEC, 0xEC);
        internal static readonly Color Muted = Color.FromArgb(0x9E, 0x9E, 0x9E);
        internal static readonly Color BtnBg = Color.FromArgb(0x2B, 0x2B, 0x2B);
        internal static readonly Color BtnHover = Color.FromArgb(0x36, 0x36, 0x36);

        public static void Start(Action<Dictionary<string, object>> emitEvent)
        {
            emit = emitEvent;
            ui = new Thread(UiMain);
            ui.IsBackground = true;
            ui.Name = "overlay";
            ui.SetApartmentState(ApartmentState.STA);
            ui.Start();
            ready.WaitOne(5000);
        }

        static void UiMain()
        {
            try { Application.EnableVisualStyles(); } catch { }
            host = new HostForm();
            IntPtr unused = host.Handle; // the handle must exist before anyone Invokes onto this thread
            ready.Set();
            Application.Run();
        }

        internal static void Send(Dictionary<string, object> evt)
        {
            try { if (emit != null) emit(evt); } catch { }
        }

        public static Dictionary<string, object> Handle(string cmd, Dictionary<string, object> args)
        {
            if (host == null || host.IsDisposed) throw new Exception("The overlay is not running.");
            Dictionary<string, object> result = null;
            Exception failure = null;
            host.Invoke((MethodInvoker)delegate
            {
                try { result = HandleOnUi(cmd, args ?? new Dictionary<string, object>()); }
                catch (Exception e) { failure = e; }
            });
            if (failure != null) throw failure;
            return result;
        }

        public static IntPtr[] Handles()
        {
            List<IntPtr> list = new List<IntPtr>();
            if (host == null) return list.ToArray();
            try
            {
                host.Invoke((MethodInvoker)delegate
                {
                    if (bar != null && !bar.IsDisposed) list.Add(bar.Handle);
                    if (notice != null && !notice.IsDisposed) list.Add(notice.Handle);
                    foreach (EdgeForm e in edges) if (!e.IsDisposed) list.Add(e.Handle);
                    foreach (RippleForm r in ripples) if (!r.IsDisposed) list.Add(r.Handle);
                });
            }
            catch { }
            return list.ToArray();
        }

        public static void Stop()
        {
            if (host == null) return;
            try
            {
                host.Invoke((MethodInvoker)delegate
                {
                    HideAll();
                    Application.ExitThread();
                });
            }
            catch { }
        }

        // ------------------------------------------------------------------ commands (on the UI thread)
        static Dictionary<string, object> HandleOnUi(string cmd, Dictionary<string, object> a)
        {
            Dictionary<string, object> r = new Dictionary<string, object>();
            switch (cmd)
            {
                case "overlay_ripple":
                    {
                        int x = Num(a, "x", 0), y = Num(a, "y", 0);
                        string kind = Str(a, "kind", "click");
                        if (kind == "double")
                        {
                            Ripple(x, y, "click", 0, 0, 0);
                            Ripple(x, y, "click", 0, 0, 130);
                        }
                        else Ripple(x, y, kind, Num(a, "to_x", x), Num(a, "to_y", y), 0);
                        break;
                    }
                case "overlay_bar":
                    {
                        string state = Str(a, "state", "active");
                        if (state == "hidden") { if (bar != null) bar.Hide(); break; }
                        if (bar == null || bar.IsDisposed) bar = new BarForm();
                        bar.Apply(a);
                        break;
                    }
                case "overlay_notice":
                    {
                        // The user's own mouse or keys paused the AI: a card in the middle of its screen says so.
                        if (!Bool(a, "on", true)) { if (notice != null && !notice.IsDisposed) notice.HideNotice(); break; }
                        if (notice == null || notice.IsDisposed) notice = new NoticeForm();
                        notice.Apply(a);
                        break;
                    }
                case "overlay_frame":
                    {
                        bool on = Bool(a, "on", true);
                        foreach (EdgeForm e in edges) { e.Close(); e.Dispose(); }
                        edges.Clear();
                        if (on)
                        {
                            Mon m = Monitor(a);
                            int t = Math.Max(2, (int)Math.Round(3 * m.Scale));
                            edges.Add(new EdgeForm(new Rectangle(m.Bounds.X, m.Bounds.Y, m.Bounds.Width, t)));
                            edges.Add(new EdgeForm(new Rectangle(m.Bounds.X, m.Bounds.Bottom - t, m.Bounds.Width, t)));
                            edges.Add(new EdgeForm(new Rectangle(m.Bounds.X, m.Bounds.Y + t, t, m.Bounds.Height - 2 * t)));
                            edges.Add(new EdgeForm(new Rectangle(m.Bounds.Right - t, m.Bounds.Y + t, t, m.Bounds.Height - 2 * t)));
                            foreach (EdgeForm e in edges) e.ShowEdge();
                        }
                        break;
                    }
                case "overlay_avoid":
                    {
                        // A click is about to land where the bar sits: the bar moves to the other edge of its screen,
                        // so the AI's click reaches the app under it.
                        bool moved = false;
                        if (bar != null && !bar.IsDisposed && bar.Visible)
                        {
                            Rectangle zone = bar.Bounds;
                            int pad = (int)Math.Round(16 * bar.Dpi);
                            zone.Inflate(pad, pad);
                            if (zone.Contains(Num(a, "x", int.MinValue), Num(a, "y", int.MinValue))) { bar.Flip(); moved = true; }
                        }
                        r["moved"] = moved;
                        break;
                    }
                case "overlay_capture_guard":
                    {
                        // Only needed where Windows can't leave our windows out of screenshots: hide them meanwhile.
                        bool on = Bool(a, "on", false);
                        if (!excluded)
                        {
                            if (on && !guardHidden) { SetAllVisible(false); guardHidden = true; }
                            else if (!on && guardHidden) { SetAllVisible(true); guardHidden = false; }
                        }
                        break;
                    }
                case "overlay_hide":
                    HideAll();
                    break;
                case "overlay_snapshot":
                    {
                        // The overlay is left out of screenshots, so checks (and pixel audits) ask it for its own picture:
                        // the bar as it is now, and a strip of ripple frames.
                        string path = Str(a, "path", "");
                        if (path.Length == 0) throw new Exception("overlay_snapshot needs a path.");
                        if (Str(a, "what", "bar") == "ripple")
                        {
                            r["path"] = RippleForm.Strip(Str(a, "kind", "click"), Num(a, "frames", 8), path);
                        }
                        else if (Str(a, "what", "bar") == "notice")
                        {
                            if (notice == null || notice.IsDisposed || !notice.Visible) throw new Exception("The notice is not showing.");
                            using (Bitmap bmp = new Bitmap(notice.Width, notice.Height))
                            {
                                notice.DrawToBitmap(bmp, new Rectangle(0, 0, notice.Width, notice.Height));
                                bmp.Save(path, ImageFormat.Png);
                            }
                            r["path"] = path;
                            r["layout"] = notice.Layout();
                        }
                        else
                        {
                            if (bar == null || bar.IsDisposed || !bar.Visible) throw new Exception("The bar is not showing.");
                            using (Bitmap bmp = new Bitmap(bar.Width, bar.Height))
                            {
                                bar.DrawToBitmap(bmp, new Rectangle(0, 0, bar.Width, bar.Height));
                                bmp.Save(path, ImageFormat.Png);
                            }
                            r["path"] = path;
                        }
                        break;
                    }
                case "overlay_status":
                    break;
                default:
                    throw new Exception("Unknown overlay command " + cmd + ".");
            }
            r["bar"] = BarInfo();
            r["notice"] = notice != null && !notice.IsDisposed && notice.Visible;
            r["excluded"] = excluded;
            return r;
        }

        static Dictionary<string, object> BarInfo()
        {
            Dictionary<string, object> b = new Dictionary<string, object>();
            bool shown = bar != null && !bar.IsDisposed && bar.Visible;
            b["visible"] = shown;
            if (shown)
            {
                b["x"] = bar.Left; b["y"] = bar.Top; b["width"] = bar.Width; b["height"] = bar.Height;
                b["state"] = bar.State;
            }
            return b;
        }

        static void HideAll()
        {
            if (bar != null && !bar.IsDisposed) bar.Hide();
            if (notice != null && !notice.IsDisposed) notice.HideNotice();
            foreach (EdgeForm e in edges) { e.Close(); e.Dispose(); }
            edges.Clear();
            foreach (RippleForm rf in ripples.ToArray()) { rf.Close(); rf.Dispose(); }
            ripples.Clear();
        }

        static void SetAllVisible(bool on)
        {
            if (bar != null && !bar.IsDisposed && bar.State != "hidden") { if (on) bar.ShowBar(); else bar.Hide(); }
            if (notice != null && !notice.IsDisposed && notice.Wanted) { if (on) notice.ShowNotice(); else notice.Hide(); }
            foreach (EdgeForm e in edges) { if (on) e.ShowEdge(); else e.Hide(); }
            foreach (RippleForm rf in ripples) { if (on) rf.Show(); else rf.Hide(); }
        }

        static void Ripple(int x, int y, string kind, int toX, int toY, int delayMs)
        {
            RippleForm rf = new RippleForm(x, y, kind, toX, toY, delayMs);
            ripples.Add(rf);
            rf.FormClosed += delegate { ripples.Remove(rf); };
            rf.Begin();
        }

        // ------------------------------------------------------------------ monitors (physical pixels)
        internal struct Mon { public Rectangle Bounds; public Rectangle Work; public float Scale; }

        internal static Mon MonitorAt(int x, int y)
        {
            Native.POINT p; p.X = x; p.Y = y;
            IntPtr hm = Native.MonitorFromPoint(p, 2 /* nearest */);
            Native.MONITORINFO mi = new Native.MONITORINFO();
            mi.cbSize = Marshal.SizeOf(typeof(Native.MONITORINFO));
            Native.GetMonitorInfo(hm, ref mi);
            Mon m;
            m.Bounds = Rectangle.FromLTRB(mi.rcMonitor.Left, mi.rcMonitor.Top, mi.rcMonitor.Right, mi.rcMonitor.Bottom);
            m.Work = Rectangle.FromLTRB(mi.rcWork.Left, mi.rcWork.Top, mi.rcWork.Right, mi.rcWork.Bottom);
            uint dx = 96, dy = 96;
            try { Native.GetDpiForMonitor(hm, 0, out dx, out dy); } catch { }
            m.Scale = Math.Max(1f, dx / 96f);
            return m;
        }

        // The screen named by the arguments: a point on it (x, y), else the one with the mouse.
        internal static Mon Monitor(Dictionary<string, object> a)
        {
            if (a.ContainsKey("x") && a.ContainsKey("y")) return MonitorAt(Num(a, "x", 0), Num(a, "y", 0));
            return MonitorAt(Cursor.Position.X, Cursor.Position.Y);
        }

        // ------------------------------------------------------------------ argument helpers
        internal static int Num(Dictionary<string, object> a, string k, int def)
        {
            object v;
            if (a == null || !a.TryGetValue(k, out v) || v == null) return def;
            try { return (int)Math.Round(Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture)); } catch { return def; }
        }
        internal static string Str(Dictionary<string, object> a, string k, string def)
        {
            object v;
            if (a == null || !a.TryGetValue(k, out v) || v == null) return def;
            return Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture);
        }
        internal static bool Bool(Dictionary<string, object> a, string k, bool def)
        {
            object v;
            if (a == null || !a.TryGetValue(k, out v) || v == null) return def;
            if (v is bool) return (bool)v;
            string s = Convert.ToString(v).ToLowerInvariant();
            return s == "true" || s == "1" || s == "yes";
        }

        internal static void Exclude(IntPtr h)
        {
            // Left out of every screenshot (Windows 10 2004+). Older Windows: overlay_capture_guard hides them instead.
            if (!Native.SetWindowDisplayAffinity(h, 0x11)) excluded = false;
        }

        internal static void KeepOnTop(IntPtr h)
        {
            Native.SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 /* NOSIZE|NOMOVE|NOACTIVATE */);
        }
    }

    // The invisible window the overlay thread Invokes through.
    class HostForm : Form
    {
        public HostForm() { ShowInTaskbar = false; FormBorderStyle = FormBorderStyle.None; Size = new Size(1, 1); }
        protected override void SetVisibleCore(bool value) { base.SetVisibleCore(false); }
    }

    // ---------------------------------------------------------------------- the frame around the screen
    class EdgeForm : Form
    {
        readonly Rectangle where;
        public EdgeForm(Rectangle r)
        {
            where = r;
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            AutoScaleMode = AutoScaleMode.None;
            BackColor = Overlay.Accent;
            Bounds = r;
        }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                // layered + transparent: clicks and hit tests go straight through to what is underneath
                cp.ExStyle |= Native.WS_EX_LAYERED | Native.WS_EX_TRANSPARENT | Native.WS_EX_TOOLWINDOW | Native.WS_EX_NOACTIVATE | Native.WS_EX_TOPMOST;
                return cp;
            }
        }
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            Native.SetLayeredWindowAttributes(Handle, 0, 235, 2 /* LWA_ALPHA */);
            Overlay.Exclude(Handle);
        }
        public void ShowEdge()
        {
            if (!Visible) Show();
            Native.SetWindowPos(Handle, new IntPtr(-1), where.X, where.Y, where.Width, where.Height, 0x0010 | 0x0040 /* NOACTIVATE|SHOWWINDOW */);
        }
    }

    // ---------------------------------------------------------------------- the click ripple
    // A per-pixel-alpha window (UpdateLayeredWindow) centred on the point, animated, then gone.
    class RippleForm : Form
    {
        readonly int cx, cy, toX, toY, delay;
        readonly string kind;
        readonly float s;
        readonly Rectangle area; // physical pixels
        System.Windows.Forms.Timer timer;
        DateTime started;
        int durationMs;

        public RippleForm(int x, int y, string kind, int toX, int toY, int delayMs)
        {
            cx = x; cy = y; this.kind = kind; this.toX = toX; this.toY = toY; delay = delayMs;
            s = Overlay.MonitorAt(x, y).Scale;
            int half = (int)Math.Ceiling(56 * s);
            if (kind == "drag")
            {
                int l = Math.Min(x, toX) - half, t = Math.Min(y, toY) - half;
                area = Rectangle.FromLTRB(l, t, Math.Max(x, toX) + half, Math.Max(y, toY) + half);
            }
            else area = new Rectangle(x - half, y - half, half * 2, half * 2);
            durationMs = kind == "aim" ? 340 : kind == "drag" ? 700 : kind.StartsWith("scroll") ? 520 : 560;
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            AutoScaleMode = AutoScaleMode.None;
            Bounds = area;
        }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= Native.WS_EX_LAYERED | Native.WS_EX_TRANSPARENT | Native.WS_EX_TOOLWINDOW | Native.WS_EX_NOACTIVATE | Native.WS_EX_TOPMOST;
                return cp;
            }
        }
        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Overlay.Exclude(Handle); }

        public void Begin()
        {
            started = DateTime.UtcNow.AddMilliseconds(delay);
            Render(0f); // the first frame before showing, so nothing flashes
            Show();
            Overlay.KeepOnTop(Handle);
            timer = new System.Windows.Forms.Timer();
            timer.Interval = 15;
            timer.Tick += delegate
            {
                double ms = (DateTime.UtcNow - started).TotalMilliseconds;
                if (ms < 0) return;
                float p = (float)Math.Min(1.0, ms / durationMs);
                Render(p);
                if (p >= 1f) { timer.Stop(); timer.Dispose(); Close(); Dispose(); }
            };
            timer.Start();
        }

        static float EaseOut(float t) { return 1f - (1f - t) * (1f - t) * (1f - t); }

        void Render(float p)
        {
            using (Bitmap bmp = Frame(p)) Layered.Apply(Handle, bmp, area.Location);
        }

        Bitmap Frame(float p)
        {
            Bitmap bmp = new Bitmap(area.Width, area.Height, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);
                float x = cx - area.X, y = cy - area.Y;
                if (kind == "aim") DrawAim(g, x, y, p);
                else if (kind == "drag") DrawDrag(g, x, y, toX - area.X, toY - area.Y, p);
                else if (kind == "scroll_up" || kind == "scroll_down") DrawScroll(g, x, y, kind == "scroll_up", p);
                else DrawClick(g, x, y, p, kind == "right");
            }
            return bmp;
        }

        // Frames of one ripple side by side on a mid-gray background (for checks and pixel audits).
        public static string Strip(string kind, int frames, string path)
        {
            frames = Math.Max(2, Math.Min(24, frames));
            Point c = Cursor.Position;
            RippleForm rf = new RippleForm(c.X, c.Y, kind, c.X + 120, c.Y + 40, 0);
            try
            {
                Rectangle ar = rf.area; // a copy: the form is a marshal-by-reference object
                int w = ar.Width, h = ar.Height;
                using (Bitmap strip = new Bitmap(w * frames, h, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(strip))
                    {
                        g.Clear(Color.FromArgb(0x80, 0x80, 0x80));
                        for (int i = 0; i < frames; i++)
                            using (Bitmap f = rf.Frame(i / (float)(frames - 1))) g.DrawImage(f, i * w, 0, w, h);
                    }
                    strip.Save(path, ImageFormat.Png);
                }
            }
            finally { rf.Dispose(); }
            return path;
        }

        // A ring that closes in on the point: where the AI is about to act.
        void DrawAim(Graphics g, float x, float y, float p)
        {
            float e = EaseOut(p);
            float r = (30 - 20 * e) * s;
            int alpha = (int)(255 * Math.Min(1f, p * 3f));
            Ring(g, x, y, r, 2.5f * s, Overlay.Accent, alpha);
            if (p > 0.55f)
            {
                int a2 = (int)(255 * Math.Min(1f, (p - 0.55f) / 0.3f));
                Dot(g, x, y, 3.2f * s, Overlay.Accent, a2);
            }
        }

        // The click: a filled pulse and a ring that spread and fade.
        void DrawClick(Graphics g, float x, float y, float p, bool right)
        {
            float e = EaseOut(p);
            Dot(g, x, y, (5 + 20 * e) * s, Overlay.Accent, (int)(110 * (1 - p)));
            Ring(g, x, y, (8 + 34 * e) * s, (3f - 1.6f * e) * s, Overlay.Accent, (int)(255 * (1 - p)));
            if (right) Ring(g, x, y, (4 + 18 * e) * s, 1.6f * s, Color.White, (int)(230 * (1 - p)));
            Dot(g, x, y, 3.2f * s, Overlay.Accent, (int)(255 * (1 - p * p)));
        }

        // Scrolling: three chevrons sliding the way the page moves.
        void DrawScroll(Graphics g, float x, float y, bool up, float p)
        {
            float dir = up ? -1f : 1f;
            for (int i = 0; i < 3; i++)
            {
                float t = Math.Max(0f, Math.Min(1f, p * 1.4f - i * 0.18f));
                if (t <= 0f) continue;
                float yy = y + dir * (-14 + 28 * EaseOut(t) + i * 9) * s;
                int alpha = (int)(255 * Math.Sin(Math.PI * t));
                Chevron(g, x, yy, 9 * s, up, alpha);
            }
        }

        // A drag: the path from start to end, drawn as it goes, with a ring at each end.
        void DrawDrag(Graphics g, float x0, float y0, float x1, float y1, float p)
        {
            float e = EaseOut(Math.Min(1f, p * 1.5f));
            float fade = p < 0.7f ? 1f : 1f - (p - 0.7f) / 0.3f;
            float xe = x0 + (x1 - x0) * e, ye = y0 + (y1 - y0) * e;
            using (Pen white = new Pen(Color.FromArgb((int)(200 * fade), Color.White), 5f * s))
            using (Pen pen = new Pen(Color.FromArgb((int)(255 * fade), Overlay.Accent), 2.6f * s))
            {
                white.StartCap = white.EndCap = LineCap.Round;
                pen.StartCap = pen.EndCap = LineCap.Round;
                g.DrawLine(white, x0, y0, xe, ye);
                g.DrawLine(pen, x0, y0, xe, ye);
            }
            Ring(g, x0, y0, 9 * s, 2.2f * s, Overlay.Accent, (int)(255 * fade));
            Dot(g, xe, ye, 4 * s, Overlay.Accent, (int)(255 * fade));
        }

        // Every mark has a thin white outline so it shows on dark and light apps alike.
        static void Ring(Graphics g, float x, float y, float r, float w, Color c, int alpha)
        {
            if (alpha <= 0 || r <= 0) return;
            alpha = Math.Min(255, alpha);
            using (Pen halo = new Pen(Color.FromArgb(alpha * 3 / 4, Color.White), w + 2f))
                g.DrawEllipse(halo, x - r, y - r, r * 2, r * 2);
            using (Pen pen = new Pen(Color.FromArgb(alpha, c), w))
                g.DrawEllipse(pen, x - r, y - r, r * 2, r * 2);
        }
        static void Dot(Graphics g, float x, float y, float r, Color c, int alpha)
        {
            if (alpha <= 0 || r <= 0) return;
            alpha = Math.Min(255, alpha);
            using (SolidBrush halo = new SolidBrush(Color.FromArgb(alpha * 3 / 4, Color.White)))
                g.FillEllipse(halo, x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2);
            using (SolidBrush b = new SolidBrush(Color.FromArgb(alpha, c)))
                g.FillEllipse(b, x - r, y - r, r * 2, r * 2);
        }
        static void Chevron(Graphics g, float x, float y, float w, bool up, int alpha)
        {
            if (alpha <= 0) return;
            float h = w * 0.55f * (up ? -1 : 1);
            PointF[] pts = { new PointF(x - w, y - h / 2), new PointF(x, y + h / 2), new PointF(x + w, y - h / 2) };
            using (Pen halo = new Pen(Color.FromArgb(alpha * 3 / 4, Color.White), 5f))
            { halo.StartCap = halo.EndCap = LineCap.Round; halo.LineJoin = LineJoin.Round; g.DrawLines(halo, pts); }
            using (Pen pen = new Pen(Color.FromArgb(alpha, Overlay.Accent), 2.8f))
            { pen.StartCap = pen.EndCap = LineCap.Round; pen.LineJoin = LineJoin.Round; g.DrawLines(pen, pts); }
        }
    }

    // ---------------------------------------------------------------------- the control bar
    class BarForm : Form
    {
        class Btn { public string Id; public string Label; public bool Primary; public Rectangle R; }

        public string State = "active";
        string title = "", status = "", message = "";
        readonly Dictionary<string, string> labels = new Dictionary<string, string>();
        readonly List<Btn> buttons = new List<Btn>();
        Btn hover, pressed;
        public float Dpi = 1f;
        Rectangle screen, work;
        bool atBottom, userPlaced;
        bool dragging; Point dragFrom, formFrom;
        System.Windows.Forms.Timer pulse;
        float pulseT;
        Font titleFont, smallFont, btnFont;

        public BarForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            AutoScaleMode = AutoScaleMode.None;
            BackColor = Overlay.Bg;
            DoubleBuffered = true;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
            pulse = new System.Windows.Forms.Timer();
            pulse.Interval = 50;
            pulse.Tick += delegate { pulseT += 0.05f; if (State == "active") Invalidate(DotRect()); };
        }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= Native.WS_EX_TOOLWINDOW | Native.WS_EX_NOACTIVATE | Native.WS_EX_TOPMOST;
                cp.ClassStyle |= 0x00020000; // CS_DROPSHADOW: a soft shadow, no glow
                return cp;
            }
        }
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            int round = 2; // DWMWCP_ROUND: Windows 11's rounded corners
            try { Native.DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { }
            Overlay.Exclude(Handle);
        }
        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x0021) { m.Result = (IntPtr)3; return; } // WM_MOUSEACTIVATE → MA_NOACTIVATE: clicks never steal the focus
            base.WndProc(ref m);
        }

        int P(float dip) { return (int)Math.Round(dip * Dpi); }

        public void Apply(Dictionary<string, object> a)
        {
            State = Overlay.Str(a, "state", State);
            title = Overlay.Str(a, "title", title);
            status = Overlay.Str(a, "status", "");
            message = Overlay.Str(a, "message", "");
            object lv;
            if (a.TryGetValue("labels", out lv) && lv is Dictionary<string, object>)
                foreach (KeyValuePair<string, object> kv in (Dictionary<string, object>)lv) labels[kv.Key] = Convert.ToString(kv.Value);
            // The screen the AI works on: a point on it, else where the mouse is.
            Overlay.Mon mon = Overlay.Monitor(a);
            bool newScreen = mon.Bounds != screen;
            screen = mon.Bounds; work = mon.Work;
            if (Math.Abs(mon.Scale - Dpi) > 0.01f || titleFont == null)
            {
                Dpi = mon.Scale;
                if (titleFont != null) { titleFont.Dispose(); smallFont.Dispose(); btnFont.Dispose(); }
                titleFont = new Font("Segoe UI Semibold", 13f * Dpi, GraphicsUnit.Pixel);
                smallFont = new Font("Segoe UI", 12f * Dpi, GraphicsUnit.Pixel);
                btnFont = new Font("Segoe UI", 12.5f * Dpi, GraphicsUnit.Pixel);
            }
            if (newScreen) userPlaced = false;
            buttons.Clear();
            if (State == "active")
            {
                AddBtn("pause", "Pause", false); AddBtn("takeover", "Take over", false); AddBtn("stop", "Stop", true);
            }
            else if (State == "paused")
            {
                AddBtn("resume", "Resume", true); AddBtn("stop", "Stop", false);
            }
            else // takeover / help: the user's turn
            {
                AddBtn("done", "Done", true); AddBtn("stop", "Stop", false);
            }
            Relayout();
            if (State == "active") pulse.Start(); else pulse.Stop();
            ShowBar();
            Invalidate();
        }

        void AddBtn(string id, string fallback, bool primary)
        {
            Btn b = new Btn();
            b.Id = id; b.Primary = primary;
            string l;
            b.Label = labels.TryGetValue(id, out l) && !string.IsNullOrEmpty(l) ? l : fallback;
            buttons.Add(b);
        }

        // Sizes in whole screen pixels (the app's rule: text and boxes on the pixel grid).
        void Relayout()
        {
            int padX = P(14), gap = P(6), btnH = P(28), btnPad = P(12);
            int textLeft = P(32);
            int btnsW = 0;
            foreach (Btn b in buttons)
            {
                int tw = TextW(b.Label, btnFont);
                b.R = new Rectangle(0, 0, Math.Max(P(64), tw + btnPad * 2), btnH);
                btnsW += b.R.Width;
            }
            btnsW += gap * Math.Max(0, buttons.Count - 1);
            int textW = Math.Max(TextW(title, titleFont), TextW(status, smallFont));
            int width = Math.Min(Math.Max(P(420), textLeft + textW + P(20) + btnsW + padX), Math.Min(P(640), work.Width - P(24)));
            int msgH = 0;
            if (!string.IsNullOrEmpty(message))
            {
                Size ms;
                using (Graphics g = CreateGraphics())
                    ms = TextRenderer.MeasureText(g, message, smallFont, new Size(width - textLeft - padX, int.MaxValue), TextFormatFlags.WordBreak | TextFormatFlags.NoPadding);
                msgH = Math.Min(ms.Height, P(80)) + P(8);
            }
            int rowH = P(52);
            int height = rowH + msgH;
            int bx = width - padX - btnsW;
            int by = (rowH - btnH) / 2;
            foreach (Btn b in buttons) { b.R.X = bx; b.R.Y = by; bx += b.R.Width + gap; }
            Size = new Size(width, height);
            if (!userPlaced) Place();
        }

        void Place()
        {
            int x = work.X + (work.Width - Width) / 2;
            int y = atBottom ? work.Bottom - Height - P(14) : work.Y + P(14);
            Location = new Point(x, y);
        }

        // The AI is about to click under the bar: it moves to the other edge of the screen.
        public void Flip() { atBottom = !atBottom; userPlaced = false; Place(); Overlay.KeepOnTop(Handle); }

        public void ShowBar()
        {
            if (!Visible) Show();
            Overlay.KeepOnTop(Handle);
        }

        Rectangle DotRect() { int d = P(10); return new Rectangle(P(14), (P(52) - d) / 2, d, d); }
        // (the AI's message, when it asks for help, goes under the title row)

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Overlay.Bg);
            using (Pen border = new Pen(Overlay.Line, 1f)) g.DrawRectangle(border, 0, 0, Width - 1, Height - 1);
            int msgTop = P(46);
            // the "working" dot: pink-red and breathing while the AI acts, gray while it waits
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle d = DotRect();
            Color dc = State == "active" ? Color.FromArgb((int)(150 + 105 * (0.5 + 0.5 * Math.Sin(pulseT * 4))), Overlay.Accent) : State == "paused" ? Overlay.Muted : Overlay.Accent;
            using (SolidBrush b = new SolidBrush(dc)) g.FillEllipse(b, d);
            g.SmoothingMode = SmoothingMode.None;

            int textLeft = P(32);
            int textRight = (buttons.Count > 0 ? buttons[0].R.X : Width) - P(12);
            if (!string.IsNullOrEmpty(message))
            {
                // the AI's own words when it asks for help, under the title row
                Rectangle mr = new Rectangle(textLeft, msgTop, Width - textLeft - P(14), Height - msgTop - P(10));
                TextRenderer.DrawText(g, message, smallFont, mr, Overlay.Text, TextFormatFlags.WordBreak | TextFormatFlags.NoPadding | TextFormatFlags.EndEllipsis);
            }
            int rowTop = 0;
            if (string.IsNullOrEmpty(status)) DrawCapsCentered(g, title, titleFont, Overlay.Text, textLeft, textRight, rowTop + P(26));
            else
            {
                DrawCapsCentered(g, title, titleFont, Overlay.Text, textLeft, textRight, rowTop + P(18));
                DrawCapsCentered(g, status, smallFont, Overlay.Muted, textLeft, textRight, rowTop + P(35));
            }
            foreach (Btn b in buttons) DrawButton(g, b);
        }

        // A line's width as it will be drawn. Measured on a device context of this window: TextRenderer's overload
        // without one ignores NoPadding and adds a sixth of an em each side, which put button labels off centre.
        int TextW(string text, Font f)
        {
            if (string.IsNullOrEmpty(text)) return 0;
            using (Graphics g = CreateGraphics())
                return TextRenderer.MeasureText(g, text, f, Size.Empty, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;
        }

        // Text placed so its capital letters sit exactly on the centre line (Segoe UI: cap height 1434, GDI ascent
        // 2210 of 2048 units), left-aligned (or centred between left and right) and cut with "…" when too long.
        internal static void DrawCapsCentered(Graphics g, string text, Font f, Color c, int left, int right, int centreY, bool centre = false)
        {
            float em = f.Size; // pixels
            int capH = (int)Math.Round(em * 1434f / 2048f);
            int ascent = (int)Math.Round(em * 2210f / 2048f);
            int baseline = centreY + (capH + 1) / 2;
            int top = baseline - ascent;
            int lineH = (int)Math.Ceiling(em * 2724f / 2048f);
            TextRenderer.DrawText(g, text, f, new Rectangle(left, top, Math.Max(0, right - left), lineH), c,
                (centre ? TextFormatFlags.HorizontalCenter : TextFormatFlags.Left) | TextFormatFlags.Top | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis);
        }

        void DrawButton(Graphics g, Btn b)
        {
            bool hot = hover == b, down = pressed == b;
            Color fill = b.Primary ? (hot ? Overlay.AccentHover : Overlay.Accent) : (hot ? Overlay.BtnHover : Overlay.BtnBg);
            if (down) fill = b.Primary ? Overlay.Accent : Overlay.Line;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (GraphicsPath path = Rounded(b.R, P(6)))
            {
                using (SolidBrush br = new SolidBrush(fill)) g.FillPath(br, path);
                if (!b.Primary) using (Pen p = new Pen(Overlay.Line, 1f)) g.DrawPath(p, path);
            }
            g.SmoothingMode = SmoothingMode.None;
            // centred by the same device context that draws it
            DrawCapsCentered(g, b.Label, btnFont, b.Primary ? Color.White : Overlay.Text, b.R.X + P(4), b.R.Right - P(4), b.R.Y + b.R.Height / 2, true);
        }

        internal static GraphicsPath Rounded(Rectangle r, int radius)
        {
            GraphicsPath p = new GraphicsPath();
            int d = radius * 2;
            RectangleF rf = new RectangleF(r.X + 0.5f, r.Y + 0.5f, r.Width - 1f, r.Height - 1f);
            p.AddArc(rf.X, rf.Y, d, d, 180, 90);
            p.AddArc(rf.Right - d, rf.Y, d, d, 270, 90);
            p.AddArc(rf.Right - d, rf.Bottom - d, d, d, 0, 90);
            p.AddArc(rf.X, rf.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }

        Btn At(Point p) { foreach (Btn b in buttons) if (b.R.Contains(p)) return b; return null; }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            if (dragging)
            {
                Point now = Cursor.Position;
                Location = new Point(formFrom.X + now.X - dragFrom.X, formFrom.Y + now.Y - dragFrom.Y);
                userPlaced = true;
                return;
            }
            Btn h = At(e.Location);
            if (h != hover) { hover = h; Cursor = h != null ? Cursors.Hand : Cursors.Default; Invalidate(); }
        }
        protected override void OnMouseEnter(EventArgs e) { Overlay.Send(Evt("bar_hover", true)); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e)
        {
            hover = null; Invalidate();
            Overlay.Send(Evt("bar_hover", false));
            base.OnMouseLeave(e);
        }
        protected override void OnMouseDown(MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            pressed = At(e.Location);
            if (pressed == null) { dragging = true; dragFrom = Cursor.Position; formFrom = Location; } // drag the bar by its body
            Invalidate();
        }
        protected override void OnMouseUp(MouseEventArgs e)
        {
            dragging = false;
            Btn was = pressed; pressed = null; Invalidate();
            if (was != null && was == At(e.Location))
            {
                Dictionary<string, object> evt = new Dictionary<string, object>();
                evt["event"] = "bar";
                evt["action"] = was.Id;
                Overlay.Send(evt);
            }
        }

        static Dictionary<string, object> Evt(string name, bool on)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["event"] = name; d["on"] = on;
            return d;
        }
    }

    // ---------------------------------------------------------------------- the notice in the middle of the screen
    // The user's own mouse or keys paused the AI. A card in the middle of the AI's screen says what did it, so it does
    // not happen again by accident, and offers Done (the AI carries on), Keep control (the card goes; the bar keeps its
    // Done) and Stop. Like the bar, it never takes the focus and is left out of screenshots. Everything is centred.
    class NoticeForm : Form
    {
        class Btn { public string Id; public string Label; public bool Primary; public Rectangle R; }

        const TextFormatFlags Wrap = TextFormatFlags.WordBreak | TextFormatFlags.NoPadding | TextFormatFlags.TextBoxControl;
        string title = "", cause = "", body = "", action = "";
        readonly Dictionary<string, string> labels = new Dictionary<string, string>();
        readonly List<Btn> buttons = new List<Btn>();
        Btn hover, pressed;
        float dpi = 1f;
        Rectangle work;
        Font titleFont, causeFont, bodyFont, btnFont;
        Rectangle iconR, titleR, causeBox, causeR, bodyR, actionR;
        public bool Wanted; // asked for (the capture guard on old Windows hides it only for a moment)

        public NoticeForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            AutoScaleMode = AutoScaleMode.None;
            BackColor = Overlay.Bg;
            DoubleBuffered = true;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw, true);
        }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= Native.WS_EX_TOOLWINDOW | Native.WS_EX_NOACTIVATE | Native.WS_EX_TOPMOST;
                cp.ClassStyle |= 0x00020000; // CS_DROPSHADOW
                return cp;
            }
        }
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            int round = 2; // DWMWCP_ROUND
            try { Native.DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { }
            Overlay.Exclude(Handle);
        }
        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x0021) { m.Result = (IntPtr)3; return; } // MA_NOACTIVATE: clicking it never takes the focus
            base.WndProc(ref m);
        }

        int P(float dip) { return (int)Math.Round(dip * dpi); }

        public void Apply(Dictionary<string, object> a)
        {
            title = Overlay.Str(a, "title", "");
            cause = Overlay.Str(a, "cause", "");
            body = Overlay.Str(a, "body", "").Replace("\r", "");
            // the body's last line is what to do now ("Click Done…"): it shows brighter, under the rest
            int nl = body.LastIndexOf('\n');
            action = nl >= 0 ? body.Substring(nl + 1).Trim() : "";
            if (nl >= 0) body = body.Substring(0, nl).Trim();
            object lv;
            if (a.TryGetValue("labels", out lv) && lv is Dictionary<string, object>)
                foreach (KeyValuePair<string, object> kv in (Dictionary<string, object>)lv) labels[kv.Key] = Convert.ToString(kv.Value);
            Overlay.Mon mon = Overlay.Monitor(a);
            work = mon.Work;
            if (Math.Abs(mon.Scale - dpi) > 0.01f || titleFont == null)
            {
                dpi = mon.Scale;
                if (titleFont != null) { titleFont.Dispose(); causeFont.Dispose(); bodyFont.Dispose(); btnFont.Dispose(); }
                titleFont = new Font("Segoe UI Semibold", 20f * dpi, GraphicsUnit.Pixel);
                causeFont = new Font("Segoe UI Semibold", 14f * dpi, GraphicsUnit.Pixel);
                bodyFont = new Font("Segoe UI", 13f * dpi, GraphicsUnit.Pixel);
                btnFont = new Font("Segoe UI", 13f * dpi, GraphicsUnit.Pixel);
            }
            buttons.Clear();
            AddBtn("done", "Done", true); AddBtn("keep", "Keep control", false); AddBtn("stop", "Stop", false);
            hover = null; pressed = null;
            Relayout();
            Wanted = true;
            ShowNotice();
            Invalidate();
        }

        void AddBtn(string id, string fallback, bool primary)
        {
            Btn b = new Btn();
            b.Id = id; b.Primary = primary;
            string l;
            b.Label = labels.TryGetValue(id, out l) && !string.IsNullOrEmpty(l) ? l : fallback;
            buttons.Add(b);
        }

        int TextW(string text, Font f)
        {
            if (string.IsNullOrEmpty(text)) return 0;
            using (Graphics g = CreateGraphics())
                return TextRenderer.MeasureText(g, text, f, Size.Empty, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width;
        }
        // Korean breaks lines between words (at spaces), but GDI breaks it inside a word as it would Chinese: Korean text
        // gets its line breaks here, and GDI keeps them.
        string KeepWords(string text, Font f, int width)
        {
            if (string.IsNullOrEmpty(text)) return text;
            bool hangul = false;
            foreach (char ch in text) if (ch >= '가' && ch <= '힣') { hangul = true; break; }
            if (!hangul) return text;
            StringBuilder sb = new StringBuilder();
            using (Graphics g = CreateGraphics())
            {
                string[] paras = text.Split('\n');
                for (int p = 0; p < paras.Length; p++)
                {
                    if (p > 0) sb.Append('\n');
                    string line = "";
                    foreach (string w in paras[p].Split(' '))
                    {
                        string next = line.Length == 0 ? w : line + " " + w;
                        if (line.Length > 0 && TextRenderer.MeasureText(g, next, f, Size.Empty, TextFormatFlags.NoPadding | TextFormatFlags.SingleLine).Width > width)
                        { sb.Append(line).Append('\n'); line = w; }
                        else line = next;
                    }
                    sb.Append(line);
                }
            }
            return sb.ToString();
        }

        // The height of text wrapped to a width, measured the way it is drawn.
        int TextH(string text, Font f, int width)
        {
            if (string.IsNullOrEmpty(text)) return 0;
            using (Graphics g = CreateGraphics())
                return TextRenderer.MeasureText(g, text, f, new Size(Math.Max(1, width), int.MaxValue), Wrap).Height;
        }

        // Whole screen pixels, every block centred on the card's middle line.
        void Relayout()
        {
            int pad = P(28), gap = P(8), btnH = P(34), btnPad = P(18);
            int rowW = 0;
            foreach (Btn b in buttons)
            {
                b.R = new Rectangle(0, 0, Math.Max(P(96), TextW(b.Label, btnFont) + btnPad * 2), btnH);
                rowW += b.R.Width;
            }
            rowW += gap * Math.Max(0, buttons.Count - 1);
            int maxW = Math.Max(P(320), work.Width - P(48));
            int width = Math.Min(Math.Max(P(500), rowW + pad * 2), maxW);
            if ((width & 1) == 1) width--; // an even width: the middle line falls between two pixels for every block
            int cw = width - pad * 2;
            int causePadX = P(16), causePadY = P(11);
            title = KeepWords(title, titleFont, cw);
            cause = KeepWords(cause, causeFont, cw - causePadX * 2);
            body = KeepWords(body, bodyFont, cw);
            action = KeepWords(action, causeFont, cw);
            int titleH = TextH(title, titleFont, cw);
            int causeH = TextH(cause, causeFont, cw - causePadX * 2);
            int bodyH = TextH(body, bodyFont, cw);
            int actionH = TextH(action, causeFont, cw);
            if (((width - rowW) & 1) == 1 && rowW < cw && buttons.Count > 0) { buttons[buttons.Count / 2].R.Width++; rowW++; } // the row exactly in the middle

            int y = P(28);
            int icon = P(52); if ((icon & 1) == 1) icon++;
            iconR = new Rectangle((width - icon) / 2, y, icon, icon);
            y += icon + P(16);
            titleR = new Rectangle(pad, y, cw, titleH);
            y += titleH + P(14);
            if (causeH > 0)
            {
                causeBox = new Rectangle(pad, y, cw, causeH + causePadY * 2);
                causeR = new Rectangle(pad + causePadX, y + causePadY, cw - causePadX * 2, causeH);
                y += causeBox.Height + P(14);
            }
            else { causeBox = Rectangle.Empty; causeR = Rectangle.Empty; }
            bodyR = new Rectangle(pad, y, cw, bodyH);
            y += bodyH;
            if (actionH > 0)
            {
                y += bodyH > 0 ? P(10) : 0;
                actionR = new Rectangle(pad, y, cw, actionH);
                y += actionH;
            }
            else actionR = Rectangle.Empty;
            y += P(22);
            if (rowW <= cw)
            {
                int bx = (width - rowW) / 2;
                foreach (Btn b in buttons) { b.R.X = bx; b.R.Y = y; bx += b.R.Width + gap; }
                y += btnH;
            }
            else // too narrow for a row (a very long translation on a small screen): one under the other
            {
                foreach (Btn b in buttons) { b.R.X = pad; b.R.Y = y; b.R.Width = cw; y += btnH + gap; }
                y -= gap;
            }
            y += P(26);
            Size = new Size(width, y);
            Location = new Point(work.X + (work.Width - width) / 2, work.Y + Math.Max(P(24), (work.Height - y) / 2));
        }

        public void ShowNotice()
        {
            if (!Visible) Show();
            Overlay.KeepOnTop(Handle);
        }
        public void HideNotice() { Wanted = false; Hide(); }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.Clear(Overlay.Bg);
            using (Pen border = new Pen(Overlay.Line, 1f)) g.DrawRectangle(border, 0, 0, Width - 1, Height - 1);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            // a pause sign in a soft pink-red circle
            using (SolidBrush halo = new SolidBrush(Color.FromArgb(48, Overlay.Accent))) g.FillEllipse(halo, iconR);
            int barW = P(6), barH = P(20), barGap = P(6);
            barGap += (iconR.Width - (barW * 2 + barGap)) & 1; // so the sign sits exactly in the middle
            int lx = iconR.X + (iconR.Width - (barW * 2 + barGap)) / 2, ty = iconR.Y + (iconR.Height - barH) / 2;
            using (SolidBrush b = new SolidBrush(Overlay.Accent))
            {
                using (GraphicsPath p1 = BarForm.Rounded(new Rectangle(lx, ty, barW, barH), Math.Max(1, P(2)))) g.FillPath(b, p1);
                using (GraphicsPath p2 = BarForm.Rounded(new Rectangle(lx + barW + barGap, ty, barW, barH), Math.Max(1, P(2)))) g.FillPath(b, p2);
            }
            // what paused it, in a pink-red box: the part to remember
            if (!causeBox.IsEmpty)
                using (GraphicsPath p = BarForm.Rounded(causeBox, P(8)))
                {
                    using (SolidBrush b = new SolidBrush(Color.FromArgb(30, Overlay.Accent))) g.FillPath(b, p);
                    using (Pen pen = new Pen(Color.FromArgb(130, Overlay.Accent), 1f)) g.DrawPath(pen, p);
                }
            g.SmoothingMode = SmoothingMode.None;
            TextRenderer.DrawText(g, title, titleFont, titleR, Overlay.Text, Wrap | TextFormatFlags.HorizontalCenter);
            if (!causeR.IsEmpty) TextRenderer.DrawText(g, cause, causeFont, causeR, Overlay.Text, Wrap | TextFormatFlags.HorizontalCenter);
            if (!string.IsNullOrEmpty(body)) TextRenderer.DrawText(g, body, bodyFont, bodyR, Overlay.Muted, Wrap | TextFormatFlags.HorizontalCenter);
            if (!actionR.IsEmpty) TextRenderer.DrawText(g, action, causeFont, actionR, Overlay.Text, Wrap | TextFormatFlags.HorizontalCenter);
            foreach (Btn b in buttons) DrawButton(g, b);
        }

        void DrawButton(Graphics g, Btn b)
        {
            bool hot = hover == b, down = pressed == b;
            Color fill = b.Primary ? (hot ? Overlay.AccentHover : Overlay.Accent) : (hot ? Overlay.BtnHover : Overlay.BtnBg);
            if (down) fill = b.Primary ? Overlay.Accent : Overlay.Line;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using (GraphicsPath path = BarForm.Rounded(b.R, P(7)))
            {
                using (SolidBrush br = new SolidBrush(fill)) g.FillPath(br, path);
                if (!b.Primary) using (Pen p = new Pen(Overlay.Line, 1f)) g.DrawPath(p, path);
            }
            g.SmoothingMode = SmoothingMode.None;
            BarForm.DrawCapsCentered(g, b.Label, btnFont, b.Primary ? Color.White : Overlay.Text, b.R.X + P(4), b.R.Right - P(4), b.R.Y + b.R.Height / 2, true);
        }

        // Where everything is, for checks (overlay_snapshot what: "notice").
        public Dictionary<string, object> Layout()
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["width"] = Width; d["height"] = Height; d["x"] = Left; d["y"] = Top;
            d["icon"] = Box(iconR); d["title"] = Box(titleR); d["cause"] = Box(causeBox); d["body"] = Box(bodyR); d["action"] = Box(actionR);
            List<object> bl = new List<object>();
            foreach (Btn b in buttons) { Dictionary<string, object> x = Box(b.R); x["id"] = b.Id; x["label"] = b.Label; bl.Add(x); }
            d["buttons"] = bl;
            return d;
        }
        static Dictionary<string, object> Box(Rectangle r)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["x"] = r.X; d["y"] = r.Y; d["width"] = r.Width; d["height"] = r.Height;
            return d;
        }

        Btn At(Point p) { foreach (Btn b in buttons) if (b.R.Contains(p)) return b; return null; }
        protected override void OnMouseMove(MouseEventArgs e)
        {
            Btn h = At(e.Location);
            if (h != hover) { hover = h; Cursor = h != null ? Cursors.Hand : Cursors.Default; Invalidate(); }
        }
        protected override void OnMouseLeave(EventArgs e) { hover = null; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseDown(MouseEventArgs e)
        {
            if (e.Button != MouseButtons.Left) return;
            pressed = At(e.Location);
            Invalidate();
        }
        protected override void OnMouseUp(MouseEventArgs e)
        {
            Btn was = pressed; pressed = null; Invalidate();
            if (was == null || was != At(e.Location)) return;
            if (was.Id == "keep") HideNotice(); // at once; the controller hears it too
            Dictionary<string, object> evt = new Dictionary<string, object>();
            evt["event"] = "bar";
            evt["action"] = was.Id;
            Overlay.Send(evt);
        }
    }

    // ---------------------------------------------------------------------- per-pixel alpha windows
    static class Layered
    {
        public static void Apply(IntPtr hwnd, Bitmap bmp, Point at)
        {
            IntPtr screenDc = Native.GetDC(IntPtr.Zero);
            IntPtr memDc = Native.CreateCompatibleDC(screenDc);
            IntPtr hBitmap = IntPtr.Zero, old = IntPtr.Zero;
            try
            {
                hBitmap = bmp.GetHbitmap(Color.FromArgb(0)); // keeps the alpha channel (premultiplied)
                old = Native.SelectObject(memDc, hBitmap);
                Native.SIZE size; size.cx = bmp.Width; size.cy = bmp.Height;
                Native.POINT src; src.X = 0; src.Y = 0;
                Native.POINT dst; dst.X = at.X; dst.Y = at.Y;
                Native.BLENDFUNCTION blend;
                blend.BlendOp = 0; blend.BlendFlags = 0; blend.SourceConstantAlpha = 255; blend.AlphaFormat = 1;
                Native.UpdateLayeredWindow(hwnd, screenDc, ref dst, ref size, memDc, ref src, 0, ref blend, 2 /* ULW_ALPHA */);
            }
            finally
            {
                Native.ReleaseDC(IntPtr.Zero, screenDc);
                if (hBitmap != IntPtr.Zero) { Native.SelectObject(memDc, old); Native.DeleteObject(hBitmap); }
                Native.DeleteDC(memDc);
            }
        }
    }

    static class Native
    {
        public const int WS_EX_LAYERED = 0x00080000, WS_EX_TRANSPARENT = 0x00000020, WS_EX_TOOLWINDOW = 0x00000080, WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOPMOST = 0x00000008;

        [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
        [StructLayout(LayoutKind.Sequential)] public struct SIZE { public int cx; public int cy; }
        [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public int dwFlags; }
        [StructLayout(LayoutKind.Sequential, Pack = 1)] public struct BLENDFUNCTION { public byte BlendOp, BlendFlags, SourceConstantAlpha, AlphaFormat; }

        [DllImport("user32.dll")] public static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr hdcDst, ref POINT pptDst, ref SIZE psize, IntPtr hdcSrc, ref POINT pptSrc, int crKey, ref BLENDFUNCTION pblend, int dwFlags);
        [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr hwnd, uint crKey, byte bAlpha, uint dwFlags);
        [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
        [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr hDC);
        [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr hdc);
        [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr hDC, IntPtr hObject);
        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr hObject);
        [DllImport("user32.dll")] public static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint dwAffinity);
        [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
        [DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);
        [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
        [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);
        [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);
    }
}
