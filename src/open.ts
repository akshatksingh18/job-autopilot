// Starting by double-click: is the app already running at this address, and open it in the browser.
import { spawn } from "node:child_process";

/** The system's own "open this address" command, without a shell. */
export function openCommand(url: string, platform: NodeJS.Platform = process.platform): { command: string; args: string[] } {
  if (platform === "win32") return { command: "rundll32", args: ["url.dll,FileProtocolHandler", url] };
  return { command: platform === "darwin" ? "open" : "xdg-open", args: [url] };
}

export function openBrowser(url: string): void {
  const { command, args } = openCommand(url);
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.on("error", () => console.log(`Open ${url} in your browser.`));
  child.unref();
}

/** What answers at the address: this app, something else, or nothing. */
export async function whatRuns(base: string): Promise<"app" | "other" | "nothing"> {
  try {
    const res = await fetch(new URL("/call", base), { redirect: "manual", signal: AbortSignal.timeout(5000) });
    return res.ok && /<title>[^<]*Job Autopilot<\/title>/.test(await res.text()) ? "app" : "other";
  } catch (e) {
    return (e as Error).name === "TimeoutError" ? "other" : "nothing";
  }
}
