// The small window Comedy Harness shows on Windows while it can't show its own: the setup while it unpacks
// (scripts/installer/windows.mjs compiles it into the setup program) and an update while the app's files are replaced
// (lib/updatewindow.js has the PowerShell that comes with Windows compile it). One class, so both look the same: a dark
// title bar, the app's icon, what is going on, and a bar in the app's pink-red. electron/update.html is its twin for
// macOS and Linux: keep the sizes here and there the same.
// C# 5, the newest the compiler in Windows knows: no $"…{x}", no ?. and no expression bodies.

// What both programs need at their top.
export const WINDOW_USINGS = ['System', 'System.Collections.Generic', 'System.Diagnostics', 'System.Drawing', 'System.Drawing.Drawing2D', 'System.IO', 'System.Reflection', 'System.Runtime.InteropServices', 'System.Threading', 'System.Windows.Forms'];

export const WINDOW_CS = `// The small window (lib/smallwindow.js): its title bar, the app's icon, one line or two, and a bar.
class Splash : Form {
  public static volatile int Progress; // 0 to 1000
  public static volatile bool Finished;
  public static string Pictures = ""; // the folder of app.ico and app.png; empty: they are inside this program
  readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
  protected string head = "";
  protected string line;
  protected readonly float k;
  protected bool canClose;
  readonly Image picture;
  float shown;
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

  public Splash(string title, string line) {
    this.line = line;
    Text = title;
    FormBorderStyle = FormBorderStyle.FixedSingle;
    MaximizeBox = false;
    StartPosition = FormStartPosition.Manual; // placed in OnLoad, once its size is known
    ShowInTaskbar = true;
    BackColor = Color.FromArgb(31, 31, 31);
    ForeColor = Color.FromArgb(226, 226, 226);
    DoubleBuffered = true;
    Cursor = Cursors.AppStarting;
    // The screen's scale, read without making the window yet: made this early, Windows centred it at its first size
    // (300 by 300), and it then grew to the right and up from there.
    using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) k = g.DpiX / 96f;
    ClientSize = new Size(S(420), S(112));
    try { using (Stream s = Open("app.ico")) Icon = new Icon(s); } catch (Exception ex) { Debug.WriteLine("No window icon for the splash: " + ex.Message); } // (the picture in it still shows)
    using (Stream s = Open("app.png")) picture = new Bitmap(s);
    timer.Interval = 40;
    timer.Tick += (o, e) => { if (Finished) { timer.Stop(); canClose = true; Close(); } else { Step(); shown += (Math.Min(1000, Progress) - shown) * 0.18f; Invalidate(); } };
    timer.Start();
  }

  static Stream Open(string name) {
    if (Pictures != "") return new FileStream(Path.Combine(Pictures, name), FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
    return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
  }

  protected int S(float v) { return (int)Math.Round(v * k); }
  protected virtual void Step() { }

  // In the middle of the screen the pointer is on (where the setup was opened).
  protected override void OnLoad(EventArgs e) {
    base.OnLoad(e);
    Rectangle a = Screen.FromPoint(Cursor.Position).WorkingArea;
    Location = new Point(a.Left + (a.Width - Width) / 2, a.Top + (a.Height - Height) / 2);
  }

  // A dark title bar (20), on Windows 11 in the window's own color (35 the bar, 36 its text, 34 the edge).
  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    int on = 1, bar = 0x1f1f1f, text = 0xe2e2e2, edge = 0x3a3a3a;
    try { DwmSetWindowAttribute(Handle, 20, ref on, 4); DwmSetWindowAttribute(Handle, 35, ref bar, 4); DwmSetWindowAttribute(Handle, 36, ref text, 4); DwmSetWindowAttribute(Handle, 34, ref edge, 4); } catch { /* an older Windows keeps its own title bar */ }
  }

  // Its close button is gray while it works (CS_NOCLOSE): closing the window would not stop the work, only hide it.
  protected override CreateParams CreateParams {
    get { CreateParams p = base.CreateParams; if (!canClose) p.ClassStyle |= 0x200; return p; }
  }
  protected void AllowClose() { canClose = true; RecreateHandle(); }
  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (!canClose && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
    base.OnFormClosing(e);
  }

  // Text in the exact middle of its box, to the pixel. Windows centers the line of text, and the letters sit a little low in
  // it and a little to the left. So the text is drawn once on a picture of its own and looked at: how many pixels are free
  // left and right of it, and above and below a capital letter. Right at every scale and with any font.
  static readonly Dictionary<string, int[]> seen = new Dictionary<string, int[]>();
  static int[] Free(string text, Font f, int w, int h, TextFormatFlags how) {
    string key = text + "|" + f.Name + f.Size + "|" + w + "x" + h + how; int[] r;
    if (seen.TryGetValue(key, out r)) return r;
    int[] across = Edges(text, f, w, h, how), up = Edges("H", f, w, h, how);
    r = new int[] { across[0], across[1], up[2], up[3] };
    seen[key] = r;
    return r;
  }
  static int[] Edges(string text, Font f, int w, int h, TextFormatFlags how) {
    int x0 = w, x1 = -1, y0 = h, y1 = -1;
    using (Bitmap b = new Bitmap(w, h, System.Drawing.Imaging.PixelFormat.Format24bppRgb)) using (Graphics g = Graphics.FromImage(b)) {
      g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
      TextRenderer.DrawText(g, text, f, new Rectangle(0, 0, w, h), Color.White, Color.Black, how);
      for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) if (b.GetPixel(x, y).R > 90) { x0 = Math.Min(x0, x); x1 = Math.Max(x1, x); y0 = Math.Min(y0, y); y1 = Math.Max(y1, y); }
    }
    return x1 < 0 ? new int[4] : new int[] { x0, w - 1 - x1, y0, h - 1 - y1 };
  }
  static int Half(int a, int b) { return (int)Math.Round((a - b) / 2.0, MidpointRounding.AwayFromZero); }
  // The box to draw a text in so that it is in the middle of r: up and down always, left and right when it is centered.
  internal static Rectangle Middle(string text, Font f, Rectangle r, TextFormatFlags how) {
    int[] free = Free(text, f, r.Width, r.Height, how);
    r.Y -= Half(free[2], free[3]);
    if ((how & TextFormatFlags.HorizontalCenter) != 0) r.X -= Half(free[0], free[1]);
    return r;
  }
  // One pixel more where the rest could not be shared out evenly.
  internal static Size Even(string text, Font f, Size s, TextFormatFlags how) {
    int[] free = Free(text, f, s.Width, s.Height, how);
    return new Size(s.Width + (free[0] + free[1]) % 2, s.Height + (free[2] + free[3]) % 2);
  }

  static void Bar(Graphics g, Color c, float x, float y, float w, float h) {
    if (w < h) return;
    using (GraphicsPath p = new GraphicsPath()) using (Brush b = new SolidBrush(c)) {
      p.AddArc(x, y, h, h, 90, 180);
      p.AddArc(x + w - h, y, h, h, 270, 180);
      p.CloseFigure();
      g.FillPath(b, p);
    }
  }

  protected override void OnPaint(PaintEventArgs e) {
    Graphics g = e.Graphics;
    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
    g.SmoothingMode = SmoothingMode.AntiAlias;
    g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit; // gray edges, like the app's own text
    g.DrawImage(picture, new Rectangle(S(22), S(18), S(46), S(46)));
    TextFormatFlags one = TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine;
    using (Font big = new Font("Segoe UI Semibold", 14.5f * k, FontStyle.Regular, GraphicsUnit.Pixel))
    using (Font small = new Font("Segoe UI", 13f * k, FontStyle.Regular, GraphicsUnit.Pixel)) {
      // Beside the hat, whose drawing is 24 to 57 in its picture: the middle of one line, or of two together, is its middle.
      if (head == "") TextRenderer.DrawText(g, line, big, Middle(line, big, new Rectangle(S(84), S(18), S(314), S(46)), one), ForeColor, one);
      else {
        TextRenderer.DrawText(g, head, big, Middle(head, big, new Rectangle(S(84), S(19), S(314), S(23)), one), ForeColor, one);
        TextRenderer.DrawText(g, line, small, Middle(line, small, new Rectangle(S(84), S(41), S(314), S(21)), one), Color.FromArgb(163, 163, 163), one);
      }
    }
    if (canClose) return;
    Bar(g, Color.FromArgb(58, 58, 58), S(22), S(84), S(376), S(6));
    Bar(g, Color.FromArgb(237, 37, 83), S(22), S(84), S(376) * Math.Max(0.016f, Math.Min(1f, shown / 1000f)), S(6));
  }
}
`;
