// espLadder.exe: the small program the Start Menu and desktop shortcuts start on Windows.
// It runs the helper (runtime\espLadder-helper.exe app\launcher\launch.mjs) with no console window, keeps an icon in the
// notification area, and ends the helper when you choose Quit. It has no other job; the rest is in launch.mjs.
//   espLadder.exe          start (or, if it is already running, just open the editor again)
//   espLadder.exe --quit   ask a running one to quit (the installer uses this before upgrading or removing)
// Environment PORT changes the port, like it does for the helper (used for testing, the product port is 9091).
// Built with the C# compiler that ships with Windows (.NET Framework 4), see tools/build_installer.mjs.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Program
{
    public static string Port()
    {
        string p = Environment.GetEnvironmentVariable("PORT");
        int n;
        return !string.IsNullOrEmpty(p) && int.TryParse(p, out n) && n > 0 && n < 65536 ? p : "9091";
    }
    // Opens the editor. app\launcher\openapp.mjs decides how: a window of its own when the default browser is a
    // Chromium one, a plain tab otherwise. Running it costs a fraction of a second and keeps that decision in one
    // place, shared with launch.mjs. If anything is missing, the old behaviour (hand the address to Windows) stands.
    public static void OpenBrowser()
    {
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ESPLADDER_NO_OPEN"))) return;   // for tests and scripted installs
        string url = "http://localhost:" + Port();
        try
        {
            string root = Path.GetDirectoryName(Application.ExecutablePath);
            string node = Path.Combine(root, "runtime", "espLadder-helper.exe");
            string script = Path.Combine(root, "app", "launcher", "openapp.mjs");
            if (File.Exists(node) && File.Exists(script))
            {
                var psi = new ProcessStartInfo(node, "\"" + script + "\" \"" + url + "\"");
                psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WorkingDirectory = root;
                Process.Start(psi);
                return;
            }
        }
        catch { }
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); } catch { }
    }

    [STAThread]
    static int Main(string[] args)
    {
        string port = Port();
        string quitName = "Local\\espLadder-quit-" + port;
        if (args.Length > 0 && args[0] == "--quit")
        {
            try { EventWaitHandle.OpenExisting(quitName).Set(); } catch { }
            return 0;
        }
        bool first;
        Mutex one = new Mutex(true, "Local\\espLadder-tray-" + port, out first);
        if (!first) { OpenBrowser(); return 0; }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Tray(port, quitName));
        GC.KeepAlive(one);
        return 0;
    }
}

class Tray : ApplicationContext
{
    readonly NotifyIcon icon = new NotifyIcon();
    readonly Control ui = new Control();
    readonly StringBuilder tail = new StringBuilder();
    // The one line the helper prints that this program acts on (helper/update.mjs RUN_LINE).
    const string UpdateLine = "UPDATE-RUN ";
    readonly string port;
    Process child;
    IntPtr job = IntPtr.Zero;
    string dataDir = "";
    bool quitting, reused, ready;

    public Tray(string port, string quitName)
    {
        this.port = port;
        var h = ui.Handle;   // makes the control a real window so other threads can call BeginInvoke on it
        string exe = Application.ExecutablePath;
        string root = Path.GetDirectoryName(exe);
        string node = Path.Combine(root, "runtime", "espLadder-helper.exe");
        string script = Path.Combine(root, "app", "launcher", "launch.mjs");

        var menu = new ContextMenuStrip();
        var open = new ToolStripMenuItem("Open espLadder");
        open.Font = new Font(open.Font, FontStyle.Bold);
        open.Click += delegate { Program.OpenBrowser(); };
        var files = new ToolStripMenuItem("My espLadder files");
        files.Click += delegate { if (dataDir.Length > 0 && Directory.Exists(dataDir)) Process.Start("explorer.exe", "\"" + dataDir + "\""); };
        var quit = new ToolStripMenuItem("Quit espLadder");
        quit.Click += delegate { Quit(); };
        menu.Items.Add(open); menu.Items.Add(files); menu.Items.Add(new ToolStripSeparator()); menu.Items.Add(quit);
        icon.ContextMenuStrip = menu;
        try { icon.Icon = Icon.ExtractAssociatedIcon(exe); } catch { icon.Icon = SystemIcons.Application; }
        icon.Text = "espLadder (starting)";
        icon.MouseClick += delegate (object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) Program.OpenBrowser(); };
        icon.Visible = true;

        if (!File.Exists(node) || !File.Exists(script)) { Fail("espLadder is not installed correctly (a file is missing). Please run the installer again."); return; }

        // a job object that kills the helper (and anything it started) if this program ever ends, so nothing is left holding the port
        job = CreateJobObject(IntPtr.Zero, null);
        var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
        info.BasicLimitInformation.LimitFlags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        int len = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
        IntPtr p = Marshal.AllocHGlobal(len);
        Marshal.StructureToPtr(info, p, false);
        SetInformationJobObject(job, 9, p, (uint)len);
        Marshal.FreeHGlobal(p);

        var psi = new ProcessStartInfo(node, "\"" + script + "\"");
        psi.UseShellExecute = false; psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true; psi.RedirectStandardError = true;
        psi.StandardOutputEncoding = Encoding.UTF8; psi.StandardErrorEncoding = Encoding.UTF8;
        psi.WorkingDirectory = root;
        child = new Process();
        child.StartInfo = psi;
        child.EnableRaisingEvents = true;
        child.OutputDataReceived += delegate (object s, DataReceivedEventArgs e) { OnLine(e.Data); };
        child.ErrorDataReceived += delegate (object s, DataReceivedEventArgs e) { OnLine(e.Data); };
        child.Exited += delegate { ui.BeginInvoke(new MethodInvoker(OnExited)); };
        try
        {
            child.Start();
            if (job != IntPtr.Zero) AssignProcessToJobObject(job, child.Handle);
            child.BeginOutputReadLine(); child.BeginErrorReadLine();
        }
        catch (Exception ex) { Fail("espLadder could not start: " + ex.Message); return; }

        var ev = new EventWaitHandle(false, EventResetMode.ManualReset, quitName);
        var t = new Thread(delegate () { ev.WaitOne(); ui.BeginInvoke(new MethodInvoker(Quit)); });
        t.IsBackground = true; t.Start();
    }

    void OnLine(string line)
    {
        if (line == null) return;
        lock (tail) { tail.AppendLine(line); if (tail.Length > 4000) tail.Remove(0, tail.Length - 4000); }
        if (line.StartsWith("DATA=")) dataDir = line.Substring(5).Trim();
        else if (line.StartsWith(UpdateLine)) { string f = line.Substring(UpdateLine.Length).Trim(); ui.BeginInvoke(new MethodInvoker(delegate { StartUpdate(f); })); }
        else if (line == "ALREADY-RUNNING") reused = true;
        else if (line == "READY") ui.BeginInvoke(new MethodInvoker(delegate
        {
            ready = true;
            icon.Text = "espLadder is running (port " + port + ")";
            icon.ShowBalloonTip(4000, "espLadder is running", "It is open now. Click this icon to open it again, right click to quit.", ToolTipIcon.Info);
        }));
    }

    // The helper has fetched a new setup and checked it against the release's SHA-256. Starting it HERE and not
    // from the helper is the whole point: the helper runs inside this program's job object, so anything it starts
    // dies with it, and the first thing the setup does is ask this program to quit. A child of this program is
    // outside that job, so it lives on, installs, and starts the new espLadder itself (/RELAUNCH=1).
    void StartUpdate(string setup)
    {
        try
        {
            if (!setup.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || !File.Exists(setup)) { Fail("The update file is missing, so nothing was installed."); return; }
            if (dataDir.Length == 0 || !setup.StartsWith(dataDir, StringComparison.OrdinalIgnoreCase)) { Fail("The update file is not in your espLadder folder, so it was not run."); return; }
            icon.Text = "espLadder is updating";
            icon.ShowBalloonTip(6000, "espLadder is updating", "It closes and opens again on the new version.", ToolTipIcon.Info);
            var psi = new ProcessStartInfo(setup, "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /RELAUNCH=1");
            psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WorkingDirectory = Path.GetDirectoryName(setup);
            Process.Start(psi);
            // No Quit() here on purpose: the setup asks this program to quit itself, at the moment it is ready.
        }
        catch (Exception ex) { Fail("espLadder could not start the update: " + ex.Message); }
    }

    void OnExited()
    {
        if (quitting) return;
        child.WaitForExit();   // lets the output readers finish, so the last lines are not missed
        if (reused && child.ExitCode == 0) { Done(); return; }   // another espLadder was already running, it was opened in the browser
        string text;
        lock (tail) { text = tail.ToString().Trim(); }
        Fail(ready ? "espLadder stopped unexpectedly.\n\n" + text : "espLadder could not start.\n\n" + text);
    }

    void Fail(string message)
    {
        MessageBox.Show(message, "espLadder", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        Done();
    }

    void Quit()
    {
        if (quitting) return;
        quitting = true;
        try
        {
            if (child != null && !child.HasExited)
            {
                var k = Process.Start(new ProcessStartInfo("taskkill.exe", "/PID " + child.Id + " /T /F") { CreateNoWindow = true, UseShellExecute = false });
                if (k != null) k.WaitForExit(5000);
            }
        }
        catch { }
        Done();
    }

    void Done()
    {
        icon.Visible = false;
        icon.Dispose();
        ExitThread();
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attrs, string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int cls, IntPtr info, uint len);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit; public long PerJobUserTimeLimit; public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize; public UIntPtr MaximumWorkingSetSize; public uint ActiveProcessLimit;
        public UIntPtr Affinity; public uint PriorityClass; public uint SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS { public ulong a, b, c, d, e, f; }
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation; public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit; public UIntPtr JobMemoryLimit; public UIntPtr PeakProcessMemoryUsed; public UIntPtr PeakJobMemoryUsed;
    }
}
