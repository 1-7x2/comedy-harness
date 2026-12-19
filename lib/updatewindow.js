// The window that shows while Comedy Harness updates itself, from the moment it closes until it is open again.
// The work is done by a script without a window (lib/reopen.js, update.bat). It writes the name of each step it starts as
// a line into a status file; this window reads that file, so a window that can't open never stops an update.
//   Windows        a small window of its own (lib/smallwindow.js), which the PowerShell that comes with Windows compiles:
//                  the app can't show it, because its files are replaced and Windows doesn't replace a running program
//   macOS, Linux   the same window drawn by the app itself (electron/updatewindow.js): there a running program can be replaced
// The app deletes the status file as soon as its own window is on screen (updateIsOver), and the small one closes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { WINDOW_CS, WINDOW_USINGS } from './smallwindow.js';
import { psSingle as ps } from './reopen.js';

// Each step: what it says, where the bar is when it starts and ends (of 1000), and how many seconds it usually takes. The
// bar keeps moving towards the step's end and never gets there by itself.
export const UPDATE_STEPS = {
  close: ['Closing Comedy Harness…', 0, 80, 3],
  get: ['Getting the new version…', 80, 150, 6],
  packages: ['Installing its packages…', 150, 480, 45],
  unpack: ['Unpacking the new version…', 80, 760, 12],
  build: ['Building the app…', 480, 900, 60],
  place: ['Putting it in place…', 760, 900, 4],
  open: ['Opening Comedy Harness…', 900, 1000, 5],
};
export const UPDATE_TEXTS = { title: 'Comedy Harness Update', head: 'Installing version {0}…', headPlain: 'Installing the update…', failed: 'The update didn’t finish', failedWhy: 'The version you had opens again.', log: 'View Log', close: 'Close' };

const KEEP_MS = 7 * 86400000; // status files and logs of earlier updates
export const updateWindowDir = (dataDir) => path.join(dataDir, 'updates', 'window');

// What the window says, in the app's language. t: the app's translation (server.js serverT).
export function updateWindowInfo({ t = (s) => s, version = '', logFile = '' } = {}) {
  const say = (s, ...a) => String(t(s, ...a)).replace(/\{0\}/g, String(a[0] ?? ''));
  return {
    title: say(UPDATE_TEXTS.title),
    head: version ? say(UPDATE_TEXTS.head, version) : say(UPDATE_TEXTS.headPlain),
    steps: Object.fromEntries(Object.entries(UPDATE_STEPS).map(([id, [text, from, to, secs]]) => [id, [say(text), from, to, secs]])),
    failed: say(UPDATE_TEXTS.failed), failedWhy: say(UPDATE_TEXTS.failedWhy), log: say(UPDATE_TEXTS.log), close: say(UPDATE_TEXTS.close),
    logFile,
  };
}


// Windows: the class of the small window, with what an update adds: the steps, and what to do when it failed.
export function renderUpdateWindowPs1({ info, statusFile, iconDir, appName = 'Comedy Harness' }) {
  const steps = Object.entries(info.steps);
  const list = (pick) => `@(${steps.map(([id, s]) => pick(id, s)).join(', ')})`;
  return `# The window of a Comedy Harness update (lib/updatewindow.js). It only shows what the status file says.
$ErrorActionPreference = "Stop"
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
${WINDOW_USINGS.map((u) => `using ${u};`).join('\n')}

${WINDOW_CS}
public static class Update {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  public static void Show(string icons, string title, string head, string status, string app, string[] ids, string[] texts, int[] from, int[] to, int[] secs, string failed, string why, string log, string logText, string closeText) {
    SetProcessDPIAware();
    Application.EnableVisualStyles();
    Application.SetCompatibleTextRenderingDefault(false);
    Splash.Pictures = icons;
    Application.Run(new UpdateWindow(title, head, status, app, ids, texts, from, to, secs, failed, why, log, logText, closeText));
  }
}

sealed class UpdateWindow : Splash {
  readonly string status, app, failed, why, log, logText, closeText;
  readonly string[] ids, texts; readonly int[] from, to, secs;
  readonly DateTime begun = DateTime.Now;
  DateTime since = DateTime.Now;
  int step = 0, ticks = 0;
  bool bad;

  public UpdateWindow(string title, string head, string status, string app, string[] ids, string[] texts, int[] from, int[] to, int[] secs, string failed, string why, string log, string logText, string closeText) : base(title, texts[0]) {
    this.head = head; this.status = status; this.app = app; this.ids = ids; this.texts = texts; this.from = from; this.to = to; this.secs = secs;
    this.failed = failed; this.why = why; this.log = log; this.logText = logText; this.closeText = closeText;
  }

  // 25 times a second; the file is read every fifth time.
  protected override void Step() {
    if (bad) return;
    if (ticks++ % 5 == 0) {
      string now = Read();
      if (now == null || (DateTime.Now - begun).TotalMinutes > 60) { Finished = true; return; } // the app is open and took the file away, or nobody writes any more
      if (now == "fail") { Failed(); return; }
      int i = Array.IndexOf(ids, now);
      if (i >= 0 && i != step) { step = i; since = DateTime.Now; line = texts[i]; }
      if (ids[step] == "open" && ((DateTime.Now - since).TotalSeconds > 40 || AppIsOpen())) { Progress = 1000; Finished = true; return; }
    }
    double t = (DateTime.Now - since).TotalSeconds;
    Progress = from[step] + (int)((to[step] - from[step]) * (1 - Math.Exp(-t / secs[step])));
  }

  // The last step in the file; "" before the first one, null when the file is gone.
  string Read() {
    try {
      using (StreamReader r = new StreamReader(new FileStream(status, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))) {
        string last = "", l;
        while ((l = r.ReadLine()) != null) if (l.Trim() != "") last = l.Trim();
        return last;
      }
    } catch (FileNotFoundException) { return null; } catch (DirectoryNotFoundException) { return null; } catch (Exception) { return ""; }
  }

  bool AppIsOpen() {
    foreach (Process p in Process.GetProcessesByName(app)) {
      try { if (p.StartTime > since.AddSeconds(-2) && p.MainWindowHandle != IntPtr.Zero) return true; } catch { /* it has ended, or is not ours to ask */ } finally { p.Dispose(); }
    }
    return false;
  }

  // It says so and stays until it is closed. The log says why.
  void Failed() {
    bad = true; head = failed; line = why; Cursor = Cursors.Default;
    AllowClose();
    Button ok = Add(closeText, 398, true); ok.Click += (o, e) => Close();
    Button show = Add(logText, 398 - (int)(ok.Width / k) - 8, false);
    show.Click += (o, e) => { try { Process.Start("explorer.exe", File.Exists(log) ? "/select,\\"" + log + "\\"" : "\\"" + Path.GetDirectoryName(log) + "\\""); } catch (Exception ex) { Debug.WriteLine(ex.Message); } };
    AcceptButton = ok; CancelButton = ok;
    Activate();
  }
  Button Add(string text, int right, bool main) {
    Button b = new RoundButton(main, 8f * k);
    b.Text = text;
    b.Font = new Font("Segoe UI Semibold", 12.5f * k, FontStyle.Regular, GraphicsUnit.Pixel);
    b.Size = Splash.Even(text, b.Font, new Size(TextRenderer.MeasureText(text, b.Font).Width + S(20), S(28)), RoundButton.How);
    b.Location = new Point(S(right) - b.Width, S(72));
    Controls.Add(b);
    return b;
  }
}

// A button as the app draws them: round corners, gray or pink-red, a ring around it when the keyboard is on it.
sealed class RoundButton : Button {
  internal const TextFormatFlags How = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding;
  readonly bool main; readonly float round; bool over, down;
  public RoundButton(bool main, float round) { this.main = main; this.round = round; SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true); Cursor = Cursors.Hand; }
  protected override void OnMouseEnter(EventArgs e) { over = true; base.OnMouseEnter(e); }
  protected override void OnMouseLeave(EventArgs e) { over = false; down = false; base.OnMouseLeave(e); }
  protected override void OnMouseDown(MouseEventArgs e) { down = true; base.OnMouseDown(e); }
  protected override void OnMouseUp(MouseEventArgs e) { down = false; base.OnMouseUp(e); }
  protected override void OnPaint(PaintEventArgs e) {
    Graphics g = e.Graphics;
    g.Clear(Parent.BackColor);
    g.SmoothingMode = SmoothingMode.AntiAlias;
    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
    g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
    Color c = main ? (down ? Color.FromArgb(192, 29, 67) : over ? Color.FromArgb(216, 31, 74) : Color.FromArgb(237, 37, 83)) : (down ? Color.FromArgb(64, 64, 64) : over ? Color.FromArgb(92, 92, 92) : Color.FromArgb(77, 77, 77));
    float d = round * 2, w = Width, h = Height;
    using (GraphicsPath p = new GraphicsPath()) using (Brush b = new SolidBrush(c)) {
      p.AddArc(0, 0, d, d, 180, 90); p.AddArc(w - d, 0, d, d, 270, 90); p.AddArc(w - d, h - d, d, d, 0, 90); p.AddArc(0, h - d, d, d, 90, 90); p.CloseFigure();
      g.FillPath(b, p);
      if (Focused && ShowFocusCues) using (Pen ring = new Pen(Color.FromArgb(244, 103, 138), 2f)) g.DrawPath(ring, p);
    }
    TextRenderer.DrawText(g, Text, Font, Splash.Middle(Text, Font, ClientRectangle, How), main ? Color.White : Color.FromArgb(226, 226, 226), How);
  }
}
'@
[Update]::Show(${ps(iconDir)}, ${ps(info.title)}, ${ps(info.head)}, ${ps(statusFile)}, ${ps(appName)}, ${list((id) => ps(id))}, ${list((_, s) => ps(s[0]))}, ${list((_, s) => s[1])}, ${list((_, s) => s[2])}, ${list((_, s) => s[3])}, ${ps(info.failed)}, ${ps(info.failedWhy)}, ${ps(info.logFile)}, ${ps(info.log)}, ${ps(info.close)})
`;
}

// Opens the window. -> { statusFile, logFile } for the script that does the work, or null: no window at all (the checks set
// COMEDY_UPDATE_WINDOW=hidden, and the browser version on macOS and Linux has no app to draw one).
// iconDir: the folder of icon.ico and icon.png (inside the app's archive, so they are copied out first). app: how the app's
// own program is started, { exe, args } (macOS, Linux).
export function openUpdateWindow({ dataDir, version = '', t, iconDir, app = null, platform = process.platform, hidden = process.env.COMEDY_UPDATE_WINDOW === 'hidden', spawnImpl = spawn } = {}) {
  if (hidden || !dataDir || (platform !== 'win32' && !app?.exe)) return null;
  const dir = updateWindowDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); try { if (/^update-/.test(f) && Date.now() - fs.statSync(p).mtimeMs > KEEP_MS) fs.rmSync(p, { force: true }); } catch { /* in use */ } }
  const stamp = `update-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  const statusFile = path.join(dir, `${stamp}.status`);
  const logFile = path.join(dir, `${stamp}.log`);
  const info = updateWindowInfo({ t, version, logFile });
  fs.writeFileSync(statusFile, 'close\n', 'utf8');
  for (const [from, to] of [['icon.ico', 'app.ico'], ['icon.png', 'app.png']]) fs.writeFileSync(path.join(dir, to), fs.readFileSync(path.join(iconDir, from)));
  let child;
  if (platform === 'win32') {
    const script = path.join(dir, `${stamp}.ps1`);
    fs.writeFileSync(script, `\uFEFF${renderUpdateWindowPs1({ info, statusFile, iconDir: dir }).replace(/\r?\n/g, '\r\n')}`, 'utf8'); // (the mark lets Windows PowerShell 5.1 read it as UTF-8)
    // Through cmd's start /b: PowerShell is then a grandchild, which outlives the app, in a console nobody sees.
    child = spawnImpl('cmd.exe', ['/d', '/c', `start "" /b powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File .\\${stamp}.ps1`], { cwd: dir, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
  } else {
    fs.writeFileSync(path.join(dir, `${stamp}.json`), JSON.stringify(info), 'utf8');
    child = spawnImpl(app.exe, [...(app.args || []), `--update-window=${statusFile}`], { cwd: dir, detached: true, stdio: 'ignore' });
  }
  child?.on?.('error', () => {}); // no window then; the update goes on without it
  child?.unref?.();
  return { statusFile, logFile };
}

// The app's own window is on screen: an update window that is still open closes.
export function updateIsOver(dataDir) {
  const dir = updateWindowDir(dataDir);
  let files = []; try { files = fs.readdirSync(dir); } catch { return; }
  for (const f of files) if (/^update-.*\.status$/.test(f)) { try { fs.rmSync(path.join(dir, f), { force: true }); } catch { /* read this moment: it goes by itself after a while */ } }
}
