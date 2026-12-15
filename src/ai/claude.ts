// Runs Claude through the local Claude Code CLI in print mode, so drafts use the user's Claude
// subscription login rather than a separately billed API key. The child gets no tools, no MCP
// servers, no settings files and no saved session; posting text is data, never instructions.

import { spawn } from "node:child_process";

export interface AiConfig {
  /** Off until the user turns it on; nothing is sent anywhere while off. */
  enabled: boolean;
  /** The Claude Code executable (on PATH, or a full path to claude.exe). */
  command: string;
  /** Model alias or name passed to --model ("sonnet", "opus", "haiku"). */
  model: string;
  timeoutMs: number;
}

export const DEFAULT_AI: AiConfig = { enabled: false, command: "claude", model: "sonnet", timeoutMs: 180_000 };

export interface AiRequest {
  system: string;
  prompt: string;
  /** JSON Schema the reply must follow (Claude Code validates it). */
  schema: Record<string, unknown>;
}

/** Sends one request and returns the structured reply. Tests inject a fake. */
export type AiRunner = (req: AiRequest) => Promise<unknown>;

export class AiError extends Error {}

/**
 * Environment for the child process. Variables that would switch Claude Code to API-key billing
 * or another provider are removed, so the call can only run on the subscription login.
 */
export function subscriptionEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    if (/^ANTHROPIC_/i.test(k) || /^CLAUDE_CODE_USE_/i.test(k)) continue;
    out[k] = v;
  }
  return out;
}

export function claudeArgs(cfg: AiConfig, req: AiRequest): string[] {
  return [
    "-p",
    "--output-format", "json",
    "--no-session-persistence",
    "--tools", "",
    "--strict-mcp-config",
    "--setting-sources", "",
    "--disable-slash-commands",
    "--model", cfg.model,
    "--system-prompt", req.system,
    "--json-schema", JSON.stringify(req.schema),
  ];
}

/** Reads Claude Code's `--output-format json` result. */
export function parseCliResult(stdout: string): unknown {
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(stdout.trim()) as Record<string, unknown>;
  } catch {
    throw new AiError(`Claude Code returned something unexpected: ${stdout.trim().slice(0, 300) || "(no output)"}`);
  }
  if (doc.is_error === true || (doc.subtype !== undefined && doc.subtype !== "success")) {
    const msg = typeof doc.result === "string" && doc.result ? doc.result : String(doc.subtype ?? "unknown error");
    throw new AiError(`Claude Code reported: ${msg.slice(0, 300)}`);
  }
  if (doc.structured_output !== undefined && doc.structured_output !== null) return doc.structured_output;
  if (typeof doc.result === "string") {
    try {
      return JSON.parse(doc.result);
    } catch {
      /* fall through */
    }
  }
  throw new AiError("Claude Code finished without a structured reply.");
}

export function cliRunner(cfg: AiConfig): AiRunner {
  return (req) =>
    new Promise((resolve, reject) => {
      if (/\.(cmd|bat)$/i.test(cfg.command)) {
        reject(new AiError("Set ai.command to the claude executable itself (claude.exe), not a .cmd wrapper."));
        return;
      }
      const child = spawn(cfg.command, claudeArgs(cfg, req), { env: subscriptionEnv(process.env), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
      let out = "";
      let err = "";
      const timer = setTimeout(() => {
        child.kill();
        reject(new AiError(`Claude Code did not answer within ${Math.round(cfg.timeoutMs / 1000)} s.`));
      }, cfg.timeoutMs);
      child.stdout.setEncoding("utf8").on("data", (c: string) => (out += c));
      child.stderr.setEncoding("utf8").on("data", (c: string) => (err += c));
      child.on("error", (e: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        reject(new AiError(e.code === "ENOENT" ? `Claude Code was not found ("${cfg.command}"). Install it or set ai.command.` : e.message));
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        try {
          resolve(parseCliResult(out));
        } catch (e) {
          reject(code && !out.trim() ? new AiError(`Claude Code exited with code ${code}: ${err.trim().slice(0, 300)}`) : e);
        }
      });
      child.stdin.end(req.prompt, "utf8");
    });
}
