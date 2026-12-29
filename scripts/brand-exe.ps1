# Makes Benchroom.exe from Electron's electron.exe: the same program, with our icon and name in its resources, so
# Windows (taskbar, Task Manager, Start, "Open with") says Benchroom, not Electron. Only Windows' own UpdateResource
# is used; nothing is downloaded. By default it writes node_modules\electron\dist\Benchroom.exe next to electron.exe,
# and does nothing while that copy is up to date. scripts/pack-win.js passes -Source and -Dest.
# Plain ASCII only: Windows PowerShell 5.1 reads a script without a byte order mark as ANSI.
param([string]$Source, [string]$Dest, [switch]$Force)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Source) { $Source = Join-Path $root 'node_modules\electron\dist\electron.exe' }
if (-not $Dest) { $Dest = Join-Path (Split-Path -Parent $Source) 'Benchroom.exe' }
$icon = Join-Path $root 'electron\icon.ico'
if (-not (Test-Path $Source)) {
  if (Test-Path $Dest) { exit 0 }
  throw "Electron is not installed: $Source (run npm install)"
}
if (-not $Force -and $Source -ne $Dest -and (Test-Path $Dest)) {
  $made = (Get-Item $Dest).LastWriteTimeUtc
  $inputs = @($Source, $icon, $PSCommandPath, (Join-Path $root 'package.json'))
  if (-not ($inputs | Where-Object { (Get-Item $_).LastWriteTimeUtc -gt $made })) { exit 0 }
}
$version = (Get-Content -Raw (Join-Path $root 'package.json') | ConvertFrom-Json).version

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class BrandExe {
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr LoadLibraryEx(string file, IntPtr h, uint flags);
  [DllImport("kernel32")] static extern bool FreeLibrary(IntPtr h);
  delegate bool NameProc(IntPtr module, IntPtr type, IntPtr name, IntPtr param);
  delegate bool LangProc(IntPtr module, IntPtr type, IntPtr name, ushort lang, IntPtr param);
  [DllImport("kernel32", EntryPoint = "EnumResourceNamesW")] static extern bool EnumResourceNames(IntPtr module, IntPtr type, NameProc proc, IntPtr param);
  [DllImport("kernel32", EntryPoint = "EnumResourceLanguagesW")] static extern bool EnumResourceLanguages(IntPtr module, IntPtr type, IntPtr name, LangProc proc, IntPtr param);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr BeginUpdateResource(string file, bool deleteExisting);
  [DllImport("kernel32", EntryPoint = "UpdateResourceW", SetLastError = true)] static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, int size);
  [DllImport("kernel32", SetLastError = true)] static extern bool EndUpdateResource(IntPtr h, bool discard);

  const int RT_ICON = 3, RT_GROUP_ICON = 14, RT_VERSION = 16;

  class Res { public int Id; public string Name; public ushort Lang; }

  static List<Res> Find(IntPtr module, int type) {
    var found = new List<Res>();
    EnumResourceNames(module, (IntPtr)type, (m, t, name, p) => {
      long n = name.ToInt64();
      var id = (n >> 16) == 0 ? (int)n : 0;
      var text = (n >> 16) == 0 ? null : Marshal.PtrToStringUni(name);
      EnumResourceLanguages(m, t, name, (m2, t2, n2, lang, p2) => { found.Add(new Res { Id = id, Name = text, Lang = lang }); return true; }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return found;
  }

  static void Put(IntPtr h, int type, Res r, byte[] data) {
    IntPtr name = r.Name == null ? (IntPtr)r.Id : Marshal.StringToHGlobalUni(r.Name);
    try {
      if (!UpdateResource(h, (IntPtr)type, name, r.Lang, data, data == null ? 0 : data.Length)) throw new Win32Exception();
    } finally { if (r.Name != null) Marshal.FreeHGlobal(name); }
  }

  public static void Run(string exe, string ico, string version, string copyright) {
    IntPtr module = LoadLibraryEx(exe, IntPtr.Zero, 0x22); // as data: nothing in it runs
    if (module == IntPtr.Zero) throw new Win32Exception();
    List<Res> groups, icons, versions;
    try { groups = Find(module, RT_GROUP_ICON); icons = Find(module, RT_ICON); versions = Find(module, RT_VERSION); }
    finally { FreeLibrary(module); }
    if (groups.Count == 0) groups.Add(new Res { Id = 1, Lang = 1033 });
    if (versions.Count == 0) versions.Add(new Res { Id = 1, Lang = 1033 });

    // An .ico is a directory and pictures; in a program each picture is a resource of its own and the directory names them.
    var file = File.ReadAllBytes(ico);
    int count = BitConverter.ToUInt16(file, 4);
    var group = new MemoryStream();
    var w = new BinaryWriter(group);
    w.Write((ushort)0); w.Write((ushort)1); w.Write((ushort)count);
    var pictures = new List<byte[]>();
    for (int i = 0; i < count; i++) {
      int e = 6 + 16 * i;
      var data = new byte[BitConverter.ToInt32(file, e + 8)];
      Array.Copy(file, BitConverter.ToInt32(file, e + 12), data, 0, data.Length);
      pictures.Add(data);
      w.Write(file, e, 12); w.Write((ushort)(i + 1));
    }

    IntPtr h = BeginUpdateResource(exe, false);
    if (h == IntPtr.Zero) throw new Win32Exception();
    bool done = false;
    try {
      foreach (var old in icons) Put(h, RT_ICON, old, null);
      foreach (var g in groups) {
        for (int i = 0; i < count; i++) Put(h, RT_ICON, new Res { Id = i + 1, Lang = g.Lang }, pictures[i]);
        Put(h, RT_GROUP_ICON, g, group.ToArray());
      }
      foreach (var v in versions) Put(h, RT_VERSION, v, VersionInfo(version, copyright));
      done = true;
    } finally {
      if (!EndUpdateResource(h, !done) && done) throw new Win32Exception();
    }
  }

  // One block of VS_VERSIONINFO: length, value length, kind (1 text), key, value, children; each part on 4 bytes.
  static byte[] Block(string key, byte[] value, int valueLength, int kind, params byte[][] children) {
    var s = new MemoryStream();
    var w = new BinaryWriter(s);
    w.Write((ushort)0); w.Write((ushort)valueLength); w.Write((ushort)kind);
    w.Write(Encoding.Unicode.GetBytes(key + "\0"));
    Pad(s);
    if (value != null) w.Write(value);
    foreach (var child in children) { Pad(s); w.Write(child); }
    s.Position = 0; w.Write((ushort)s.Length);
    return s.ToArray();
  }
  static void Pad(MemoryStream s) { while (s.Length % 4 != 0) s.WriteByte(0); }
  static byte[] Text(string key, string value) { return Block(key, Encoding.Unicode.GetBytes(value + "\0"), value.Length + 1, 1); }

  static byte[] VersionInfo(string version, string copyright) {
    var v = new Version(version.Split('-')[0]);
    uint high = (uint)((v.Major << 16) | v.Minor), low = (uint)(Math.Max(v.Build, 0) << 16);
    var fixedInfo = new MemoryStream();
    var w = new BinaryWriter(fixedInfo);
    foreach (uint x in new uint[] { 0xFEEF04BD, 0x10000, high, low, high, low, 0x3F, 0, 0x40004, 1, 0, 0, 0 }) w.Write(x);
    return Block("VS_VERSION_INFO", fixedInfo.ToArray(), 52, 0,
      Block("StringFileInfo", null, 0, 1, Block("040904B0", null, 0, 1,
        Text("CompanyName", "Benchroom"), Text("FileDescription", "Benchroom"), Text("FileVersion", version),
        Text("InternalName", "Benchroom"), Text("LegalCopyright", copyright), Text("OriginalFilename", "Benchroom.exe"),
        Text("ProductName", "Benchroom"), Text("ProductVersion", version))),
      Block("VarFileInfo", null, 0, 1, Block("Translation", new byte[] { 0x09, 0x04, 0xB0, 0x04 }, 4, 0)));
  }
}
'@

$copyright = (Get-Item $Source).VersionInfo.LegalCopyright
if (-not $copyright) { $copyright = 'Electron: Copyright (c) GitHub, Inc.' }
$tmp = "$Dest.tmp.exe"
try {
  # a virus scanner can hold a fresh copy for a moment: try again
  for ($try = 1; ; $try++) {
    try {
      Copy-Item -LiteralPath $Source -Destination $tmp -Force
      (Get-Item $tmp).IsReadOnly = $false
      [BrandExe]::Run($tmp, $icon, $version, $copyright)
      break
    } catch { if ($try -ge 4) { throw }; Start-Sleep -Milliseconds 700 }
  }
  (Get-Item $tmp).LastWriteTime = Get-Date
  try { Move-Item -LiteralPath $tmp -Destination $Dest -Force }
  catch { if (-not (Test-Path $Dest)) { throw }; Write-Host 'Benchroom.exe is running; it is renewed next time.' }
} finally {
  if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
}
