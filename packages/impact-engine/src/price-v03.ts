// Price v0.3 (owner, 2026-12-26): an action may have its own reference price per physical unit, taken from outside
// sources. Until an action has one, its points keep the v0.2 rate of $1. Points themselves do not change.
//
//   price (USD) = Σ reference value × P × E                  split across editions
//
// P and E are those of v0.2. Costs still raise the price by at most 50% and are never added as dollars. Reference
// prices of different actions come from different sources and do not compare the actions with each other.
//
// Two models: "reference" (26 December: waste has its price, the rest $1 a point) and "units" (every kind of work has its
// own price per unit, reference.ts; nothing is paid per point). Older models stay: impacts listed with one keep it, and
// PRICE_MODEL_NOW set back is the rollback.

import type { ExtractedActionV02, ImpactContextV02, IVResultV02, SourcedValue } from "./types-v02.ts";
import type { ProofLevel } from "./proof.ts";
import type { CostDeclaration } from "./cost-v02.ts";
import { ACTION_WEIGHTS_V02, DOMAIN_K } from "./tables-v02.ts";
import { referenceValue, type PriceNote, type ReferenceLine } from "./reference.ts";
import { PRICE_MODEL_VERSION_V02, PRICE_RATE_USD_PER_IV, computePriceV02, effortFactor, type PriceResultV02 } from "./price-v02.ts";

export const PRICE_MODEL_VERSION_V03 = "v0.3-reference-2026-12";
export const PRICE_MODEL_VERSION_V03_UNITS = "v0.3-units-2026-12";
export type PriceModel = typeof PRICE_MODEL_VERSION_V02 | typeof PRICE_MODEL_VERSION_V03 | typeof PRICE_MODEL_VERSION_V03_UNITS;

/** The model new prices are computed with. Listed impacts keep the version stored with them. */
export const PRICE_MODEL_NOW: PriceModel = PRICE_MODEL_VERSION_V03_UNITS;

/** USD per scored unit of the action in the "reference" model. */
export const REFERENCE_PRICE_USD: Record<string, SourcedValue> = {
  waste_collected_kg: {
    value: 0.3,
    status: "derived",
    source:
      "lower edge of hand collection: ICC 2024 Thailand kg per volunteer at the minimum wage 0.29 to 0.44, beach crews in Spain from 0.46 (Cruz 2020); plastic credits 0.14 to 0.67 (World Bank 2024)",
    needsCheck: true, // no Thai or South-East Asian price for hand collection was found
  },
};

export interface ImpactPrice extends Omit<PriceResultV02, "rate"> {
  baseUsd: number; // before P and E
  parts: ReferenceLine[]; // actions with a reference price
  otherPoints: number; // points of all other actions, at restRate
  restRate: number; // USD per point where an action has no reference price
  notes: PriceNote[]; // what was left out of the price and why ("units" model)
}

/** What the price needs of an impact. The "units" model reads the actions and the context, the older ones the breakdown;
 *  without a breakdown every point has the rate of an action with no reference price. */
export type Scored = Pick<IVResultV02, "impactValue"> & { breakdown?: IVResultV02["breakdown"]; actions?: ExtractedActionV02[]; context?: ImpactContextV02 };

const round = (n: number) => Math.round(n * 1e4) / 1e4;
const WASTE = "waste_collected_kg";

/** Reference value of one scored line, and how many of its points that value replaces. */
function referenceLine(b: IVResultV02["breakdown"][number]): (ReferenceLine & { points: number }) | null {
  if (!(b.raw > 0) || !(b.aw > 0) || !(b.units > 0)) return null;
  // Recycled plastic reported alone also carries the pollution part of collected waste: that part has the price of
  // collected waste, its carbon part stays in points.
  const wasteAw = ACTION_WEIGHTS_V02[WASTE].aw.value;
  const type = b.actionType === "plastic_recycled_kg" && b.aw > wasteAw ? WASTE : b.actionType;
  const ref = Object.hasOwn(REFERENCE_PRICE_USD, type) ? REFERENCE_PRICE_USD[type] : undefined;
  if (!ref) return null;
  const share = type === b.actionType ? 1 : wasteAw / b.aw;
  const usd = (b.raw / b.aw) * ref.value; // raw ÷ aw = units × SM × ESM × S
  return { actionType: b.actionType, units: b.units, unit: b.scoredUnit, unitUsd: ref.value, usd: round(usd), points: b.raw * share * DOMAIN_K[b.domain].value };
}

/** The price by the current model, or by the one a listing was priced with. Null when the report cannot be listed. */
export function priceImpact(
  iv: Scored,
  proofLevel: ProofLevel | null | undefined,
  cost?: CostDeclaration | null,
  editions = 1,
  model: PriceModel = PRICE_MODEL_NOW,
): ImpactPrice | null {
  const v02 = computePriceV02(iv.impactValue, proofLevel, cost, editions);
  if (!v02) return null;
  const { rate, ...rest } = v02;
  if (model === PRICE_MODEL_VERSION_V02) return { ...rest, baseUsd: round(rest.impactValue * rate), parts: [], otherPoints: rest.impactValue, restRate: rate, notes: [] };
  if (model === PRICE_MODEL_VERSION_V03_UNITS) {
    if (!iv.actions) throw new Error("the price is counted from the actions of an impact, and they were not given");
    const { lines: parts, notes } = referenceValue(iv.actions, iv.context);
    const worth = parts.reduce((sum, l) => sum + l.usd, 0);
    const uplift = effortFactor(rest.costUsd ?? 0, worth);
    const all = round(worth * rest.p * uplift);
    return { ...rest, e: round(uplift), totalUsd: all, perEditionUsd: round(all / rest.editions), modelVersion: model, baseUsd: round(worth), parts, otherPoints: 0, restRate: 0, notes };
  }

  const lines = (Array.isArray(iv.breakdown) ? iv.breakdown : []).map(referenceLine).filter((p) => p !== null);
  const covered = lines.reduce((s, p) => s + p.points, 0);
  const otherPoints = lines.length ? round(Math.max(0, rest.impactValue - covered)) : rest.impactValue;
  const base = otherPoints * rate + lines.reduce((s, p) => s + p.usd, 0);
  const e = effortFactor(rest.costUsd ?? 0, base);
  const totalUsd = round(base * rest.p * e);
  return {
    ...rest,
    e: round(e),
    totalUsd,
    perEditionUsd: round(totalUsd / rest.editions),
    modelVersion: PRICE_MODEL_VERSION_V03,
    baseUsd: round(base),
    parts: lines.map(({ points: _points, ...p }) => p),
    otherPoints,
    restRate: rate,
    notes: [],
  };
}

/** The model a stored listing names, or null for one this code does not know (v0.1). */
export function priceModelOf(version: string | null | undefined): PriceModel | null {
  return version === PRICE_MODEL_VERSION_V02 || version === PRICE_MODEL_VERSION_V03 || version === PRICE_MODEL_VERSION_V03_UNITS ? version : null;
}
