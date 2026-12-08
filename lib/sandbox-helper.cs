// Comedy Harness native Windows OS sandbox helper (Design B: dedicated sandbox user + Job Object).
// Compiled on demand with Windows' built-in .NET Framework 4 csc.exe (C# 5.0 syntax).
//
// Verbs:
//   version | ping
//   user-sid <username>
//   run  [--cwd <dir>] [--parent-pid <pid>] [--env K=V]... -- <cmd> [args...]
//        Reads credentials from COMEDY_SANDBOX_CRED (base64 UTF-8 JSON { user, domain, password }),
//        launches via CreateProcessWithLogonW (LOGON_WITH_PROFILE, CREATE_SUSPENDED), assigns to a
//        Job Object with JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE, resumes, waits, exits with child code.
//   exec [--cwd <dir>] [--parent-pid <pid>] [--env K=V]... -- <cmd> [args...]
//        Direct CreateProcessW + STARTUPINFOEX (PROC_THREAD_ATTRIBUTE_HANDLE_LIST) + Job Object
//        as the current user (used for helper verification and Job Object tests without credentials).
using System;
using System.Collections;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace ComedySandboxHelper
{
    public static class Program
    {
        private const string CRED_ENV = "COMEDY_SANDBOX_CRED";

        private const uint LOGON_WITH_PROFILE = 0x00000001;

        private const uint CREATE_SUSPENDED = 0x00000004;
        private const uint CREATE_UNICODE_ENVIRONMENT = 0x00000400;
        private const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000;
        private const uint CREATE_NO_WINDOW = 0x08000000;

        private const uint STARTF_USESTDHANDLES = 0x00000100;
        private const uint PROC_THREAD_ATTRIBUTE_HANDLE_LIST = 0x00020002;

        private const int STD_INPUT_HANDLE = -10;
        private const int STD_OUTPUT_HANDLE = -11;
        private const int STD_ERROR_HANDLE = -12;

        private const uint DUPLICATE_SAME_ACCESS = 0x00000002;
        private const uint GENERIC_READ = 0x80000000;
        private const uint GENERIC_WRITE = 0x40000000;
        private const uint FILE_SHARE_READ = 0x00000001;
        private const uint FILE_SHARE_WRITE = 0x00000002;
        private const uint OPEN_EXISTING = 3;
        private const uint FILE_ATTRIBUTE_NORMAL = 0x80;

        private const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;
        private const int JobObjectExtendedLimitInformation = 9;

        private const uint SYNCHRONIZE = 0x00100000;
        private const uint INFINITE = 0xFFFFFFFF;
        private const uint WAIT_OBJECT_0 = 0x00000000;

        [StructLayout(LayoutKind.Sequential)]
        private struct SECURITY_ATTRIBUTES
        {
            public int nLength;
            public IntPtr lpSecurityDescriptor;
            public bool bInheritHandle;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct STARTUPINFO
        {
            public int cb;
            public string lpReserved;
            public string lpDesktop;
            public string lpTitle;
            public uint dwX;
            public uint dwY;
            public uint dwXSize;
            public uint dwYSize;
            public uint dwXCountChars;
            public uint dwYCountChars;
            public uint dwFillAttribute;
            public uint dwFlags;
            public short wShowWindow;
            public short cbReserved2;
            public IntPtr lpReserved2;
            public IntPtr hStdInput;
            public IntPtr hStdOutput;
            public IntPtr hStdError;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct STARTUPINFOEX
        {
            public STARTUPINFO StartupInfo;
            public IntPtr lpAttributeList;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct PROCESS_INFORMATION
        {
            public IntPtr hProcess;
            public IntPtr hThread;
            public uint dwProcessId;
            public uint dwThreadId;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CreateProcessWithLogonW(
            string lpUsername,
            string lpDomain,
            string lpPassword,
            uint dwLogonFlags,
            string lpApplicationName,
            StringBuilder lpCommandLine,
            uint dwCreationFlags,
            IntPtr lpEnvironment,
            string lpCurrentDirectory,
            ref STARTUPINFO lpStartupInfo,
            out PROCESS_INFORMATION lpProcessInformation);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CreateProcessW(
            string lpApplicationName,
            StringBuilder lpCommandLine,
            IntPtr lpProcessAttributes,
            IntPtr lpThreadAttributes,
            bool bInheritHandles,
            uint dwCreationFlags,
            IntPtr lpEnvironment,
            string lpCurrentDirectory,
            ref STARTUPINFOEX lpStartupInfo,
            out PROCESS_INFORMATION lpProcessInformation);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool InitializeProcThreadAttributeList(
            IntPtr lpAttributeList,
            int dwAttributeCount,
            int dwFlags,
            ref IntPtr lpSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool UpdateProcThreadAttribute(
            IntPtr lpAttributeList,
            uint dwFlags,
            IntPtr attribute,
            IntPtr lpValue,
            IntPtr cbSize,
            IntPtr lpPreviousValue,
            IntPtr lpReturnSize);

        [DllImport("kernel32.dll")]
        private static extern void DeleteProcThreadAttributeList(IntPtr lpAttributeList);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr GetStdHandle(int nStdHandle);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr GetCurrentProcess();

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetHandleInformation(IntPtr hObject, out uint lpdwFlags);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool DuplicateHandle(
            IntPtr hSourceProcessHandle,
            IntPtr hSourceHandle,
            IntPtr hTargetProcessHandle,
            out IntPtr lpTargetHandle,
            uint dwDesiredAccess,
            bool bInheritHandle,
            uint dwOptions);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateFileW(
            string lpFileName,
            uint dwDesiredAccess,
            uint dwShareMode,
            ref SECURITY_ATTRIBUTES lpSecurityAttributes,
            uint dwCreationDisposition,
            uint dwFlagsAndAttributes,
            IntPtr hTemplateFile);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateJobObjectW(IntPtr lpJobAttributes, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetInformationJobObject(
            IntPtr hJob,
            int jobObjectInfoClass,
            IntPtr lpJobObjectInfo,
            uint cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint ResumeThread(IntPtr hThread);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool TerminateProcess(IntPtr hProcess, uint uExitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint WaitForSingleObject(IntPtr hHandle, uint dwMilliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern uint WaitForMultipleObjects(uint nCount, IntPtr[] lpHandles, bool bWaitAll, uint dwMilliseconds);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetExitCodeProcess(IntPtr hProcess, out uint lpExitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        private sealed class LaunchOptions
        {
            public string Cwd;
            public uint ParentPid;
            public Dictionary<string, string> ExtraEnv = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            public List<string> CmdParts = new List<string>();
        }

        public static int Main(string[] args)
        {
            if (args == null || args.Length == 0)
            {
                Console.Error.WriteLine("Usage: comedy-sandbox <version|ping|user-sid|run|exec> ...");
                return 2;
            }

            string verb = args[0].ToLowerInvariant();
            if (verb == "version" || verb == "ping")
            {
                Console.WriteLine("comedy-sandbox-helper 1");
                return 0;
            }

            if (verb == "user-sid")
            {
                if (args.Length < 2 || string.IsNullOrEmpty(args[1]))
                {
                    Console.Error.WriteLine("Usage: comedy-sandbox user-sid <username>");
                    return 2;
                }
                string sid = LookupLocalUserSid(args[1], Environment.MachineName);
                if (string.IsNullOrEmpty(sid))
                {
                    Console.Error.WriteLine("Local user not found: " + args[1]);
                    return 1;
                }
                Console.WriteLine(sid);
                return 0;
            }

            if (verb != "run" && verb != "exec")
            {
                Console.Error.WriteLine("Unknown verb: " + verb);
                return 2;
            }

            LaunchOptions opts = ParseLaunchOptions(args);
            if (opts.CmdParts.Count == 0)
            {
                Console.Error.WriteLine("Missing command after --");
                return 2;
            }

            if (verb == "exec")
            {
                return RunDirect(opts);
            }
            return RunAsUser(opts);
        }

        private static LaunchOptions ParseLaunchOptions(string[] args)
        {
            LaunchOptions opts = new LaunchOptions();
            bool afterSep = false;
            for (int i = 1; i < args.Length; i++)
            {
                if (afterSep)
                {
                    opts.CmdParts.Add(args[i]);
                    continue;
                }
                string a = args[i];
                if (a == "--") { afterSep = true; continue; }
                if (a == "--cwd" && i + 1 < args.Length) { opts.Cwd = args[++i]; continue; }
                if (a == "--parent-pid" && i + 1 < args.Length) { uint.TryParse(args[++i], out opts.ParentPid); continue; }
                if (a == "--env" && i + 1 < args.Length)
                {
                    string kv = args[++i];
                    int eq = kv.IndexOf('=');
                    if (eq > 0) opts.ExtraEnv[kv.Substring(0, eq)] = kv.Substring(eq + 1);
                    continue;
                }
                opts.CmdParts.Add(a);
                afterSep = true;
            }
            return opts;
        }

        private static string LookupLocalUserSid(string user, string domain)
        {
            try
            {
                NTAccount acct = string.IsNullOrEmpty(domain)
                    ? new NTAccount(user)
                    : new NTAccount(domain, user);
                SecurityIdentifier sid = (SecurityIdentifier)acct.Translate(typeof(SecurityIdentifier));
                return sid != null ? sid.Value : null;
            }
            catch
            {
                return null;
            }
        }

        private static string RegisteredProfileDir(string user, string domain)
        {
            string sid = LookupLocalUserSid(user, domain);
            if (string.IsNullOrEmpty(sid)) return null;
            try
            {
                using (RegistryKey key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\" + sid))
                {
                    if (key != null)
                    {
                        string val = key.GetValue("ProfileImagePath") as string;
                        if (!string.IsNullOrEmpty(val)) return Environment.ExpandEnvironmentVariables(val);
                    }
                }
            }
            catch { }
            return null;
        }

        // Windows makes a user's profile folder at its first logon, and may name it ComedySandbox.PCNAME when a folder of
        // that name is already there, so guessing C:\Users\<user> can be wrong. Log on once with a no-op first.
        private static void CreateProfileOnce(string user, string domain, string password)
        {
            try
            {
                string sysRoot = Environment.GetEnvironmentVariable("SystemRoot");
                if (string.IsNullOrEmpty(sysRoot)) sysRoot = @"C:\Windows";
                string sys32 = Path.Combine(sysRoot, "System32");
                StringBuilder cmd = new StringBuilder(QuoteArg(Path.Combine(sys32, "cmd.exe")) + " /d /c exit 0");
                STARTUPINFO si = new STARTUPINFO();
                si.cb = Marshal.SizeOf(typeof(STARTUPINFO));
                PROCESS_INFORMATION kpi;
                if (CreateProcessWithLogonW(user, domain, password, LOGON_WITH_PROFILE, null, cmd, CREATE_NO_WINDOW, IntPtr.Zero, sys32, ref si, out kpi))
                {
                    WaitForSingleObject(kpi.hProcess, 60000);
                    CloseHandle(kpi.hThread);
                    CloseHandle(kpi.hProcess);
                }
            }
            catch { }
        }

        private static string ResolveUserProfileDir(string user, string domain)
        {
            string registered = RegisteredProfileDir(user, domain);
            if (!string.IsNullOrEmpty(registered)) return registered;
            string baseDir = null;
            try
            {
                using (RegistryKey pl = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList"))
                {
                    if (pl != null)
                    {
                        string val = pl.GetValue("ProfilesDirectory") as string;
                        if (!string.IsNullOrEmpty(val)) baseDir = Environment.ExpandEnvironmentVariables(val);
                    }
                }
            }
            catch { }
            if (string.IsNullOrEmpty(baseDir))
            {
                string sysDrive = Environment.GetEnvironmentVariable("SystemDrive");
                if (string.IsNullOrEmpty(sysDrive)) sysDrive = "C:";
                baseDir = Path.Combine(sysDrive + "\\", "Users");
            }
            return Path.Combine(baseDir, user);
        }

        private static IntPtr CreateKillOnCloseJob(out string error)
        {
            error = null;
            IntPtr hJob = CreateJobObjectW(IntPtr.Zero, null);
            if (hJob == IntPtr.Zero)
            {
                error = "CreateJobObjectW failed: " + Marshal.GetLastWin32Error();
                return IntPtr.Zero;
            }
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION jeli = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            jeli.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            int jeliSize = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
            IntPtr pJeli = Marshal.AllocHGlobal(jeliSize);
            try
            {
                Marshal.StructureToPtr(jeli, pJeli, false);
                if (!SetInformationJobObject(hJob, JobObjectExtendedLimitInformation, pJeli, (uint)jeliSize))
                {
                    error = "SetInformationJobObject failed: " + Marshal.GetLastWin32Error();
                    CloseHandle(hJob);
                    return IntPtr.Zero;
                }
            }
            finally
            {
                Marshal.FreeHGlobal(pJeli);
            }
            return hJob;
        }

        private static IntPtr OpenInheritableStdHandle(int stdKind, bool forRead)
        {
            IntPtr h = GetStdHandle(stdKind);
            if (h != IntPtr.Zero && h != new IntPtr(-1))
            {
                uint flags;
                if (GetHandleInformation(h, out flags))
                {
                    IntPtr cur = GetCurrentProcess();
                    IntPtr dup;
                    if (DuplicateHandle(cur, h, cur, out dup, 0, true, DUPLICATE_SAME_ACCESS))
                    {
                        return dup;
                    }
                }
            }
            SECURITY_ATTRIBUTES sa = new SECURITY_ATTRIBUTES();
            sa.nLength = Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES));
            sa.lpSecurityDescriptor = IntPtr.Zero;
            sa.bInheritHandle = true;
            IntPtr nul = CreateFileW(
                "NUL",
                forRead ? GENERIC_READ : GENERIC_WRITE,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                ref sa,
                OPEN_EXISTING,
                FILE_ATTRIBUTE_NORMAL,
                IntPtr.Zero);
            if (nul == new IntPtr(-1)) return IntPtr.Zero;
            return nul;
        }

        private static string QuoteArg(string arg)
        {
            if (arg == null || arg.Length == 0) return "\"\"";
            bool needsQuotes = false;
            for (int i = 0; i < arg.Length; i++)
            {
                char c = arg[i];
                if (c == ' ' || c == '\t' || c == '"' || c == '\n' || c == '\r')
                {
                    needsQuotes = true;
                    break;
                }
            }
            if (!needsQuotes) return arg;
            StringBuilder sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            for (int i = 0; i < arg.Length; i++)
            {
                char c = arg[i];
                if (c == '\\')
                {
                    backslashes++;
                }
                else if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                }
                else
                {
                    if (backslashes > 0)
                    {
                        sb.Append('\\', backslashes);
                        backslashes = 0;
                    }
                    sb.Append(c);
                }
            }
            if (backslashes > 0)
            {
                sb.Append('\\', backslashes * 2);
            }
            sb.Append('"');
            return sb.ToString();
        }

        // cmd.exe does not read backslash-escaped quotes: after /c (or /k) the rest is cmd's own command line, so it goes
        // over as cmd /d /s /c "<rest>" (/s strips only the outer pair), the way Node starts .cmd files. Everything else
        // gets the usual quoting that programs' argv parsers read.
        private static bool IsCmdExe(string exe)
        {
            string name = (exe ?? "").Trim('"');
            int slash = Math.Max(name.LastIndexOf('\\'), name.LastIndexOf('/'));
            if (slash >= 0) name = name.Substring(slash + 1);
            return name.Equals("cmd.exe", StringComparison.OrdinalIgnoreCase) || name.Equals("cmd", StringComparison.OrdinalIgnoreCase);
        }

        private static StringBuilder BuildCommandLine(List<string> cmdParts)
        {
            StringBuilder sb = new StringBuilder();
            bool isCmd = cmdParts.Count > 0 && IsCmdExe(cmdParts[0]);
            for (int i = 0; i < cmdParts.Count; i++)
            {
                if (i > 0) sb.Append(' ');
                string a = cmdParts[i];
                if (isCmd && i > 0 && i + 1 < cmdParts.Count && (a.Equals("/c", StringComparison.OrdinalIgnoreCase) || a.Equals("/k", StringComparison.OrdinalIgnoreCase)))
                {
                    sb.Append(a);
                    sb.Append(" \"");
                    sb.Append(string.Join(" ", cmdParts.GetRange(i + 1, cmdParts.Count - i - 1).ToArray()));
                    sb.Append('"');
                    return sb;
                }
                sb.Append(QuoteArg(a));
            }
            return sb;
        }

        private static IntPtr BuildEnvBlock(IDictionary<string, string> env)
        {
            List<string> keys = new List<string>(env.Keys);
            keys.Sort(StringComparer.OrdinalIgnoreCase);
            StringBuilder sb = new StringBuilder();
            foreach (string k in keys)
            {
                string v = env[k];
                if (string.IsNullOrEmpty(k) || v == null) continue;
                sb.Append(k);
                sb.Append('=');
                sb.Append(v);
                sb.Append('\0');
            }
            sb.Append('\0');
            byte[] bytes = Encoding.Unicode.GetBytes(sb.ToString());
            IntPtr ptr = Marshal.AllocHGlobal(bytes.Length);
            Marshal.Copy(bytes, 0, ptr, bytes.Length);
            return ptr;
        }

        private static Dictionary<string, string> CopyCurrentEnv()
        {
            Dictionary<string, string> env = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (DictionaryEntry de in Environment.GetEnvironmentVariables())
            {
                string k = de.Key as string;
                string v = de.Value as string;
                if (!string.IsNullOrEmpty(k) && v != null && !k.Equals(CRED_ENV, StringComparison.OrdinalIgnoreCase))
                {
                    env[k] = v;
                }
            }
            return env;
        }

        private static int RunDirect(LaunchOptions opts)
        {
            IntPtr hJob = IntPtr.Zero;
            IntPtr hIn = IntPtr.Zero;
            IntPtr hOut = IntPtr.Zero;
            IntPtr hErr = IntPtr.Zero;
            IntPtr pAttrList = IntPtr.Zero;
            IntPtr pHandleList = IntPtr.Zero;
            IntPtr pEnvBlock = IntPtr.Zero;
            IntPtr hParent = IntPtr.Zero;
            PROCESS_INFORMATION pi = new PROCESS_INFORMATION();

            try
            {
                string jobErr;
                hJob = CreateKillOnCloseJob(out jobErr);
                if (hJob == IntPtr.Zero)
                {
                    Console.Error.WriteLine(jobErr);
                    return 125;
                }

                Dictionary<string, string> env = CopyCurrentEnv();
                foreach (KeyValuePair<string, string> kv in opts.ExtraEnv) env[kv.Key] = kv.Value;
                pEnvBlock = BuildEnvBlock(env);

                hIn = OpenInheritableStdHandle(STD_INPUT_HANDLE, true);
                hOut = OpenInheritableStdHandle(STD_OUTPUT_HANDLE, false);
                hErr = OpenInheritableStdHandle(STD_ERROR_HANDLE, false);

                List<IntPtr> handles = new List<IntPtr>();
                if (hIn != IntPtr.Zero) handles.Add(hIn);
                if (hOut != IntPtr.Zero && !handles.Contains(hOut)) handles.Add(hOut);
                if (hErr != IntPtr.Zero && !handles.Contains(hErr)) handles.Add(hErr);

                if (handles.Count > 0)
                {
                    IntPtr attrSize = IntPtr.Zero;
                    InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref attrSize);
                    pAttrList = Marshal.AllocHGlobal(attrSize.ToInt32());
                    if (!InitializeProcThreadAttributeList(pAttrList, 1, 0, ref attrSize))
                    {
                        Console.Error.WriteLine("InitializeProcThreadAttributeList failed: " + Marshal.GetLastWin32Error());
                        return 125;
                    }
                    pHandleList = Marshal.AllocHGlobal(IntPtr.Size * handles.Count);
                    for (int i = 0; i < handles.Count; i++)
                    {
                        Marshal.WriteIntPtr(pHandleList, i * IntPtr.Size, handles[i]);
                    }
                    if (!UpdateProcThreadAttribute(
                        pAttrList,
                        0,
                        new IntPtr(PROC_THREAD_ATTRIBUTE_HANDLE_LIST),
                        pHandleList,
                        new IntPtr(IntPtr.Size * handles.Count),
                        IntPtr.Zero,
                        IntPtr.Zero))
                    {
                        Console.Error.WriteLine("UpdateProcThreadAttribute(HANDLE_LIST) failed: " + Marshal.GetLastWin32Error());
                        return 125;
                    }
                }

                STARTUPINFOEX si = new STARTUPINFOEX();
                si.StartupInfo.cb = Marshal.SizeOf(typeof(STARTUPINFOEX));
                si.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
                si.StartupInfo.hStdInput = hIn;
                si.StartupInfo.hStdOutput = hOut;
                si.StartupInfo.hStdError = hErr;
                si.lpAttributeList = pAttrList;

                StringBuilder cmdLine = BuildCommandLine(opts.CmdParts);
                uint flags = CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | CREATE_NO_WINDOW;
                if (pAttrList != IntPtr.Zero) flags |= EXTENDED_STARTUPINFO_PRESENT;

                if (!CreateProcessW(
                    null,
                    cmdLine,
                    IntPtr.Zero,
                    IntPtr.Zero,
                    handles.Count > 0,
                    flags,
                    pEnvBlock,
                    string.IsNullOrEmpty(opts.Cwd) ? null : opts.Cwd,
                    ref si,
                    out pi))
                {
                    int winErr = Marshal.GetLastWin32Error();
                    Console.Error.WriteLine("Sandbox helper could not start the command (" + winErr + "): " + new Win32Exception(winErr).Message);
                    return 125;
                }

                if (!AssignProcessToJobObject(hJob, pi.hProcess))
                {
                    int winErr = Marshal.GetLastWin32Error();
                    TerminateProcess(pi.hProcess, 125);
                    Console.Error.WriteLine("AssignProcessToJobObject failed (" + winErr + "): " + new Win32Exception(winErr).Message);
                    return 125;
                }

                if (hIn != IntPtr.Zero) { CloseHandle(hIn); hIn = IntPtr.Zero; }
                if (hOut != IntPtr.Zero) { CloseHandle(hOut); hOut = IntPtr.Zero; }
                if (hErr != IntPtr.Zero) { CloseHandle(hErr); hErr = IntPtr.Zero; }

                if (ResumeThread(pi.hThread) == 0xFFFFFFFF)
                {
                    int winErr = Marshal.GetLastWin32Error();
                    TerminateProcess(pi.hProcess, 125);
                    Console.Error.WriteLine("ResumeThread failed (" + winErr + "): " + new Win32Exception(winErr).Message);
                    return 125;
                }

                if (opts.ParentPid > 0) hParent = OpenProcess(SYNCHRONIZE, false, opts.ParentPid);
                if (hParent != IntPtr.Zero)
                {
                    IntPtr[] waitHandles = new IntPtr[] { pi.hProcess, hParent };
                    uint waitRes = WaitForMultipleObjects(2, waitHandles, false, INFINITE);
                    if (waitRes == WAIT_OBJECT_0 + 1) return 1;
                }
                else
                {
                    WaitForSingleObject(pi.hProcess, INFINITE);
                }

                uint exitCode = 1;
                GetExitCodeProcess(pi.hProcess, out exitCode);
                return unchecked((int)exitCode);
            }
            finally
            {
                if (hParent != IntPtr.Zero) CloseHandle(hParent);
                if (pi.hThread != IntPtr.Zero) CloseHandle(pi.hThread);
                if (pi.hProcess != IntPtr.Zero) CloseHandle(pi.hProcess);
                if (hJob != IntPtr.Zero) CloseHandle(hJob);
                if (hIn != IntPtr.Zero) CloseHandle(hIn);
                if (hOut != IntPtr.Zero) CloseHandle(hOut);
                if (hErr != IntPtr.Zero) CloseHandle(hErr);
                if (pAttrList != IntPtr.Zero)
                {
                    DeleteProcThreadAttributeList(pAttrList);
                    Marshal.FreeHGlobal(pAttrList);
                }
                if (pHandleList != IntPtr.Zero) Marshal.FreeHGlobal(pHandleList);
                if (pEnvBlock != IntPtr.Zero) Marshal.FreeHGlobal(pEnvBlock);
            }
        }

        private static int RunAsUser(LaunchOptions opts)
        {
            string rawCred = Environment.GetEnvironmentVariable(CRED_ENV);
            // Clear from our own environment immediately so nothing downstream can inherit it.
            try { Environment.SetEnvironmentVariable(CRED_ENV, null); } catch { }

            if (string.IsNullOrEmpty(rawCred))
            {
                Console.Error.WriteLine("Missing sandbox credentials (" + CRED_ENV + ").");
                return 125;
            }

            string user = null;
            string domain = Environment.MachineName;
            string password = null;
            try
            {
                string json = Encoding.UTF8.GetString(Convert.FromBase64String(rawCred));
                JavaScriptSerializer ser = new JavaScriptSerializer();
                Dictionary<string, object> parsed = ser.Deserialize<Dictionary<string, object>>(json);
                if (parsed != null)
                {
                    object u; if (parsed.TryGetValue("user", out u) && u != null) user = Convert.ToString(u);
                    object d; if (parsed.TryGetValue("domain", out d) && d != null && Convert.ToString(d).Length > 0) domain = Convert.ToString(d);
                    object p; if (parsed.TryGetValue("password", out p) && p != null) password = Convert.ToString(p);
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("Invalid sandbox credentials payload: " + ex.Message);
                return 125;
            }

            if (string.IsNullOrEmpty(user) || string.IsNullOrEmpty(password))
            {
                Console.Error.WriteLine("Incomplete sandbox credentials.");
                return 125;
            }

            IntPtr hJob = IntPtr.Zero;
            IntPtr hIn = IntPtr.Zero;
            IntPtr hOut = IntPtr.Zero;
            IntPtr hErr = IntPtr.Zero;
            IntPtr pEnvBlock = IntPtr.Zero;
            IntPtr hParent = IntPtr.Zero;
            PROCESS_INFORMATION pi = new PROCESS_INFORMATION();

            try
            {
                string jobErr;
                hJob = CreateKillOnCloseJob(out jobErr);

                Dictionary<string, string> env = CopyCurrentEnv();
                if (string.IsNullOrEmpty(RegisteredProfileDir(user, domain))) CreateProfileOnce(user, domain, password);
                string profileDir = ResolveUserProfileDir(user, domain);
                string appData = Path.Combine(profileDir, "AppData", "Roaming");
                string localAppData = Path.Combine(profileDir, "AppData", "Local");
                string tempDir = Path.Combine(localAppData, "Temp");
                string npmCache = Path.Combine(localAppData, "npm-cache");

                env["USERNAME"] = user;
                env["USERPROFILE"] = profileDir;
                env["HOME"] = profileDir;
                if (profileDir.Length >= 2 && profileDir[1] == ':')
                {
                    env["HOMEDRIVE"] = profileDir.Substring(0, 2);
                    env["HOMEPATH"] = profileDir.Substring(2);
                }
                env["APPDATA"] = appData;
                env["LOCALAPPDATA"] = localAppData;
                env["TEMP"] = tempDir;
                env["TMP"] = tempDir;
                env["npm_config_cache"] = npmCache;

                foreach (KeyValuePair<string, string> kv in opts.ExtraEnv)
                {
                    env[kv.Key] = kv.Value;
                }
                pEnvBlock = BuildEnvBlock(env);

                hIn = OpenInheritableStdHandle(STD_INPUT_HANDLE, true);
                hOut = OpenInheritableStdHandle(STD_OUTPUT_HANDLE, false);
                hErr = OpenInheritableStdHandle(STD_ERROR_HANDLE, false);

                STARTUPINFO si = new STARTUPINFO();
                si.cb = Marshal.SizeOf(typeof(STARTUPINFO));
                si.dwFlags = STARTF_USESTDHANDLES;
                si.hStdInput = hIn;
                si.hStdOutput = hOut;
                si.hStdError = hErr;

                StringBuilder cmdLine = BuildCommandLine(opts.CmdParts);
                uint flags = CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | CREATE_NO_WINDOW;

                if (!CreateProcessWithLogonW(
                    user,
                    domain,
                    password,
                    LOGON_WITH_PROFILE,
                    null,
                    cmdLine,
                    flags,
                    pEnvBlock,
                    string.IsNullOrEmpty(opts.Cwd) ? null : opts.Cwd,
                    ref si,
                    out pi))
                {
                    int winErr = Marshal.GetLastWin32Error();
                    Console.Error.WriteLine("The sandbox user could not start the command (" + winErr + "): " + new Win32Exception(winErr).Message);
                    return 125;
                }

                bool jobAssigned = false;
                if (hJob != IntPtr.Zero)
                {
                    jobAssigned = AssignProcessToJobObject(hJob, pi.hProcess);
                }

                // Close parent-side duplicates immediately so stdin/stdout/stderr pipes observe EOF cleanly.
                if (hIn != IntPtr.Zero) { CloseHandle(hIn); hIn = IntPtr.Zero; }
                if (hOut != IntPtr.Zero) { CloseHandle(hOut); hOut = IntPtr.Zero; }
                if (hErr != IntPtr.Zero) { CloseHandle(hErr); hErr = IntPtr.Zero; }

                if (ResumeThread(pi.hThread) == 0xFFFFFFFF)
                {
                    int winErr = Marshal.GetLastWin32Error();
                    TerminateProcess(pi.hProcess, 125);
                    Console.Error.WriteLine("ResumeThread failed (" + winErr + "): " + new Win32Exception(winErr).Message);
                    return 125;
                }

                if (opts.ParentPid > 0) hParent = OpenProcess(SYNCHRONIZE, false, opts.ParentPid);
                if (hParent != IntPtr.Zero)
                {
                    IntPtr[] waitHandles = new IntPtr[] { pi.hProcess, hParent };
                    uint waitRes = WaitForMultipleObjects(2, waitHandles, false, INFINITE);
                    if (waitRes == WAIT_OBJECT_0 + 1)
                    {
                        if (!jobAssigned)
                        {
                            FallbackKillTreeAsUser(user, domain, password, pi.dwProcessId, pi.hProcess);
                        }
                        return 1;
                    }
                }
                else
                {
                    WaitForSingleObject(pi.hProcess, INFINITE);
                }

                uint exitCode = 1;
                GetExitCodeProcess(pi.hProcess, out exitCode);
                return unchecked((int)exitCode);
            }
            finally
            {
                if (hParent != IntPtr.Zero) CloseHandle(hParent);
                if (pi.hThread != IntPtr.Zero) CloseHandle(pi.hThread);
                if (pi.hProcess != IntPtr.Zero) CloseHandle(pi.hProcess);
                if (hJob != IntPtr.Zero) CloseHandle(hJob);
                if (hIn != IntPtr.Zero) CloseHandle(hIn);
                if (hOut != IntPtr.Zero) CloseHandle(hOut);
                if (hErr != IntPtr.Zero) CloseHandle(hErr);
                if (pEnvBlock != IntPtr.Zero) Marshal.FreeHGlobal(pEnvBlock);
            }
        }

        private static void FallbackKillTreeAsUser(string user, string domain, string password, uint childPid, IntPtr hChild)
        {
            try
            {
                string sysRoot = Environment.GetEnvironmentVariable("SystemRoot");
                if (string.IsNullOrEmpty(sysRoot)) sysRoot = @"C:\Windows";
                string taskkill = Path.Combine(sysRoot, "System32", "taskkill.exe");
                StringBuilder cmd = new StringBuilder(QuoteArg(taskkill) + " /T /F /PID " + childPid.ToString());
                STARTUPINFO si = new STARTUPINFO();
                si.cb = Marshal.SizeOf(typeof(STARTUPINFO));
                PROCESS_INFORMATION kpi;
                if (CreateProcessWithLogonW(user, domain, password, 0, null, cmd, CREATE_NO_WINDOW, IntPtr.Zero, null, ref si, out kpi))
                {
                    WaitForSingleObject(kpi.hProcess, 5000);
                    CloseHandle(kpi.hThread);
                    CloseHandle(kpi.hProcess);
                }
            }
            catch { }
            try { TerminateProcess(hChild, 1); } catch { }
        }
    }
}
