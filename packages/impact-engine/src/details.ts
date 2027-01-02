// What a report can say about one kind of work besides its number (owner, 2026-12-27). Each kind of work has its own
// details: some of them set the price, others only help a validator check the number. Pure data and small readers.
import type { ExtractedActionV02 } from "./types-v02.ts";
import { isWastePlace } from "./weight-check.ts";
import { isBagLitres, isWasteLoad, isWeightSource } from "./weight-estimate.ts";

export type NumberDetail = "areaHa" | "living" | "hours" | "people" | "leaders" | "days" | "items" | "bags" | "seenBags";
export type DateDetail = "startedOn" | "checkedOn";
/** Answers about collected waste that are one of a few given values. */
type WasteChoice = "wasteTo" | "bagLitres" | "wasteLoad" | "weightFrom";
export type DetailKey = NumberDetail | DateDetail | "kind" | WasteChoice;

export interface ActionDetails {
  priced: readonly DetailKey[]; // change the price; public, so anyone can repeat it
  check: readonly DetailKey[]; // only for the validator
}

const LESSON = { priced: ["kind", "hours", "leaders"], check: [] } as const;
const PLANTED = { priced: ["areaHa", "living", "startedOn", "checkedOn"], check: ["people", "days"] } as const;

export const ACTION_DETAILS: Readonly<Record<string, ActionDetails>> = {
  waste_collected_kg: { priced: [], check: ["people", "hours", "bags", "seenBags", "bagLitres", "wasteLoad", "weightFrom", "wasteTo"] },
  trees_planted: PLANTED,
  mangroves_planted: PLANTED,
  coral_planted: { priced: ["living", "startedOn", "checkedOn"], check: [] },
  hectares_restored: { priced: ["startedOn", "checkedOn"], check: [] },
  animals_sterilized: { priced: [], check: ["leaders", "days"] },
  animals_treated: { priced: ["kind"], check: ["leaders", "days"] },
  wildlife_released: { priced: ["kind"], check: [] },
  students_taught: LESSON,
  people_trained: LESSON,
  workshops_held: { priced: ["kind", "people", "hours", "leaders"], check: [] },
  teachers_trained: { priced: ["days"], check: [] },
  books_distributed: { priced: ["kind"], check: [] },
  meals_provided: { priced: ["kind"], check: ["people", "days"] },
  families_supported: { priced: ["kind"], check: ["people"] },
  medical_kits_distributed: { priced: ["kind", "items"], check: ["people"] },
};

export const detailsOf = (actionType: string): ActionDetails => (Object.hasOwn(ACTION_DETAILS, actionType) ? ACTION_DETAILS[actionType]! : { priced: [], check: [] });

/** The largest number a report may give; anything above is a typing mistake. `hours` is the time of one person. */
export const DETAIL_LIMITS: Readonly<Record<NumberDetail, number>> = { areaHa: 1_000_000, living: 1_000_000, hours: 1_000, people: 100_000, leaders: 1_000, days: 366, items: 1_000, bags: 1_000_000, seenBags: 1_000 };

/** The numbers a validator may lower one by one, and how they are read next to the action's name. */
export const LOWERABLE: Partial<Record<DetailKey, string>> = { areaHa: "ha", living: "living", hours: "hours each", people: "people", leaders: "leaders", days: "days each" };

/** The numbers of this action that set its price and are given in the report. */
export function lowerableOf(a: ExtractedActionV02): (keyof typeof LOWERABLE & NumberDetail)[] {
  return detailsOf(a.actionType).priced.filter((k): k is keyof typeof LOWERABLE & NumberDetail => k in LOWERABLE && typeof a[k as NumberDetail] === "number" && a[k as NumberDetail]! > 0);
}

/** The variants of one kind of work. `no` says why a variant has no price. */
export interface WorkKind {
  label: string;
  no?: string;
}
const FREE_LESSONS: Record<string, WorkKind> = {
  extra: { label: "Free, outside regular school" },
  school: { label: "Regular school lessons", no: "Regular school lessons are not counted." },
  paid: { label: "Paid by the students", no: "Paid courses are not counted." },
};
export const WORK_KINDS: Readonly<Record<string, Readonly<Record<string, WorkKind>>>> = {
  students_taught: FREE_LESSONS,
  workshops_held: FREE_LESSONS,
  people_trained: { free: { label: "Free for those who came" }, paid: { label: "Paid by those who came", no: "Paid courses are not counted." } },
  books_distributed: { new: { label: "New books" }, used: { label: "Used books, still good to read" }, unusable: { label: "Written-off textbooks", no: "Written-off textbooks are not counted." } },
  meals_provided: { free: { label: "Free, for people in need" }, regular: { label: "School canteen or paid meals", no: "Regular school meals and paid meals are not counted." } },
  families_supported: { food: { label: "Food pack for 2 to 3 days" }, other: { label: "Other help", no: "We have a price for food packs only. For other help we are still looking for one." } },
  medical_kits_distributed: { hygiene: { label: "Hygiene kits" }, first_aid: { label: "First-aid kits" } },
  animals_treated: { illness: { label: "A named illness or wound" }, parasites: { label: "Worms or fleas only", no: "Worm and flea tablets are not counted as treatment." } },
  wildlife_released: { care: { label: "After treatment, or taken from traders" }, bred: { label: "Bought, bred or hatched for release", no: "Animals bought, bred or hatched for release are not counted." } },
};
export const kindOf = (a: Pick<ExtractedActionV02, "actionType" | "kind">): WorkKind | null => {
  const kinds = Object.hasOwn(WORK_KINDS, a.actionType) ? WORK_KINDS[a.actionType]! : null;
  return kinds && typeof a.kind === "string" && Object.hasOwn(kinds, a.kind) ? kinds[a.kind]! : null;
};

const SAID: Readonly<Record<Exclude<DetailKey, "kind" | "wasteTo" | "wasteLoad" | "weightFrom">, (v: string) => string>> = {
  areaHa: (v) => `${v} ha`,
  living: (v) => `${v} alive at the last count`,
  startedOn: (v) => `started ${v}`,
  checkedOn: (v) => `last count or visit ${v}`,
  people: (v) => `people: ${v}`,
  hours: (v) => `hours of one person: ${v}`,
  leaders: (v) => `leaders or vets: ${v}`,
  days: (v) => `days: ${v}`,
  items: (v) => `things in one kit: ${v}`,
  bags: (v) => `bags: ${v}`,
  seenBags: () => "", // read by us, not said by the maker
  bagLitres: (v) => `litres in one bag: ${v}`,
};
/** What the impact maker answered about one action, in words, for the person or the model that checks it. */
export function detailsText(a: ExtractedActionV02): string {
  const own = detailsOf(a.actionType);
  return [...own.priced, ...own.check]
    .map((k) => {
      if (k === "kind") return kindOf(a)?.label ?? "";
      if (k === "wasteTo" || k === "wasteLoad" || k === "weightFrom") return "";
      // The size of bags that only the photos show is not the maker's answer either.
      if (k === "bagLitres" && !a.bags) return "";
      const v = a[k];
      return v === undefined ? "" : SAID[k](typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 4 }) : String(v));
    })
    .filter(Boolean)
    .join(", ");
}

/** A real calendar day, "2026-03-01". */
export function isIsoDay(x: unknown): x is string {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const t = new Date(`${x}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === x;
}

/** Whole years from one day to another; 0 when a day is missing or the order is wrong. */
export function fullYears(from: unknown, to: unknown): number {
  if (!isIsoDay(from) || !isIsoDay(to) || to < from) return 0;
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  return to.slice(5) >= from.slice(5) ? years : years - 1;
}

/** The details of an action as untrusted input gives them: only those of its own kind of work, in their own types and
 *  sizes. A day in the future is dropped: nothing can be counted ahead. */
export function readDetails(actionType: string, raw: Record<string, unknown>, today: string): Partial<ExtractedActionV02> {
  const own = detailsOf(actionType);
  const out: Partial<ExtractedActionV02> = {};
  for (const k of [...own.priced, ...own.check]) {
    const v = raw[k];
    if (k === "wasteTo") {
      if (isWastePlace(v)) out.wasteTo = v;
    } else if (k === "bagLitres") {
      if (isBagLitres(v)) out.bagLitres = v;
    } else if (k === "wasteLoad") {
      if (isWasteLoad(v)) out.wasteLoad = v;
    } else if (k === "weightFrom") {
      if (isWeightSource(v)) out.weightFrom = v;
    } else if (k === "kind") {
      if (typeof v === "string" && kindOf({ actionType, kind: v })) out.kind = v;
    } else if (k === "startedOn" || k === "checkedOn") {
      if (isIsoDay(v) && v >= "1990-01-01" && v <= today) out[k] = v;
    } else if (typeof v === "number" && Number.isFinite(v) && v <= DETAIL_LIMITS[k] && (v > 0 || (k === "living" && v === 0))) out[k] = v;
  }
  return out;
}
