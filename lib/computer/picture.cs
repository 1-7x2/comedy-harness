// Pictures of the screen for the computer-use helper, made fast. After every action the helper looks at the screen
// several times to see what changed and when it stopped moving, and every one of those looks used to go through GDI+.
// The loops over the pixels are here instead: a copy of the screen (Shot), the picture for the model (Scale.Picture),
// the grey copy that changes are found in (Scale.Gray), and the waiting itself (Settle).
//
// These are C# and not Rust (rust/README.md) because the pixels are already here: Windows builds this helper on the
// user's own PC, so nothing compiled is shipped, and handing 8 MB per look to another program costs more than the loops.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace ComedyComputer
{
    // A copy of a part of the screen: 4 bytes per pixel (blue, green, red, nothing), the top row first.
    internal sealed unsafe class Shot : IDisposable
    {
        public readonly int X;
        public readonly int Y;
        public readonly int W;
        public readonly int H;
        public readonly int Stride; // bytes from one row to the next
        private IntPtr _bits;
        private IntPtr _dc;
        private IntPtr _bitmap;
        private IntPtr _before;
        private Shot _whole; // a part of another copy: that one owns the pixels

        [StructLayout(LayoutKind.Sequential)]
        private struct BitmapInfo
        {
            public int Size;
            public int Width;
            public int Height;
            public short Planes;
            public short BitCount;
            public int Compression;
            public int SizeImage;
            public int XPelsPerMeter;
            public int YPelsPerMeter;
            public int ClrUsed;
            public int ClrImportant;
        }

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateCompatibleDC(IntPtr hdc);
        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DeleteDC(IntPtr hdc);
        [DllImport("gdi32.dll")]
        private static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);
        [DllImport("gdi32.dll", SetLastError = true)]
        private static extern IntPtr CreateDIBSection(IntPtr hdc, ref BitmapInfo info, uint usage, out IntPtr bits, IntPtr section, uint offset);
        [DllImport("gdi32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GdiFlush();

        private Shot(int x, int y, int w, int h, int stride)
        {
            X = x;
            Y = y;
            W = w;
            H = h;
            Stride = stride;
        }

        public byte* Bits
        {
            get { return (byte*)_bits; }
        }

        // An empty (black) picture for this part of the desktop, filled by fill(the screen, the picture).
        private static Shot New(int x, int y, int w, int h, Action<IntPtr, IntPtr> fill)
        {
            Shot s = new Shot(x, y, w, h, w * 4);
            IntPtr screen = Win32.GetDC(IntPtr.Zero);
            if (screen == IntPtr.Zero) throw new Exception("Failed to acquire screen DC");
            try
            {
                BitmapInfo info = new BitmapInfo();
                info.Size = 40;
                info.Width = w;
                info.Height = -h; // the top row first
                info.Planes = 1;
                info.BitCount = 32;
                s._dc = CreateCompatibleDC(screen);
                s._bitmap = CreateDIBSection(screen, ref info, 0, out s._bits, IntPtr.Zero, 0);
                if (s._dc == IntPtr.Zero || s._bitmap == IntPtr.Zero) throw new Exception("No memory for a picture of " + w + "x" + h);
                s._before = SelectObject(s._dc, s._bitmap);
                fill(screen, s._dc);
                GdiFlush(); // Windows is done drawing when the pixels are read
                return s;
            }
            catch
            {
                s.Dispose();
                throw;
            }
            finally
            {
                Win32.ReleaseDC(IntPtr.Zero, screen);
            }
        }

        // A part of the screen, as it looks right now.
        public static Shot Take(int x, int y, int w, int h)
        {
            return New(x, y, w, h, delegate(IntPtr screen, IntPtr dc)
            {
                // Never with CAPTUREBLT: Windows then takes the mouse off the screen and draws everything again for each copy.
                // After an action there are up to 20 looks, so the whole screen flashed as if it were loading again. Since
                // Windows 8 see-through windows are in the copy without it, and what is left out of pictures stays out.
                if (Win32.BitBlt(dc, 0, 0, w, h, screen, x, y, Win32.SRCCOPY)) return;
                int err = Marshal.GetLastWin32Error();
                if (err == Win32.ERROR_ACCESS_DENIED)
                {
                    throw new Exception("Screen capture blocked by Windows (BitBlt error 5: desktop may be locked, UAC secure desktop active, or running in a non-interactive desktop)");
                }
                throw new Exception("Screen BitBlt failed (error " + err + ")");
            });
        }

        // A window by itself, also when others cover it. Some windows draw nothing when they are asked to: then the
        // screen where they are.
        public static Shot OfWindow(IntPtr hwnd, int x, int y, int w, int h)
        {
            bool drawn = false;
            Shot s = New(x, y, w, h, delegate(IntPtr screen, IntPtr dc)
            {
                try { drawn = Win32.PrintWindow(hwnd, dc, Win32.PW_RENDERFULLCONTENT); }
                catch { }
            });
            if (drawn && !s.IsBlack()) return s;
            s.Dispose();
            return Take(x, y, w, h);
        }

        private bool IsBlack()
        {
            for (int y = 0; y < H; y += Math.Max(1, H / 64))
            {
                for (int x = 0; x < W; x += Math.Max(1, W / 64))
                {
                    byte* p = Bits + (long)y * Stride + (long)x * 4;
                    if (p[0] != 0 || p[1] != 0 || p[2] != 0) return false;
                }
            }
            return true;
        }

        public bool Covers(int x, int y, int w, int h)
        {
            return _bits != IntPtr.Zero && w > 0 && h > 0 && x >= X && y >= Y && x + w <= X + W && y + h <= Y + H;
        }

        // A part of this copy, without copying again. The part keeps the whole and lets go of it when it is done.
        public Shot Part(int x, int y, int w, int h)
        {
            Shot p = new Shot(x, y, w, h, Stride);
            p._bits = new IntPtr(_bits.ToInt64() + (long)(y - Y) * Stride + (long)(x - X) * 4);
            p._whole = this;
            return p;
        }

        // Draws with Windows' own drawing functions into the copy: draw(where, left, top), with the desktop's (0, 0) at
        // (left, top) of what it draws on.
        public void Draw(Action<IntPtr, int, int> draw)
        {
            Shot whole = _whole ?? this;
            draw(whole._dc, -whole.X, -whole.Y);
            GdiFlush();
        }

        public void Dispose()
        {
            if (_whole != null)
            {
                _whole.Dispose();
                _whole = null;
                _bits = IntPtr.Zero;
                return;
            }
            if (_dc != IntPtr.Zero && _before != IntPtr.Zero) SelectObject(_dc, _before);
            if (_bitmap != IntPtr.Zero) Win32.DeleteObject(_bitmap);
            if (_dc != IntPtr.Zero) DeleteDC(_dc);
            _before = IntPtr.Zero;
            _bitmap = IntPtr.Zero;
            _dc = IntPtr.Zero;
            _bits = IntPtr.Zero;
        }
    }

    internal static unsafe class Scale
    {
        // Which source pixels one output pixel is made of, and how much of each (in parts of 16384).
        private sealed class Fit
        {
            public int[] From;
            public int[] Count;
            public int[] Weights;
            public int Taps;
        }

        // A cubic curve (a = -0.5) as wide as the picture shrinks, so no source pixel is left out and text stays clear.
        private static double Cubic(double x)
        {
            const double a = -0.5;
            x = Math.Abs(x);
            if (x < 1.0) return ((a + 2.0) * x - (a + 3.0)) * x * x + 1.0;
            if (x < 2.0) return (((x - 5.0) * x + 8.0) * x - 4.0) * a;
            return 0.0;
        }

        private static Fit FitOf(int src, int dst)
        {
            double ratio = (double)src / (double)dst;
            double wide = Math.Max(1.0, ratio);
            double reach = 2.0 * wide;
            Fit f = new Fit();
            f.Taps = (int)Math.Ceiling(reach) * 2 + 1;
            f.From = new int[dst];
            f.Count = new int[dst];
            f.Weights = new int[dst * f.Taps];
            double[] w = new double[f.Taps];
            for (int i = 0; i < dst; i++)
            {
                double centre = (i + 0.5) * ratio;
                int from = Math.Max(0, (int)Math.Floor(centre - reach + 0.5));
                int to = Math.Min(src, (int)Math.Floor(centre + reach + 0.5));
                int n = Math.Max(1, Math.Min(f.Taps, to - from));
                if (from + n > src) from = src - n;
                double sum = 0;
                for (int k = 0; k < n; k++)
                {
                    w[k] = Cubic((from + k + 0.5 - centre) / wide);
                    sum += w[k];
                }
                if (Math.Abs(sum) < 1e-12) { w[0] = 1.0; for (int k = 1; k < n; k++) w[k] = 0.0; sum = 1.0; }
                int left = 16384;
                int big = 0;
                for (int k = 0; k < n; k++)
                {
                    int v = (int)Math.Round(w[k] / sum * 16384.0);
                    f.Weights[i * f.Taps + k] = v;
                    left -= v;
                    if (v > f.Weights[i * f.Taps + big]) big = k;
                }
                f.Weights[i * f.Taps + big] += left; // they add up to exactly one
                f.From[i] = from;
                f.Count[i] = n;
            }
            return f;
        }

        // Runs work(from, to) over 0..n in a few parts at the same time.
        private static void InParts(int n, Action<int, int> work)
        {
            int parts = Math.Max(1, Math.Min(Math.Min(8, Environment.ProcessorCount), n / 16));
            if (parts == 1)
            {
                work(0, n);
                return;
            }
            Parallel.For(0, parts, delegate(int p)
            {
                work((int)((long)n * p / parts), (int)((long)n * (p + 1) / parts));
            });
        }

        // A picture of w x h in a new size, softly: src has `step` bytes per pixel and the first `ch` of them count (3 or
        // 1), the result has ch bytes per pixel.
        private static void Resize(byte* src, int srcStride, int step, int ch, int w, int h, byte* res, int resStride, int newW, int newH)
        {
            Fit fx = FitOf(w, newW);
            Fit fy = FitOf(h, newH);
            int row = newW * ch;
            // First every row gets its new width (values times 64, so nothing is lost to rounding)...
            short[] tmp = new short[(long)row * h];
            fixed (short* mid = tmp)
            fixed (int* wx = fx.Weights)
            fixed (int* wy = fy.Weights)
            {
                short* mid2 = mid;
                int* wx2 = wx;
                int* wy2 = wy;
                InParts(h, delegate(int a, int b)
                {
                    for (int y = a; y < b; y++)
                    {
                        byte* line = src + (long)y * srcStride;
                        short* q = mid2 + (long)y * row;
                        for (int x = 0; x < newW; x++, q += ch)
                        {
                            byte* p = line + (long)fx.From[x] * step;
                            int* k = wx2 + (long)x * fx.Taps;
                            int* end = k + fx.Count[x];
                            int c0 = 128, c1 = 128, c2 = 128;
                            if (ch == 1)
                            {
                                for (; k < end; k++, p += step) c0 += *k * p[0];
                                q[0] = (short)(c0 >> 8);
                                continue;
                            }
                            for (; k < end; k++, p += step)
                            {
                                int v = *k;
                                c0 += v * p[0];
                                c1 += v * p[1];
                                c2 += v * p[2];
                            }
                            q[0] = (short)(c0 >> 8);
                            q[1] = (short)(c1 >> 8);
                            q[2] = (short)(c2 >> 8);
                        }
                    }
                });
                // ...then the rows are put together.
                InParts(newH, delegate(int a, int b)
                {
                    int[] sums = new int[row];
                    fixed (int* sum = sums)
                    {
                        for (int y = a; y < b; y++)
                        {
                            int* k = wy2 + (long)y * fy.Taps;
                            int n = fy.Count[y];
                            for (int i = 0; i < row; i++) sum[i] = 1 << 19;
                            for (int t = 0; t < n; t++)
                            {
                                int v = k[t];
                                if (v == 0) continue;
                                short* p = mid2 + (long)(fy.From[y] + t) * row;
                                for (int i = 0; i < row; i++) sum[i] += v * p[i];
                            }
                            byte* q = res + (long)y * resStride;
                            for (int i = 0; i < row; i++)
                            {
                                int v = sum[i] >> 20;
                                q[i] = v < 0 ? (byte)0 : v > 255 ? (byte)255 : (byte)v;
                            }
                        }
                    }
                });
            }
        }

        // The picture for the model, 3 bytes per pixel (blue, green, red): as it is, smaller, or enlarged with hard
        // edges, so that every pixel of the screen stays visible.
        public static Bitmap Picture(Shot s, int w, int h)
        {
            Bitmap res = new Bitmap(w, h, PixelFormat.Format24bppRgb);
            BitmapData d = res.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
            try
            {
                byte* outBits = (byte*)d.Scan0;
                int outStride = d.Stride;
                byte* src = s.Bits;
                int srcStride = s.Stride;
                if (w < s.W || h < s.H)
                {
                    Resize(src, srcStride, 4, 3, s.W, s.H, outBits, outStride, w, h);
                    return res;
                }
                int[] from = new int[w];
                for (int x = 0; x < w; x++) from[x] = Math.Min(s.W - 1, (int)((x + 0.5) * s.W / w)) * 4;
                InParts(h, delegate(int a, int b)
                {
                    for (int y = a; y < b; y++)
                    {
                        byte* line = src + (long)Math.Min(s.H - 1, (int)((y + 0.5) * s.H / h)) * srcStride;
                        byte* q = outBits + (long)y * outStride;
                        for (int x = 0; x < w; x++, q += 3)
                        {
                            byte* p = line + from[x];
                            q[0] = p[0];
                            q[1] = p[1];
                            q[2] = p[2];
                        }
                    }
                });
                return res;
            }
            finally
            {
                res.UnlockBits(d);
            }
        }

        // The picture for text recognition: grey, w x h, 4 bytes per pixel.
        public static byte[] ForWords(Shot s, int w, int h, bool invert)
        {
            byte[] small = Gray(s, s.W, s.H);
            byte[] big = small;
            if (w != s.W || h != s.H)
            {
                big = new byte[w * h];
                fixed (byte* a = small)
                fixed (byte* b = big)
                {
                    Resize(a, s.W, 1, 1, s.W, s.H, b, w, w, h);
                }
            }
            byte[] res = new byte[w * h * 4];
            InParts(h, delegate(int a, int b)
            {
                int from = a * w;
                int at = from * 4;
                for (int i = from; i < b * w; i++, at += 4)
                {
                    byte v = invert ? (byte)(255 - big[i]) : big[i];
                    res[at] = v;
                    res[at + 1] = v;
                    res[at + 2] = v;
                    res[at + 3] = 255;
                }
            });
            return res;
        }

        // How bright a pixel is (the same numbers as in imaging.js).
        private static int GrayOf(byte* p)
        {
            return (77 * p[2] + 150 * p[1] + 29 * p[0]) >> 8;
        }

        // The picture in grey, 1 byte per pixel. At its own size every pixel stays exactly as it is (measuring needs
        // that); smaller, each is the average of the pixels it covers.
        public static byte[] Gray(Shot s, int w, int h)
        {
            byte[] res = new byte[w * h];
            byte* src = s.Bits;
            int stride = s.Stride;
            if (w > s.W || h > s.H)
            {
                for (int y = 0; y < h; y++)
                {
                    for (int x = 0; x < w; x++) res[y * w + x] = (byte)GrayOf(src + (long)y * s.H / h * stride + (long)x * s.W / w * 4);
                }
                return res;
            }
            int[] upTo = new int[w + 1]; // the first source column of each output column
            for (int x = 0; x <= w; x++) upTo[x] = (int)((long)x * s.W / w);
            fixed (byte* o = res)
            {
                byte* outBits = o;
                InParts(h, delegate(int a, int b)
                {
                    int[] sums = new int[w];
                    for (int y = a; y < b; y++)
                    {
                        int y0 = (int)((long)y * s.H / h);
                        int y1 = Math.Max(y0 + 1, (int)((long)(y + 1) * s.H / h));
                        Array.Clear(sums, 0, w);
                        for (int sy = y0; sy < y1; sy++)
                        {
                            byte* p = src + (long)sy * stride;
                            for (int x = 0; x < w; x++)
                            {
                                int n = 0;
                                for (int sx = upTo[x]; sx < upTo[x + 1]; sx++, p += 4) n += GrayOf(p);
                                sums[x] += n;
                            }
                        }
                        byte* q = outBits + (long)y * w;
                        for (int x = 0; x < w; x++) q[x] = (byte)(sums[x] / ((upTo[x + 1] - upTo[x]) * (y1 - y0)));
                    }
                });
            }
            return res;
        }
    }

    // Waits until the screen stops moving after an action, and keeps the last look: the picture for the model is made
    // from it, without another copy of the screen.
    internal static class Settle
    {
        private const int Threshold = 18; // the same as diffThumbs in lib/computer/index.js
        private static byte[] _before;
        private static Shot _last;
        private static int _lastAt;

        private static int Changed(byte[] a, byte[] b)
        {
            if (a == null || b == null || a.Length != b.Length) return int.MaxValue;
            int n = 0;
            for (int i = 0; i < a.Length; i++)
            {
                int d = a[i] - b[i];
                if (d > Threshold || d < -Threshold) n++;
            }
            return n;
        }

        private static void Keep(Shot s)
        {
            if (_last != null) _last.Dispose();
            _last = s;
            _lastAt = Environment.TickCount;
        }

        // The last look, when it shows this area and is newer than 2 seconds. Whoever takes it lets go of it.
        public static Shot TakeLast(int x, int y, int w, int h)
        {
            Shot s = _last;
            if (s == null) return null;
            _last = null;
            if (unchecked(Environment.TickCount - _lastAt) > 2000 || !s.Covers(x, y, w, h))
            {
                s.Dispose();
                return null;
            }
            return s.X == x && s.Y == y && s.W == w && s.H == h ? s : s.Part(x, y, w, h);
        }

        // { x, y, width, height, thumb: { width, height }, before: true }: how the area looks before the action.
        // { ..., min_ms, quiet_ms, nothing_ms, max_ms }: how it looks after it, once it has been still for quiet_ms.
        // When nothing has moved yet it waits nothing_ms, since an app may need a moment to answer.
        public static Dictionary<string, object> Run(Dictionary<string, object> args)
        {
            int x = Args.GetInt(args, "x", 0);
            int y = Args.GetInt(args, "y", 0);
            int w = Args.GetInt(args, "width", 0);
            int h = Args.GetInt(args, "height", 0);
            Dictionary<string, object> size = Args.GetDict(args, "thumb");
            int tw = size != null ? Args.GetInt(size, "width", 0) : 0;
            int th = size != null ? Args.GetInt(size, "height", 0) : 0;
            if (w <= 0 || h <= 0 || tw <= 0 || th <= 0 || tw > w || th > h) throw new Exception("settle needs an area and the size of its grey copy");

            Dictionary<string, object> res = new Dictionary<string, object>();
            if (Args.GetBool(args, "before", false))
            {
                using (Shot s = Shot.Take(x, y, w, h)) _before = Scale.Gray(s, tw, th);
                res["thumb"] = Convert.ToBase64String(_before);
                return res;
            }

            int minMs = Args.GetInt(args, "min_ms", 60);
            int quietMs = Args.GetInt(args, "quiet_ms", 160);
            int nothingMs = Args.GetInt(args, "nothing_ms", 700);
            int maxMs = Args.GetInt(args, "max_ms", 1500);
            Stopwatch sw = Stopwatch.StartNew();
            if (minMs > 0) Thread.Sleep(minMs);
            byte[] first = _before;
            Shot shot = Shot.Take(x, y, w, h);
            byte[] now = Scale.Gray(shot, tw, th);
            bool moved = first != null && first.Length == now.Length && Changed(first, now) > 2;
            long stillSince = sw.ElapsedMilliseconds;
            bool settled = false;
            int looks = 1;
            while (true)
            {
                long at = sw.ElapsedMilliseconds;
                if (at - stillSince >= quietMs && (moved || at >= nothingMs)) { settled = true; break; }
                if (at >= maxMs) break;
                Thread.Sleep(35);
                Shot next = Shot.Take(x, y, w, h);
                byte[] cur = Scale.Gray(next, tw, th);
                looks++;
                if (Changed(now, cur) > 2)
                {
                    moved = true;
                    stillSince = sw.ElapsedMilliseconds;
                }
                now = cur;
                shot.Dispose();
                shot = next;
            }
            Keep(shot);
            res["thumb"] = Convert.ToBase64String(now);
            res["settled"] = settled;
            res["moved"] = moved;
            res["looks"] = looks;
            res["ms"] = (int)sw.ElapsedMilliseconds;
            return res;
        }
    }
}
