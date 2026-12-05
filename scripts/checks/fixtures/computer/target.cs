// Tiny WinForms test target for COMEDY_COMPUTER_LIVE=1 integration tests.
// Prints newline-delimited JSON events to stdout as controls are interacted with.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace ComputerTestTarget
{
    public static class Program
    {
        private static readonly object WriteLock = new object();
        private static StreamWriter _stdout;
        private static JavaScriptSerializer _json;

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetProcessDPIAware();

        private static void Emit(Dictionary<string, object> evt)
        {
            lock (WriteLock)
            {
                if (_stdout == null) return;
                try
                {
                    _stdout.WriteLine(_json.Serialize(evt));
                    _stdout.Flush();
                }
                catch { }
            }
        }

        private static Dictionary<string, object> Pt(Point p)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["x"] = p.X;
            d["y"] = p.Y;
            return d;
        }

        [STAThread]
        public static void Main()
        {
            try { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
            catch
            {
                try { SetProcessDPIAware(); } catch { }
            }

            UTF8Encoding utf8 = new UTF8Encoding(false);
            _stdout = new StreamWriter(Console.OpenStandardOutput(), utf8);
            _stdout.AutoFlush = true;
            _json = new JavaScriptSerializer();

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            Form form = new Form();
            form.Text = "Comedy Computer Test Target";
            form.FormBorderStyle = FormBorderStyle.FixedSingle;
            form.MaximizeBox = false;
            form.MinimizeBox = false;
            form.StartPosition = FormStartPosition.Manual;
            Rectangle work = Screen.PrimaryScreen.WorkingArea;
            form.Location = new Point(work.Left + 120, work.Top + 120);
            form.ClientSize = new Size(420, 320);

            TextBox textBox = new TextBox();
            textBox.Name = "TestInput";
            textBox.AccessibleName = "Test Input";
            textBox.Multiline = true;
            textBox.AcceptsReturn = true;
            textBox.ScrollBars = ScrollBars.Vertical;
            textBox.Font = new Font("Segoe UI", 10f);
            textBox.Bounds = new Rectangle(16, 16, 388, 86);

            Button button = new Button();
            button.Name = "TestButton";
            button.Text = "Click Me";
            button.Bounds = new Rectangle(16, 114, 130, 36);

            CheckBox checkBox = new CheckBox();
            checkBox.Name = "TestCheck";
            checkBox.Text = "Enable Feature";
            checkBox.AutoSize = false;
            checkBox.Bounds = new Rectangle(164, 120, 180, 26);

            Panel dragArea = new Panel();
            dragArea.Name = "DragArea";
            dragArea.BorderStyle = BorderStyle.FixedSingle;
            dragArea.BackColor = Color.FromArgb(245, 245, 248);
            dragArea.Bounds = new Rectangle(16, 164, 388, 140);

            int clicks = 0;
            bool dragging = false;
            Point dragStart = Point.Empty;
            int dragMoves = 0;

            button.Click += delegate(object s, EventArgs e)
            {
                clicks++;
                Dictionary<string, object> ev = new Dictionary<string, object>();
                ev["event"] = "click";
                ev["count"] = clicks;
                Emit(ev);
            };

            textBox.KeyDown += delegate(object s, KeyEventArgs e)
            {
                // Classic Win32 multiline EDIT controls do not handle Ctrl+A natively.
                if (e.Control && e.KeyCode == Keys.A)
                {
                    textBox.SelectAll();
                    e.SuppressKeyPress = true;
                }
            };

            textBox.TextChanged += delegate(object s, EventArgs e)
            {
                Dictionary<string, object> ev = new Dictionary<string, object>();
                ev["event"] = "text";
                ev["value"] = textBox.Text;
                Emit(ev);
            };

            checkBox.CheckedChanged += delegate(object s, EventArgs e)
            {
                Dictionary<string, object> ev = new Dictionary<string, object>();
                ev["event"] = "checked";
                ev["value"] = checkBox.Checked;
                Emit(ev);
            };

            dragArea.MouseDown += delegate(object s, MouseEventArgs e)
            {
                if (e.Button == MouseButtons.Left)
                {
                    dragging = true;
                    dragStart = dragArea.PointToScreen(e.Location);
                    dragMoves = 0;
                }
            };

            dragArea.MouseMove += delegate(object s, MouseEventArgs e)
            {
                if (dragging) dragMoves++;
            };

            dragArea.MouseUp += delegate(object s, MouseEventArgs e)
            {
                if (dragging && e.Button == MouseButtons.Left)
                {
                    dragging = false;
                    Point dragEnd = dragArea.PointToScreen(e.Location);
                    Dictionary<string, object> ev = new Dictionary<string, object>();
                    ev["event"] = "drag";
                    ev["from"] = Pt(dragStart);
                    ev["to"] = Pt(dragEnd);
                    ev["moves"] = dragMoves;
                    Emit(ev);
                }
            };

            MouseEventHandler onWheel = delegate(object s, MouseEventArgs e)
            {
                Dictionary<string, object> ev = new Dictionary<string, object>();
                ev["event"] = "wheel";
                ev["delta"] = e.Delta;
                Emit(ev);
            };
            form.MouseWheel += onWheel;
            dragArea.MouseWheel += onWheel;
            textBox.MouseWheel += onWheel;
            button.MouseWheel += onWheel;
            checkBox.MouseWheel += onWheel;

            form.Controls.Add(textBox);
            form.Controls.Add(button);
            form.Controls.Add(checkBox);
            form.Controls.Add(dragArea);

            form.Shown += delegate(object s, EventArgs e)
            {
                Dictionary<string, object> ev = new Dictionary<string, object>();
                ev["event"] = "ready";
                ev["hwnd"] = form.Handle.ToInt64();
                ev["button"] = Pt(button.PointToScreen(new Point(button.Width / 2, button.Height / 2)));
                ev["textbox"] = Pt(textBox.PointToScreen(new Point(textBox.Width / 2, textBox.Height / 2)));
                ev["checkbox"] = Pt(checkBox.PointToScreen(new Point(12, checkBox.Height / 2)));
                ev["dragFrom"] = Pt(dragArea.PointToScreen(new Point(40, 70)));
                ev["dragTo"] = Pt(dragArea.PointToScreen(new Point(340, 90)));
                ev["scrollPoint"] = Pt(dragArea.PointToScreen(new Point(dragArea.Width / 2, dragArea.Height / 2)));
                Emit(ev);
            };

            // Exit cleanly if parent closes stdin so the fixture never leaves an orphan window.
            Thread stdinWatch = new Thread(delegate()
            {
                try
                {
                    Stream stdin = Console.OpenStandardInput();
                    byte[] buf = new byte[64];
                    while (stdin.Read(buf, 0, buf.Length) > 0) { }
                }
                catch { }
                try
                {
                    if (!form.IsDisposed && form.IsHandleCreated)
                    {
                        form.BeginInvoke((MethodInvoker)delegate() { form.Close(); });
                    }
                }
                catch { }
            });
            stdinWatch.IsBackground = true;
            stdinWatch.Start();

            Application.Run(form);
        }
    }
}
