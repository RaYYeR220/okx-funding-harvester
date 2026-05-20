import { readFileSync, writeFileSync, existsSync, mkdirSync, openSync, closeSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";
import type { ActivePosition, LogEvent } from "./types";

export interface StateShape {
  armed: boolean;
  active_position: ActivePosition | null;
  history: LogEvent[];
  last_close_at: string | null;
}

const DEFAULT_STATE: StateShape = {
  armed: true,
  active_position: null,
  history: [],
  last_close_at: null,
};

const MAX_HISTORY = 100;

export class StateStore {
  private lockFd: number | null = null;

  constructor(private readonly path: string) {
    const dir = dirname(path);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    if (!existsSync(path)) writeFileSync(path, JSON.stringify(DEFAULT_STATE, null, 2));
  }

  read(): StateShape {
    return JSON.parse(readFileSync(this.path, "utf8"));
  }

  private write(state: StateShape): void {
    writeFileSync(this.path, JSON.stringify(state, null, 2));
  }

  acquireLock(): boolean {
    const lockPath = this.path + ".lock";
    try {
      this.lockFd = openSync(lockPath, "wx");
      return true;
    } catch {
      return false;
    }
  }

  releaseLock(): void {
    if (this.lockFd !== null) {
      closeSync(this.lockFd);
      this.lockFd = null;
      const lockPath = this.path + ".lock";
      if (existsSync(lockPath)) unlinkSync(lockPath);
    }
  }

  setActivePosition(p: ActivePosition | null): void {
    const s = this.read();
    s.active_position = p;
    this.write(s);
  }

  appendEvent(e: LogEvent): void {
    const s = this.read();
    s.history.push(e);
    if (s.history.length > MAX_HISTORY) s.history = s.history.slice(-MAX_HISTORY);
    this.write(s);
  }

  disarm(): void { const s = this.read(); s.armed = false; this.write(s); }
  arm(): void { const s = this.read(); s.armed = true; this.write(s); }
  markClosed(ts: string): void { const s = this.read(); s.last_close_at = ts; s.active_position = null; this.write(s); }
}
