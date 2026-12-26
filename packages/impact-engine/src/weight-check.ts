// Is the claimed weight of a cleanup plausible? (owner, 2026-12-26) An estimate from the bags, the people and the time,
// shown to the validator next to the claim. It never changes a score or a price: a person decides.

import type { ExtractedActionV02 } from "./types-v02.ts";
import { normaliseQuantity } from "./units.ts";

/** Kilograms in one bag. Usual: MCS beach cleans 2023 and 2024. Limit: a full bag of a city crew holds 10 to 20 (Cruz 2020). */
export const KG_PER_BAG = { usual: [3.6, 5.2], limit: 15 } as const;
/** Kilograms one person collects in an hour. Usual: ICC 2024 Thailand at 2 to 3 hours (our assumption). Limit: professional crews (Cruz 2020). */
export const KG_PER_PERSON_HOUR = { usual: 5, limit: 28 } as const;

export const WASTE_PLACES = ["municipality", "recycling", "landfill", "other", "burned", "left"] as const;
export type WastePlace = (typeof WASTE_PLACES)[number];
export const isWastePlace = (x: unknown): x is WastePlace => typeof x === "string" && (WASTE_PLACES as readonly string[]).includes(x);
/** The largest numbers a report may give; anything above is a typing mistake. */
export const CLEANUP_LIMITS = { people: 100_000, hours: 1_000, bags: 1_000_000 } as const;
/** Collected waste that was burned in the open or left where it was is not a finished cleanup. */
export const WASTE_NOT_DONE: readonly WastePlace[] = ["burned", "left"];

export interface WasteClaim {
  kg: number;
  bags: number | null;
  personHours: number | null;
  peopleAssumed: boolean; // hours are known, the number of people is not: counted as one person
  places: WastePlace[];
}

const pos = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);

/** Everything a report says about collected waste, or null when it reports none. Lines are added up. */
export function wasteClaim(actions: ExtractedActionV02[], volunteerHours?: number | null): WasteClaim | null {
  const lines = (Array.isArray(actions) ? actions : []).filter((a) => a?.actionType === "waste_collected_kg");
  if (!lines.length) return null;
  let kg = 0;
  let bags = 0;
  let personHours = 0;
  let peopleAssumed = false;
  const places = new Set<WastePlace>();
  for (const a of lines) {
    kg += pos(normaliseQuantity(pos(a.quantity), a.unit, "kg"));
    bags += pos(a.bags);
    if (pos(a.hours)) {
      personHours += pos(a.hours) * (pos(a.people) || 1);
      if (!pos(a.people)) peopleAssumed = true;
    }
    if (isWastePlace(a.wasteTo)) places.add(a.wasteTo);
  }
  // Volunteer hours declared as a cost are person-hours of the whole report: used only when the report is this cleanup alone.
  if (!personHours && pos(volunteerHours) && actions.length === lines.length) personHours = pos(volunteerHours);
  return { kg, bags: bags || null, personHours: personHours || null, peopleAssumed, places: [...places] };
}

export type WeightVerdict = "fits" | "fast" | "high" | "unknown";

export interface WeightCheck {
  verdict: WeightVerdict;
  byBags: { usual: [number, number]; limit: number; over: boolean } | null;
  byTime: { usual: number; limit: number; over: boolean; pace: number } | null;
  /** The fewest people for whom the time would be enough; only when their number is not known. */
  peopleNeeded: number | null;
}

export function checkWeight(c: WasteClaim): WeightCheck {
  const byBags = c.bags
    ? { usual: [c.bags * KG_PER_BAG.usual[0], c.bags * KG_PER_BAG.usual[1]] as [number, number], limit: c.bags * KG_PER_BAG.limit, over: c.kg > c.bags * KG_PER_BAG.limit }
    : null;
  const byTime = c.personHours
    ? {
        usual: c.personHours * KG_PER_PERSON_HOUR.usual,
        limit: c.personHours * KG_PER_PERSON_HOUR.limit,
        over: c.kg > c.personHours * KG_PER_PERSON_HOUR.limit,
        pace: c.kg / c.personHours,
      }
    : null;
  const verdict: WeightVerdict = byBags?.over || byTime?.over ? "high" : byTime && byTime.pace > KG_PER_PERSON_HOUR.usual ? "fast" : byBags || byTime ? "fits" : "unknown";
  return { verdict, byBags, byTime, peopleNeeded: byTime && c.peopleAssumed ? Math.ceil(c.kg / byTime.limit) : null };
}
