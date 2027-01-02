// The weight of a cleanup when the report does not give one (owner, 2027-01-02). Worked out for each cleanup from what
// is known about it: how many bags, how big, what was in them; without bags, from the people and the time. An average
// only stands in for the part that is missing. Always shown as our estimate, never as the maker's number. The sources
// are in methodology/cards/waste_collected_kg.md. Pure: the same action always gives the same number.

import type { ExtractedActionV02 } from "./types-v02.ts";
import { KG_PER_BAG } from "./weight-check.ts";

/** Bag sizes a maker can pick and a photo can tell apart, in litres, with the sizes each of them stands for. */
export const BAG_LITRES = [30, 60, 120] as const;
export type BagLitres = (typeof BAG_LITRES)[number];
export const isBagLitres = (x: unknown): x is BagLitres => (BAG_LITRES as readonly unknown[]).includes(x);
const LITRES_RANGE: Record<BagLitres, [number, number]> = { 30: [20, 45], 60: [45, 90], 120: [90, 150] };
/** Used when nobody said how big the bags were and no photo shows it. */
export const USUAL_BAG_LITRES: BagLitres = 60;

/** What was mostly in the bags, in kilograms per litre. Light: empty bottles, cans, packaging (US EPA 2016, mixed
 *  containers, 67 lb a cubic yard). Heavy: mixed household waste, lightly pressed (US EPA 2016, 250 to 300 lb a cubic
 *  yard). Mixed: our own number between the two. */
export const KG_PER_LITRE = { light: 0.04, mixed: 0.1, heavy: 0.16 } as const;
export type WasteLoad = keyof typeof KG_PER_LITRE;
export const isWasteLoad = (x: unknown): x is WasteLoad => typeof x === "string" && Object.hasOwn(KG_PER_LITRE, x);

/** Kilograms one person collects in an hour when nothing else is known, with the spread of the published totals:
 *  Tangaroa Blue, Western Australia 2024-25: 1.8; MCS 2025: 0.3, with every item counted; Scotland: about 10. */
export const KG_PER_PERSON_HOUR_AVERAGE = { kg: 1.8, range: [0.3, 10] } as const;
/** The most we put down ourselves when the maker gave no number of bags. */
export const MOST_KG_WITHOUT_BAGS = 100;

/** What an estimated weight was worked out from: the maker's bags, bags seen in the photos, or the people and the time. */
export const WEIGHT_SOURCES = ["bags", "photos", "time"] as const;
export type WeightSource = (typeof WEIGHT_SOURCES)[number];
export const isWeightSource = (x: unknown): x is WeightSource => typeof x === "string" && (WEIGHT_SOURCES as readonly string[]).includes(x);

export interface WeightEstimate {
  kg: number;
  low: number;
  high: number;
  from: WeightSource;
  bags?: number;
  litres?: BagLitres;
  litresKnown?: boolean; // false: nobody said how big the bags were, the usual size stands in
  load?: WasteLoad;
  people?: number;
  peopleKnown?: boolean; // false: counted as one person
  hours?: number;
}

type WasteFacts = Pick<ExtractedActionV02, "actionType" | "bags" | "seenBags" | "bagLitres" | "wasteLoad" | "people" | "hours">;

const pos = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
const round = (kg: number) => (kg >= 10 ? Math.round(kg) : Math.max(0.1, Math.round(kg * 10) / 10));

/** Our estimate of what was collected, or null when the report and its photos give nothing to work from. */
export function estimateWeight(a: WasteFacts): WeightEstimate | null {
  if (a.actionType !== "waste_collected_kg") return null;
  const said = pos(a.bags);
  const bags = said || pos(a.seenBags);
  if (bags) {
    const litresKnown = isBagLitres(a.bagLitres);
    const litres = litresKnown ? (a.bagLitres as BagLitres) : USUAL_BAG_LITRES;
    const load: WasteLoad = isWasteLoad(a.wasteLoad) ? a.wasteLoad : "light";
    const most = said ? Infinity : MOST_KG_WITHOUT_BAGS;
    const weigh = (l: number) => round(Math.min(bags * Math.min(l * KG_PER_LITRE[load], KG_PER_BAG.limit), most));
    const range = litresKnown ? LITRES_RANGE[litres] : [BAG_LITRES[0], BAG_LITRES[2]];
    return { kg: weigh(litres), low: weigh(range[0]!), high: weigh(range[1]!), from: said ? "bags" : "photos", bags, litres, litresKnown, load };
  }
  const hours = pos(a.hours);
  if (!hours) return null;
  const peopleKnown = pos(a.people) > 0;
  const people = pos(a.people) || 1;
  const weigh = (kg: number) => round(Math.min(people * hours * kg, MOST_KG_WITHOUT_BAGS));
  const { kg, range } = KG_PER_PERSON_HOUR_AVERAGE;
  return { kg: weigh(kg), low: weigh(range[0]), high: weigh(range[1]), from: "time", people, peopleKnown, hours };
}

/** The action with our estimate as its weight, or null when there is nothing to estimate from. */
export function withEstimate(a: ExtractedActionV02): ExtractedActionV02 | null {
  const e = estimateWeight(a);
  return e && { ...a, quantity: e.kg, unit: "kg", weightFrom: e.from };
}

/** Is this number our estimate, not the maker's? */
export const isEstimated = (a: Pick<ExtractedActionV02, "weightFrom">): boolean => isWeightSource(a.weightFrom);

const n = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 1 });
const many = (x: number, one: string, more: string) => `${n(x)} ${x === 1 ? one : more}`;
const LOAD_TEXT: Record<WasteLoad, string> = { light: "light waste", mixed: "mixed waste", heavy: "heavy waste" };

/** How the estimate was made, in one plain phrase: "20 bags of about 60 litres, light waste". */
export function estimateText(e: WeightEstimate): string {
  if (e.from === "time") return `${many(e.people!, "person", "people")} for ${many(e.hours!, "hour", "hours")}`;
  const bags = e.from === "photos" ? `about ${many(e.bags!, "bag", "bags")} seen in the photos` : many(e.bags!, "bag", "bags");
  return `${bags}, ${e.litresKnown ? `${e.litres} litres each` : `taken as ${e.litres} litres each`}, ${LOAD_TEXT[e.load!]}`;
}
