import { HARD_LIMITS, type Candidate } from "./types";

export function selectBest(candidates: Candidate[]): Candidate | null {
  const eligible = candidates.filter((c) => c.gates_passed);
  if (eligible.length === 0) return null;
  eligible.sort((a, b) => {
    if (Math.abs(a.score - b.score) > 1e-9) return b.score - a.score;
    if (a.strategy === "S3_dual_perp" && b.strategy !== "S3_dual_perp") return -1;
    if (b.strategy === "S3_dual_perp" && a.strategy !== "S3_dual_perp") return 1;
    return 0;
  });
  return eligible[0]!;
}

export function shouldSwitch(current: Candidate, next: Candidate): boolean {
  return next.score > current.score * HARD_LIMITS.HYSTERESIS_MULTIPLIER;
}

export function meetsEntryThreshold(c: Candidate): boolean {
  return c.score >= HARD_LIMITS.MIN_SCORE && c.expected_apr_net >= HARD_LIMITS.MIN_EV_APR;
}
