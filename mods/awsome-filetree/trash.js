// Move a path to the system's Trash / Recycle Bin. This file is a byte-identical copy in
// mods/awsome-filetree and mods/awsome-changes (checked by scripts/ui-check.py). No imports: it only
// builds the command; the caller runs it with exec.

// Quotes a value for a PowerShell single-quoted string. The four curly single quotes are
// PowerShell quote characters too, so each one is doubled like the straight quote.
const psQuote = (s) => "'" + String(s).replace(/['‘’‚‛]/g, "$&$&") + "'";

const JXA_TRASH = `ObjC.import('Foundation');
function run(argv) {
  const path = argv[0];
  const fm = $.NSFileManager.defaultManager;
  if (!fm.fileExistsAtPath(path)) throw new Error('No such file or folder');
  const ok = fm.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(path), null, Ref());
  if (!ok) throw new Error('Could not move to the Trash');
}`;

const powershell = (script) => ({ program: "powershell", args: ["-NoProfile", "-NonInteractive", "-Command", script] });

// Windows: the shell's Recycle Bin through .NET. Two guards keep it from ever deleting for good
// (verified on a real machine 2026-11-27; file, folder and a name with a curly quote all landed
// in the bin): only a fixed local drive (no network share, no USB stick, which have no bin), and
// 'AllDialogs', so if the bin cannot take the item Windows asks instead of deleting silently
// ('OnlyErrorDialogs' sets FOF_NOCONFIRMATION and does not ask). Exit 1 and a message otherwise.
const psTrash = (abs) => {
  const q = psQuote(abs);
  const FS = "[Microsoft.VisualBasic.FileIO.FileSystem]";
  return powershell(
    `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName Microsoft.VisualBasic; $p = [System.IO.Path]::GetFullPath(${q}); ` +
      `$r = [System.IO.Path]::GetPathRoot($p); if ($r.Length -lt 2 -or $r[1] -ne ':' -or [System.IO.DriveInfo]::new($r).DriveType -ne 'Fixed') { throw 'Not on a local drive, so it has no Recycle Bin' }; ` +
      `if (Test-Path -LiteralPath $p -PathType Container) { ${FS}::DeleteDirectory($p, 'AllDialogs', 'SendToRecycleBin') } else { ${FS}::DeleteFile($p, 'AllDialogs', 'SendToRecycleBin') }`,
  );
};

// Move to the system's Trash. Never rm: a failure leaves the item where it is.
export function trashPlan(platform, abs) {
  if (platform === "windows") return psTrash(abs);
  if (platform === "macos") return { program: "osascript", args: ["-l", "JavaScript", "-e", JXA_TRASH, abs] };
  return { program: "gio", args: ["trash", "--", abs] };
}
