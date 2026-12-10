# Open Benchroom hotkey helper. Started (hidden) by the server; exits when the server closes its stdin.
# Registers the global quick-chat hotkey and prints "hotkey" on each press. Reads commands on stdin:
#   topmost <window title>     keep that window above others
#   notopmost <window title>   stop keeping it on top
#   focus <window title>       bring it to the front
param([string]$Hotkey = 'Ctrl+Alt+Space')
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Runtime.InteropServices;

public class BenchroomHotkey : Form {
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mods, uint vk);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hWnd, int id);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  delegate bool EnumProc(IntPtr hWnd, IntPtr p);

  const int WM_HOTKEY = 0x0312;
  const uint SWP_NOMOVE = 0x2, SWP_NOSIZE = 0x1, SWP_SHOWWINDOW = 0x40;
  static readonly IntPtr TOP = new IntPtr(-1), NOTOP = new IntPtr(-2);
  uint mods, vk;

  public BenchroomHotkey(uint mods, uint vk) {
    this.mods = mods; this.vk = vk;
    ShowInTaskbar = false; FormBorderStyle = FormBorderStyle.None; Opacity = 0; Width = 0; Height = 0;
  }

  // Never shown, but the window handle must exist to receive WM_HOTKEY.
  protected override void SetVisibleCore(bool value) {
    if (!IsHandleCreated) CreateHandle();
    base.SetVisibleCore(false);
  }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    if (RegisterHotKey(Handle, 1, mods | 0x4000, vk)) Out("ready");
    else Out("error That hotkey is already taken by another app. Pick another in Settings > Quick chat.");
    var t = new Thread(ReadCommands); t.IsBackground = true; t.Start();
  }

  protected override void WndProc(ref Message m) {
    if (m.Msg == WM_HOTKEY) Out("hotkey");
    base.WndProc(ref m);
  }

  static void Out(string s) { Console.Out.WriteLine(s); Console.Out.Flush(); }

  void ReadCommands() {
    string line;
    while ((line = Console.In.ReadLine()) != null) {
      int sp = line.IndexOf(' ');
      if (sp < 0) continue;
      string cmd = line.Substring(0, sp), title = line.Substring(sp + 1);
      // The window may still be opening: look for it for up to 5 seconds.
      for (int i = 0; i < 25; i++) {
        IntPtr h = Find(title);
        if (h != IntPtr.Zero) { Apply(cmd, h); break; }
        Thread.Sleep(200);
      }
    }
    try { BeginInvoke(new Action(() => { UnregisterHotKey(Handle, 1); Application.Exit(); })); } catch { Environment.Exit(0); }
  }

  static void Apply(string cmd, IntPtr h) {
    if (cmd == "topmost") SetWindowPos(h, TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
    else if (cmd == "notopmost") SetWindowPos(h, NOTOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
    else if (cmd == "focus") { if (IsIconic(h)) ShowWindow(h, 9); SetForegroundWindow(h); }
  }

  static IntPtr Find(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, p) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      if (sb.ToString().StartsWith(title)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@

# "Ctrl+Alt+Space" → modifier flags + virtual key
$mods = 0; $key = $null
foreach ($part in $Hotkey.Split('+') | ForEach-Object { $_.Trim() }) {
  switch -Regex ($part) {
    '^(ctrl|control)$' { $mods = $mods -bor 2; continue }
    '^alt$'            { $mods = $mods -bor 1; continue }
    '^shift$'          { $mods = $mods -bor 4; continue }
    '^(win|meta)$'     { $mods = $mods -bor 8; continue }
    default            { $key = $part }
  }
}
try { $vk = [uint32][System.Windows.Forms.Keys]::Parse([System.Windows.Forms.Keys], $key, $true) }
catch { [Console]::Out.WriteLine("error Can't read the hotkey '$Hotkey'."); exit 1 }

[System.Windows.Forms.Application]::Run((New-Object BenchroomHotkey([uint32]$mods, $vk)))
