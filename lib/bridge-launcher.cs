// Comedy Harness Bridge: the Windows native messaging launcher.
//
// Chrome and Edge start a native messaging host with CreateProcess, and Windows cannot run a .bat that way (it fails
// with "not a valid application"), so the extension never connected when host.bat was the registered host. This tiny
// program is a real executable: it reads host.conf next to itself (three lines: node.exe, host.mjs, data folder),
// starts Node with the browser's own stdin/stdout inherited, and waits for it. The browser's pipes go straight to
// host.mjs, which speaks the native messaging framing.
//
// Build: lib/bridge-launcher.exe is built from this file with the .NET Framework compiler that ships with Windows:
//   %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /target:winexe /optimize+ /out:lib\bridge-launcher.exe lib\bridge-launcher.cs
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

class ComedyHarnessBridgeHost
{
    // Windows command-line quoting for one argument (backslashes before a quote are doubled).
    static string Quote(string s)
    {
        StringBuilder sb = new StringBuilder("\"");
        int slashes = 0;
        foreach (char c in s)
        {
            if (c == '\\') { slashes++; continue; }
            if (c == '"')
            {
                sb.Append('\\', slashes * 2 + 1);
                sb.Append('"');
            }
            else
            {
                sb.Append('\\', slashes);
                sb.Append(c);
            }
            slashes = 0;
        }
        sb.Append('\\', slashes * 2);
        sb.Append('"');
        return sb.ToString();
    }

    // Moves bytes as they arrive: a plain CopyTo waits for the end of the stream and the browser would see
    // nothing until the host exits.
    static void Pump(Stream from, Stream to)
    {
        byte[] buf = new byte[8192];
        try
        {
            int n;
            while ((n = from.Read(buf, 0, buf.Length)) > 0)
            {
                to.Write(buf, 0, n);
                to.Flush();
            }
        }
        catch { /* the other side went away */ }
    }

    static int Main(string[] args)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string[] conf;
        try { conf = File.ReadAllLines(Path.Combine(dir, "host.conf"), Encoding.UTF8); }
        catch { return 1; }
        if (conf.Length < 3 || conf[0].Length == 0 || conf[1].Length == 0) return 1;
        ProcessStartInfo psi = new ProcessStartInfo();
        psi.FileName = conf[0];
        psi.Arguments = Quote(conf[1]) + (conf[2].Length > 0 ? " " + Quote(conf[2]) : "");
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.WorkingDirectory = dir;
        psi.RedirectStandardInput = true;
        psi.RedirectStandardOutput = true;
        try
        {
            using (Process p = Process.Start(psi))
            {
                Stream fromBrowser = Console.OpenStandardInput();
                Stream toBrowser = Console.OpenStandardOutput();
                Thread outPump = new Thread(delegate() { Pump(p.StandardOutput.BaseStream, toBrowser); });
                outPump.IsBackground = true;
                outPump.Start();
                Thread inPump = new Thread(delegate()
                {
                    Pump(fromBrowser, p.StandardInput.BaseStream);
                    try { p.StandardInput.Close(); } catch { }
                });
                inPump.IsBackground = true;
                inPump.Start();
                // The host lives as long as Node does; the browser closing the pipe (a quit) ends Node in turn.
                p.WaitForExit();
                outPump.Join(2000);
                return p.ExitCode;
            }
        }
        catch { return 1; }
    }
}
