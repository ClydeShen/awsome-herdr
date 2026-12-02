export const psQuote = (s) => "'" + String(s).replace(/['‘’‚‛]/g, "$&$&") + "'";

const JXA_TRASH = `ObjC.import('Foundation');
function run(argv) {
  const path = argv[0];
  const fm = $.NSFileManager.defaultManager;
  if (!fm.fileExistsAtPath(path)) throw new Error('No such file or folder');
  const ok = fm.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(path), null, Ref());
  if (!ok) throw new Error('Could not move to the Trash');
}`;

const powershell = (script) => ({ program: "powershell", args: ["-NoProfile", "-NonInteractive", "-Command", script] });

const psTrash = (abs) => {
  const q = psQuote(abs);
  const FS = "[Microsoft.VisualBasic.FileIO.FileSystem]";
  return powershell(
    `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName Microsoft.VisualBasic; $p = [System.IO.Path]::GetFullPath(${q}); ` +
      `$r = [System.IO.Path]::GetPathRoot($p); if ($r.Length -lt 2 -or $r[1] -ne ':' -or [System.IO.DriveInfo]::new($r).DriveType -ne 'Fixed') { throw 'Not on a local drive, so it has no Recycle Bin' }; ` +
      `if (Test-Path -LiteralPath $p -PathType Container) { ${FS}::DeleteDirectory($p, 'AllDialogs', 'SendToRecycleBin') } else { ${FS}::DeleteFile($p, 'AllDialogs', 'SendToRecycleBin') }`,
  );
};

export function trashPlan(platform, abs) {
  if (platform === "windows") return psTrash(abs);
  if (platform === "macos") return { program: "osascript", args: ["-l", "JavaScript", "-e", JXA_TRASH, abs] };
  return { program: "gio", args: ["trash", "--", abs] };
}
