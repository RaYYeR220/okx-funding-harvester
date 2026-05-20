import { describe, it, expect, vi } from "vitest";
import { z } from "zod";
import { safeCli, type CliExecutor } from "../_shared/cli-wrapper";

const TestSchema = z.object({ value: z.number() });

describe("safeCli", () => {
  it("returns parsed result on success", async () => {
    const exec: CliExecutor = vi.fn().mockResolvedValue({ stdout: '{"value": 42}', stderr: "", code: 0 });
    const r = await safeCli("test cmd", TestSchema, { exec, maxRetries: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual({ value: 42 });
  });

  it("retries transient failures and succeeds", async () => {
    const exec = vi.fn()
      .mockRejectedValueOnce(new Error("ETIMEDOUT"))
      .mockResolvedValueOnce({ stdout: '{"value": 7}', stderr: "", code: 0 });
    const r = await safeCli("test", TestSchema, { exec, maxRetries: 3, retryDelayMs: 1 });
    expect(r.ok).toBe(true);
    expect(exec).toHaveBeenCalledTimes(2);
  });

  it("does NOT retry when retry=false (write op)", async () => {
    const exec = vi.fn().mockRejectedValue(new Error("boom"));
    const r = await safeCli("test", TestSchema, { exec, maxRetries: 1, retryDelayMs: 1 });
    expect(r.ok).toBe(false);
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it("fails on schema mismatch without retry", async () => {
    const exec = vi.fn().mockResolvedValue({ stdout: '{"wrong": "shape"}', stderr: "", code: 0 });
    const r = await safeCli("test", TestSchema, { exec, maxRetries: 3, retryDelayMs: 1 });
    expect(r.ok).toBe(false);
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it("fails on non-zero exit code", async () => {
    const exec = vi.fn().mockResolvedValue({ stdout: "", stderr: "err", code: 1 });
    const r = await safeCli("test", TestSchema, { exec, maxRetries: 1 });
    expect(r.ok).toBe(false);
  });
});
