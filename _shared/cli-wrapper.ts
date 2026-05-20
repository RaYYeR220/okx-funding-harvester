import { type ZodSchema } from "zod";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Result } from "./types";
import { ok, err } from "./types";

const execFileP = promisify(execFile);

export interface CliResult {
  stdout: string;
  stderr: string;
  code: number;
}

export type CliExecutor = (cmd: string) => Promise<CliResult>;

export interface SafeCliOptions {
  exec?: CliExecutor;
  maxRetries?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
}

const defaultExec: CliExecutor = async (cmd) => {
  const [bin, ...args] = cmd.split(" ");
  try {
    const { stdout, stderr } = await execFileP(bin!, args, { maxBuffer: 10 * 1024 * 1024 });
    return { stdout, stderr, code: 0 };
  } catch (e: unknown) {
    const errObj = e as { stdout?: string; stderr?: string; code?: number };
    return {
      stdout: errObj.stdout ?? "",
      stderr: errObj.stderr ?? String(e),
      code: errObj.code ?? 1,
    };
  }
};

export async function safeCli<T>(
  cmd: string,
  schema: ZodSchema<T>,
  opts: SafeCliOptions = {},
): Promise<Result<T>> {
  const exec = opts.exec ?? defaultExec;
  const maxRetries = opts.maxRetries ?? 1;
  const retryDelay = opts.retryDelayMs ?? 500;

  let lastError: Error = new Error("no attempt made");

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await exec(cmd);
      if (result.code !== 0) {
        return err(new Error(`cli exit ${result.code}: ${result.stderr}`));
      }
      const parsed = schema.safeParse(JSON.parse(result.stdout));
      if (!parsed.success) {
        return err(new Error(`schema validation failed: ${parsed.error.message}`));
      }
      return ok(parsed.data);
    } catch (e) {
      lastError = e instanceof Error ? e : new Error(String(e));
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, retryDelay * Math.pow(2, attempt - 1)));
      }
    }
  }
  return err(lastError);
}
