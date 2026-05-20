import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StateStore } from "../_shared/state";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ofh-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("StateStore", () => {
  it("initializes with default armed=true and no active position", () => {
    const s = new StateStore(join(dir, "state.json"));
    const state = s.read();
    expect(state.armed).toBe(true);
    expect(state.active_position).toBeNull();
    expect(state.history).toEqual([]);
  });

  it("acquires lock, blocks second acquire, releases on close", () => {
    const a = new StateStore(join(dir, "state.json"));
    const b = new StateStore(join(dir, "state.json"));
    expect(a.acquireLock()).toBe(true);
    expect(b.acquireLock()).toBe(false);
    a.releaseLock();
    expect(b.acquireLock()).toBe(true);
  });

  it("persists active position across reads", () => {
    const path = join(dir, "state.json");
    const a = new StateStore(path);
    a.setActivePosition({ id: "abc", pair: "ETH", strategy: "S1_cnc_hl", opened_at: "2026-05-19T12:00:00Z", legs: [], expected_apr_at_open: 0.2, target_apr: 0.12, target_horizon_hours: 336 });
    const b = new StateStore(path);
    expect(b.read().active_position?.id).toBe("abc");
  });

  it("appends log events with cap at 100", () => {
    const s = new StateStore(join(dir, "state.json"));
    for (let i = 0; i < 105; i++) s.appendEvent({ ts: "2026-05-19T12:00:00Z", event: "test", decision: "x", inputs: { i }, reasoning: "" });
    expect(s.read().history.length).toBe(100);
    expect((s.read().history[99]!.inputs as { i: number }).i).toBe(104);
  });

  it("disarms and arms", () => {
    const s = new StateStore(join(dir, "state.json"));
    s.disarm();
    expect(s.read().armed).toBe(false);
    s.arm();
    expect(s.read().armed).toBe(true);
  });
});
