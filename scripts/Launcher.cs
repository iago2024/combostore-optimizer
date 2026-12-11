using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("ComboStore Optimizer")]
[assembly: AssemblyProduct("ComboStore Optimizer")]
[assembly: AssemblyCompany("Combo 2X / iago2024")]
[assembly: AssemblyCopyright("Copyright 2026 Combo 2X / iago2024")]
[assembly: AssemblyVersion("__VERSION__.0")]
[assembly: AssemblyFileVersion("__VERSION__.0")]

class OptimizerLauncher {
    const string Version = "__VERSION__";
    [STAThread] static void Main(string[] args) {
        try {
            if (args.Length == 2 && args[0] == "--wait-pid") {
                int pid;
                if (!Int32.TryParse(args[1], out pid) || pid <= 0) throw new ArgumentException("PID de atualização inválido.");
                try {
                    using (var previous = Process.GetProcessById(pid)) {
                        if (!previous.WaitForExit(60000)) throw new IOException("A versão anterior ainda está encerrando.");
                    }
                } catch (ArgumentException) { /* The previous process already exited. */ }
            }
            string parent = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ComboStoreOptimizer");
            string target = Path.Combine(parent, "v" + Version);
            string exe = Path.Combine(target, "ComboStoreOptimizer.exe");
            using (var mutex = new Mutex(false, "Local\\ComboStoreOptimizerExtract" + Version)) {
                if (!mutex.WaitOne(TimeSpan.FromMinutes(3))) throw new IOException("Outra extração está em andamento.");
                try {
                    if (!File.Exists(exe)) {
                        Directory.CreateDirectory(parent);
                        string staging = Path.Combine(parent, "v" + Version + "-extract-" + Guid.NewGuid().ToString("N"));
                        string zip = staging + ".zip";
                        try {
                            using (var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
                            using (var output = File.Create(zip)) { payload.CopyTo(output); }
                            ZipFile.ExtractToDirectory(zip, staging);
                            if (Directory.Exists(target)) throw new IOException("A pasta da versão já existe e está incompleta.");
                            Directory.Move(staging, target);
                        } finally {
                            if (File.Exists(zip)) File.Delete(zip);
                            if (Directory.Exists(staging)) Directory.Delete(staging, true);
                        }
                    }
                } finally { mutex.ReleaseMutex(); }
            }
            Process.Start(new ProcessStartInfo(exe) { WorkingDirectory = target });
        } catch (Exception error) {
            MessageBox.Show(error.Message, "ComboStore Optimizer", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Environment.ExitCode = 1;
        }
    }
}
