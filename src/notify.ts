// Desktop notifications for new matches, with no dependencies: a Windows toast through Windows
// PowerShell, `osascript` on macOS and `notify-send` on Linux. Text travels in environment
// variables or as separate arguments, never inside a command string, so job titles cannot inject.

import { spawn } from "node:child_process";
import type { JobRecord } from "./core/types.ts";

export interface Notice {
  title: string;
  body: string;
  /** Opened when the notification is clicked (Windows only). */
  url?: string | undefined;
}

export type Notifier = (n: Notice) => Promise<void>;

/** One notice for a batch of new matches; undefined when there are none. */
export function matchNotice(matches: Pick<JobRecord, "title" | "company" | "score">[], url?: string): Notice | undefined {
  if (!matches.length) return undefined;
  const top = matches.slice(0, 3).map((j) => `${j.score?.total ?? "–"} · ${j.title} — ${j.company}`);
  const more = matches.length > 3 ? `\n+${matches.length - 3} more` : "";
  return { title: `${matches.length} new job match${matches.length === 1 ? "" : "es"}`, body: top.join("\n") + more, url };
}

// Loads the WinRT toast types, builds the XML with every value escaped, and shows it under
// PowerShell's registered app id (toasts need a registered AppUserModelID).
const TOAST_SCRIPT = `$ErrorActionPreference = 'Stop'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null
$e = { param($s) [System.Security.SecurityElement]::Escape([string]$s) }
$launch = ''
if ($env:JAP_NOTIFY_URL) { $launch = " activationType='protocol' launch='" + (& $e $env:JAP_NOTIFY_URL) + "'" }
$lines = ($env:JAP_NOTIFY_BODY -split "\`n" | ForEach-Object { '<text>' + (& $e $_) + '</text>' }) -join ''
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast$launch><visual><binding template='ToastGeneric'><text>" + (& $e $env:JAP_NOTIFY_TITLE) + "</text>$lines</binding></visual></toast>")
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($xml))`;

export interface NotifyCommand {
  command: string;
  args: string[];
  env: Record<string, string>;
}

/** The process that shows a notice on this platform, or undefined where none is supported. */
export function notifyCommand(n: Notice, platform: NodeJS.Platform = process.platform): NotifyCommand | undefined {
  // Toasts show a title and two short lines; keep the body readable on every platform.
  const body = n.body.split("\n").slice(0, 4).join("\n").slice(0, 400);
  if (platform === "win32") {
    return {
      command: "powershell.exe",
      args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(TOAST_SCRIPT, "utf16le").toString("base64")],
      env: { JAP_NOTIFY_TITLE: n.title.slice(0, 120), JAP_NOTIFY_BODY: body, JAP_NOTIFY_URL: n.url && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(n.url) ? n.url : "" },
    };
  }
  if (platform === "darwin") {
    return { command: "osascript", args: ["-e", "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run", n.title, body], env: {} };
  }
  if (platform === "linux") return { command: "notify-send", args: ["--app-name=Job Autopilot", "--", n.title, body], env: {} };
  return undefined;
}

/** Shows a notice; resolves when shown, rejects with a short reason when the platform refuses. */
export const desktopNotifier: Notifier = (n) =>
  new Promise((resolve, reject) => {
    const cmd = notifyCommand(n);
    if (!cmd) return reject(new Error(`desktop notifications are not supported on ${process.platform}`));
    const child = spawn(cmd.command, cmd.args, { env: { ...process.env, ...cmd.env }, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (d: Buffer) => (err += d.toString()));
    const timer = setTimeout(() => child.kill(), 20_000);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(err.trim().split("\n")[0] || `exit ${code}`));
    });
  });
