// The words on a picture of the screen, read by Windows' own text recognition straight from the helper (about 0.1 s for
// a whole screen). Going through another program took 5 to 7 s, most of it to start that program.
//
// It needs the descriptions of Windows' own functions (System32\WinMetadata, part of Windows 10 and 11), so build.js
// leaves this file out when they are missing or do not compile, and puts words-stub.cs in its place.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

namespace ComedyComputer
{
    internal static class Words
    {
        private static OcrEngine _engine;

        // { x, y, width, height, scale, invert, last } -> { lines: [{ text, x, y, width, height, words: [...] }] }, the
        // boxes in physical desktop pixels. Small text is read better when the picture is enlarged first (scale 1.5).
        public static Dictionary<string, object> Read(Dictionary<string, object> args)
        {
            int x = Args.GetInt(args, "x", 0);
            int y = Args.GetInt(args, "y", 0);
            int w = Args.GetInt(args, "width", 0);
            int h = Args.GetInt(args, "height", 0);
            if (w <= 0 || h <= 0) throw new Exception("text needs x, y, width and height");
            if (_engine == null) _engine = OcrEngine.TryCreateFromUserProfileLanguages();
            if (_engine == null) throw new Exception("Windows has no text recognition for this user's languages");

            Stopwatch sw = Stopwatch.StartNew();
            double k = Math.Max(1.0, Math.Min(4.0, Args.GetDouble(args, "scale", 1.5)));
            k = Math.Min(k, (double)OcrEngine.MaxImageDimension / (double)Math.Max(w, h));
            int bw = Math.Max(1, (int)(w * k));
            int bh = Math.Max(1, (int)(h * k));
            byte[] pixels;
            using (Shot s = (Args.GetBool(args, "last", false) ? Settle.TakeLast(x, y, w, h) : null) ?? Shot.Take(x, y, w, h))
            {
                pixels = Scale.ForWords(s, bw, bh, Args.GetBool(args, "invert", false));
            }

            OcrResult found;
            using (DataWriter writer = new DataWriter())
            {
                writer.WriteBytes(pixels);
                using (SoftwareBitmap picture = SoftwareBitmap.CreateCopyFromBuffer(writer.DetachBuffer(), BitmapPixelFormat.Bgra8, bw, bh, BitmapAlphaMode.Ignore))
                {
                    Windows.Foundation.IAsyncOperation<OcrResult> op = _engine.RecognizeAsync(picture);
                    while (op.Status == Windows.Foundation.AsyncStatus.Started)
                    {
                        if (sw.ElapsedMilliseconds > 15000) throw new Exception("Windows' text recognition did not answer in 15 s");
                        Thread.Sleep(2);
                    }
                    found = op.GetResults();
                }
            }

            double kx = (double)w / (double)bw;
            double ky = (double)h / (double)bh;
            List<object> lines = new List<object>();
            foreach (OcrLine line in found.Lines)
            {
                double x0 = double.MaxValue, y0 = double.MaxValue, x1 = 0, y1 = 0;
                List<object> words = new List<object>();
                foreach (OcrWord word in line.Words)
                {
                    Windows.Foundation.Rect r = word.BoundingRect;
                    x0 = Math.Min(x0, r.X);
                    y0 = Math.Min(y0, r.Y);
                    x1 = Math.Max(x1, r.X + r.Width);
                    y1 = Math.Max(y1, r.Y + r.Height);
                    words.Add(Boxed(word.Text, x + r.X * kx, y + r.Y * ky, r.Width * kx, r.Height * ky));
                }
                if (words.Count == 0) continue;
                Dictionary<string, object> one = Boxed(line.Text, x + x0 * kx, y + y0 * ky, (x1 - x0) * kx, (y1 - y0) * ky);
                one["words"] = words;
                lines.Add(one);
            }
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["lines"] = lines;
            res["ms"] = (int)sw.ElapsedMilliseconds;
            return res;
        }

        private static Dictionary<string, object> Boxed(string text, double x, double y, double w, double h)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            d["text"] = text;
            d["x"] = (int)Math.Round(x);
            d["y"] = (int)Math.Round(y);
            d["width"] = (int)Math.Ceiling(w);
            d["height"] = (int)Math.Ceiling(h);
            return d;
        }
    }
}
