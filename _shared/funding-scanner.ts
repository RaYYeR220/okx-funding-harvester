import { ALLOWED_PAIRS, type FundingSnapshot, type SpotMarket, type Candidate, type Pair, type Strategy } from "./types";

export interface CandidateInputs {
  pair: Pair;
  strategy: Strategy;
  hlPerp: FundingSnapshot;
  gmxPerp: FundingSnapshot;
  hlSpotAvailable: boolean;
  gmxSpotAvailable: boolean;
  hlSpotVolume: number;
  gmxSpotVolume: number;
  costs_apr: number;
  basis_sigma: number;
}

export function computeCandidate(i: CandidateInputs): Candidate {
  const hoursPerYear = 24 * 365;
  let gross: number;
  let legs: Candidate["legs"];
  let spotPass: boolean;
  let risk_proxy: number;

  if (i.strategy === "S1_cnc_hl") {
    gross = i.hlPerp.funding_rate_per_hour * hoursPerYear;
    legs = [
      { venue: "hyperliquid", side: "long", funding_apr: 0 },
      { venue: "hyperliquid", side: "short", funding_apr: i.hlPerp.funding_apr_estimate },
    ];
    spotPass = i.hlSpotAvailable;
    risk_proxy = Math.abs(i.hlPerp.funding_apr_estimate) * 0.5 + 0.01;
  } else if (i.strategy === "S2_cnc_gmx") {
    gross = i.gmxPerp.funding_rate_per_hour * hoursPerYear;
    legs = [
      { venue: "gmx", side: "long", funding_apr: 0 },
      { venue: "gmx", side: "short", funding_apr: i.gmxPerp.funding_apr_estimate },
    ];
    spotPass = i.gmxSpotAvailable;
    risk_proxy = Math.abs(i.gmxPerp.funding_apr_estimate) * 0.5 + 0.01;
  } else {
    // S3_dual_perp: go long the venue with lower (more negative) funding, short the higher
    const longVenue = i.hlPerp.funding_rate_per_hour < i.gmxPerp.funding_rate_per_hour ? "hyperliquid" : "gmx";
    const shortVenue = longVenue === "hyperliquid" ? "gmx" : "hyperliquid";
    const longFunding = longVenue === "hyperliquid" ? i.hlPerp.funding_apr_estimate : i.gmxPerp.funding_apr_estimate;
    const shortFunding = shortVenue === "hyperliquid" ? i.hlPerp.funding_apr_estimate : i.gmxPerp.funding_apr_estimate;
    gross = shortFunding - longFunding;
    legs = [
      { venue: longVenue, side: "long", funding_apr: longFunding },
      { venue: shortVenue, side: "short", funding_apr: shortFunding },
    ];
    spotPass = true;
    risk_proxy = Math.sqrt(
      Math.pow(Math.abs(i.hlPerp.funding_apr_estimate) * 0.5, 2) +
      Math.pow(Math.abs(i.gmxPerp.funding_apr_estimate) * 0.5, 2) +
      Math.pow(i.basis_sigma, 2),
    ) + 0.01;
  }

  const net = gross - i.costs_apr;
  const score = net / risk_proxy;

  const gate_details: Record<string, { pass: boolean; detail: string }> = {
    spot_available: {
      pass: spotPass,
      detail: spotPass ? "spot market available" : "spot market not available for this strategy",
    },
  };

  return {
    pair: i.pair,
    strategy: i.strategy,
    legs,
    expected_apr_gross: gross,
    expected_costs_apr: i.costs_apr,
    expected_apr_net: net,
    risk_proxy,
    score,
    gates_passed: spotPass,
    gate_details,
  };
}

export interface ScanInputs {
  pairs?: readonly Pair[];
  perpSnapshots: FundingSnapshot[];
  spotMarkets: SpotMarket[];
  costs_apr_default: number;
  basis_sigma_default: number;
}

export interface ScanResult {
  ts: string;
  candidates: Candidate[];
}

export function scanAll(i: ScanInputs): ScanResult {
  const pairs = i.pairs ?? ALLOWED_PAIRS;
  const out: Candidate[] = [];

  for (const pair of pairs) {
    const hlPerp = i.perpSnapshots.find((s) => s.venue === "hyperliquid" && s.pair === pair);
    const gmxPerp = i.perpSnapshots.find((s) => s.venue === "gmx" && s.pair === pair);
    if (!hlPerp || !gmxPerp) continue;

    const hlSpot = i.spotMarkets.find((s) => s.venue === "hyperliquid" && s.pair === pair);
    const gmxSpot = i.spotMarkets.find((s) => s.venue === "arbitrum" && s.pair === pair);

    const common = {
      pair,
      hlPerp,
      gmxPerp,
      hlSpotAvailable: hlSpot?.available ?? false,
      gmxSpotAvailable: gmxSpot?.available ?? false,
      hlSpotVolume: hlSpot?.volume_24h_usd ?? 0,
      gmxSpotVolume: gmxSpot?.volume_24h_usd ?? 0,
      costs_apr: i.costs_apr_default,
      basis_sigma: i.basis_sigma_default,
    };

    out.push(computeCandidate({ ...common, strategy: "S1_cnc_hl" }));
    out.push(computeCandidate({ ...common, strategy: "S2_cnc_gmx" }));
    out.push(computeCandidate({ ...common, strategy: "S3_dual_perp" }));
  }

  return { ts: new Date().toISOString(), candidates: out };
}
