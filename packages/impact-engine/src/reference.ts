// Reference prices of every kind of work and how a report turns into priced units (owner, 2026-12-27).
//
//   planted    = min(living, area × density limit) × plot size × place × price
//   land       = area × full years of care (3 at most) × plot size × place × price
//   lessons    = min(people, leaders × 50) × hours of one person × price
//   the rest   = number × price
//
// Prices come from different sources and never compare one kind of work with another. The number of workers is not in
// the price: it only helps to check the number (work-check.ts). Pure and without a clock: the same report always gives
// the same price.
import type { ExtractedActionV02, ImpactContextV02, SourcedValue } from "./types-v02.ts";
import { ACTION_WEIGHTS_V02, MAX_ACTION_QUANTITY_V02, areaFactor, clampEsm } from "./tables-v02.ts";
import { normaliseQuantity } from "./units.ts";
import { fullYears, kindOf } from "./details.ts";

const near = (value: number, source: string, needsCheck = false): SourcedValue => ({ value, status: "derived", source, ...(needsCheck ? { needsCheck } : {}) });
const ours = (value: number, source: string): SourcedValue => ({ value, status: "assumption", source, needsCheck: true });

/** One line of the table: USD for one unit, and the unit in words. */
export interface UnitPrice {
  price: SourcedValue;
  unit: string; // plural, "living trees"
  each: string; // "living tree"
}
const row = (price: SourcedValue, unit: string, each: string): UnitPrice => ({ price, unit, each });

const WASTE = near(0.3, "ICC 2024 Thailand, kg per volunteer at the minimum wage 0.29 to 0.44; beach crews in Spain from 0.46 (Cruz 2020); plastic credits 0.14 to 0.67 (World Bank 2024)", true);
const LESSON = near(0.18, "Pratham learning camps, India: 15.90 a child for 90 hours (J-PAL); public primary school in India about 0.14 an hour (World Bank 2013)");

/** Keyed by the kind of work, or by "kind of work:variant" where variants have different prices. */
export const UNIT_PRICES: Readonly<Record<string, UnitPrice>> = {
  waste_collected_kg: row(WASTE, "kg", "kg"),
  plastic_recycled_kg: row(WASTE, "kg", "kg"),
  trees_planted: row(near(0.7, "EGAT forest planting contract, Thailand 2024: 4,020 baht a rai, 200 trees, 85% must live, 0.71 a living tree"), "living trees", "living tree"),
  mangroves_planted: row(near(0.55, "Philippines, 2,000 USD a hectare (Primavera 2012), at the Thai density of 4,437 with 80% alive", true), "living mangroves", "living mangrove"),
  hectares_restored: row(near(190, "FAO, three sites in the Philippines: 579 USD a hectare for three years of assisted regeneration, direct costs", true), "hectares a year", "hectare a year"),
  coral_planted: row(near(2.7, "Island near Hainan, China 2025: 2.50 a coral with nursery, boat and wages, 94% alive"), "living corals", "living coral"),
  animals_sterilized: row(near(12, "Thailand, PLOS NTD 2025: 12 a male dog, 23 a female"), "animals", "animal"),
  animals_vaccinated: row(near(1.5, "Thailand, PLOS NTD 2025: rabies vaccination of one dog"), "animals", "animal"),
  animals_treated: row(near(6, "Three animal charities in India: 4.76, 5.21 and 6.15 for one treated animal"), "animals", "animal"),
  animals_rescued: row(near(50, "Animal Aid Unlimited, India 2022/23: 52 for one rescued animal, treatment and shelter included"), "animals", "animal"),
  animals_adopted: row(near(35, "Austin Pets Alive, USA 2018: 36.73 for a healthy dog until its new home", true), "animals", "animal"),
  wildlife_released: row(near(35, "Brazil 2023, 2,410 songbirds: 37 for one released bird", true), "animals", "animal"),
  students_taught: row(LESSON, "hours of lessons", "hour of one student"),
  workshops_held: row(LESSON, "hours of lessons", "hour of one student"),
  people_trained: row(near(0.15, "Sewing courses, Delhi 2010: 1,810 rupees for half a year"), "hours of training", "hour of one person"),
  teachers_trained: row(near(8, "IRC 2016: 8 a teacher a day in a large programme, Afghanistan", true), "teacher days", "teacher a day"),
  "books_distributed:new": row(near(0.5, "Global Book Alliance: 0.19 to 0.75 to print a children's book; Pratham Books keeps the price below 0.50", true), "new books", "new book"),
  "books_distributed:used": row(ours(0.1, "no source: about half of the cheapest new book"), "used books", "used book"),
  meals_provided: row(near(0.65, "School lunch in Thailand: 22 baht a portion"), "meals", "meal"),
  families_supported: row(near(12.75, "Family food pack, Philippine government purchase 2026: 797.80 pesos"), "food packs", "food pack"),
  medical_kits_distributed: row(near(15, "UNFPA: 15 for one hygiene kit"), "kits", "kit"),
};

/** The price of one unit of this kind of work, or null where there is none yet. */
export function unitPrice(actionType: string, kind?: string): UnitPrice | null {
  for (const k of [`${actionType}:${kind ?? ""}`, actionType]) if (Object.hasOwn(UNIT_PRICES, k)) return UNIT_PRICES[k]!;
  return null;
}

/** Plants a hectare can hold. Trees: 1.8 m apart (Chiang Mai plots). Mangroves: 710 seedlings a rai (Thai rules, 2021). */
export const MAX_PLANTS_PER_HA: Readonly<Record<string, number>> = { trees_planted: 3_100, mangroves_planted: 4_437 };
/** The share taken as alive without a count a year after planting. Trees: Banin 2023, five years. Mangroves: old Philippine
 *  projects. Corals: Boström-Einarsson 2020. */
export const LIVING_WITHOUT_COUNT: Readonly<Record<string, number>> = { trees_planted: 0.56, mangroves_planted: 0.2, coral_planted: 0.65 };
export const MAX_CARE_YEARS = 3;
/** The largest class average among seven countries is 50 (Cambodia, World Bank 2025). */
export const MAX_STUDENTS_PER_LEADER = 50;
/** The least that makes a kit: different things in a hygiene kit, dressings in a first-aid kit. */
export const KIT_MINIMUM: Readonly<Record<string, number>> = { hygiene: 5, first_aid: 10 };
const CARBON_REGISTRIES = ["verra", "gold_standard", "plan_vivo"];
const LAND = "hectares_restored";
const PLANTS = ["trees_planted", "mangroves_planted"];

export type PriceNoteCode =
  | "missing" // a detail without which there is no price
  | "not_counted" // this variant of the work has no price
  | "no_price" // no price of its own
  | "too_early"
  | "registered"
  | "counted_once"
  | "cautious_share"
  | "capped";

export interface PriceNote {
  code: PriceNoteCode;
  actionType: string;
  noPrice: boolean; // this work adds nothing to the price
  text: string;
}

/** One line of the price: what is counted and what it is worth before P and E. */
export interface ReferenceLine {
  actionType: string;
  units: number;
  unit: string;
  unitUsd: number;
  usd: number;
  each?: string;
  factor?: number; // plot size × place, when it is not 1
}

export interface ReferenceValue {
  lines: ReferenceLine[];
  notes: PriceNote[];
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;
const pos = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
const say = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

interface Row {
  units: number;
  quantity: number;
  ha: number;
  price: UnitPrice;
}

/** What the work of a report is worth before proof level and costs, line by line, and what was left out and why. */
export function referenceValue(actions: ExtractedActionV02[], ctx: ImpactContextV02 = {}): ReferenceValue {
  const rows = new Map<string, Row>(); // keyed by the price line
  const notes: PriceNote[] = [];
  const note = (code: PriceNoteCode, actionType: string, text: string, noPrice = false) => {
    if (!notes.some((n) => n.actionType === actionType && n.text === text)) notes.push({ code, actionType, noPrice, text });
  };
  const registered = !!ctx.registry && (!!ctx.registry.serial || CARBON_REGISTRIES.includes(ctx.registry.standard));

  for (const a of Array.isArray(actions) ? actions : []) {
    const type = typeof a?.actionType === "string" ? a.actionType : "";
    const w = Object.hasOwn(ACTION_WEIGHTS_V02, type) ? ACTION_WEIGHTS_V02[type]! : undefined;
    const no = (code: PriceNoteCode, text: string) => note(code, type, text, true);
    if (!w) {
      no("no_price", "We are still looking for a price for this kind of work.");
      continue;
    }
    if (w.parked || type === "volunteers_mobilized") continue; // kept aside, or an input: said by the score already
    if (type === "community_events_held" || type === "women_empowered") {
      no("no_price", "This has no price of its own. Add what was done there: waste collected, trees planted, meals, lessons, kits.");
      continue;
    }
    const quantity = pos(a.quantity) ? normaliseQuantity(a.quantity, a.unit, w.inputUnit) : null;
    if (quantity === null) {
      no("missing", `Give the number in ${w.inputUnit}.`);
      continue;
    }
    const kind = kindOf(a);
    if (kind?.no) {
      no("not_counted", kind.no);
      continue;
    }
    const price = unitPrice(type, a.kind);
    if (!price || (!kind && needsKind(type))) {
      no(needsKind(type) ? "missing" : "no_price", needsKind(type) ? KIND_MISSING[type]! : "We are still looking for a price for this kind of work.");
      continue;
    }

    let units = quantity;
    let ha = 0;
    if (Object.hasOwn(LIVING_WITHOUT_COUNT, type)) {
      if (registered && PLANTS.includes(type)) {
        no("registered", "Planting registered as a carbon project has no price here: its carbon is sold there.");
        continue;
      }
      const share = LIVING_WITHOUT_COUNT[type]!;
      const told = typeof a.living === "number" && a.living >= 0 ? a.living : typeof a.survivalRate === "number" && a.survivalRate >= 0 ? a.survivalRate * quantity : null;
      const counted = told !== null && fullYears(a.startedOn, a.checkedOn) >= 1;
      units = counted ? Math.min(told, quantity) : Math.min(told ?? Infinity, quantity * share);
      if (!counted) note("cautious_share", type, `Without a count a year after planting, at most ${Math.round(share * 100)}% are taken as alive. With both dates and the count, the counted number is used.`);
      if (PLANTS.includes(type)) {
        ha = pos(a.areaHa) ? a.areaHa : pos(a.densityPerHa) ? quantity / a.densityPerHa : 0;
        if (!ha) {
          no("missing", "Add the planted area. Without it the number cannot be checked.");
          continue;
        }
        const room = ha * MAX_PLANTS_PER_HA[type]!;
        if (units > room) {
          units = room;
          note("capped", type, `${say(ha)} ha has room for ${say(room)} plants, so no more are counted.`);
        }
      }
    } else if (type === LAND) {
      if (registered) {
        no("registered", "Land registered as a carbon project has no price here: its carbon is sold there.");
        continue;
      }
      if (!a.startedOn || !a.checkedOn) {
        no("missing", "Add the first day of care and the day of the last visit.");
        continue;
      }
      const years = Math.min(fullYears(a.startedOn, a.checkedOn), MAX_CARE_YEARS);
      if (!years) {
        no("too_early", "Restored land has a price after its first full year of care.");
        continue;
      }
      ha = quantity;
      units = quantity * years;
    } else if (type === "students_taught" || type === "people_trained" || type === "workshops_held") {
      const workshop = type === "workshops_held";
      const came = workshop ? a.people : quantity;
      if (!pos(came) || !pos(a.hours)) {
        no("missing", !pos(came) ? "Add how many people came and how many hours one of them spent." : "Add how many hours one person spent in the lessons.");
        continue;
      }
      const room = (pos(a.leaders) ? a.leaders : 1) * MAX_STUDENTS_PER_LEADER * (workshop ? quantity : 1);
      if (came > room) note("capped", type, `At most ${MAX_STUDENTS_PER_LEADER} people for one leader are counted: ${say(room)} of ${say(came)}.`);
      units = Math.min(came, room) * a.hours;
    } else if (type === "teachers_trained") {
      if (!pos(a.days)) {
        no("missing", "Add how many days one teacher was trained.");
        continue;
      }
      units = quantity * a.days;
    } else if (type === "medical_kits_distributed") {
      const least = KIT_MINIMUM[a.kind!]!;
      if (!pos(a.items) || a.items < least) {
        const what = a.kind === "hygiene" ? `${least} different things` : `dressings for ${least} times`;
        no(pos(a.items) ? "not_counted" : "missing", pos(a.items) ? `A kit is counted from ${what}.` : `Add what one kit holds: a kit is counted from ${what}.`);
        continue;
      }
    }
    if (!(units > 0)) {
      no("not_counted", "Nothing is alive by the last count.");
      continue;
    }
    const key = Object.hasOwn(UNIT_PRICES, `${type}:${a.kind ?? ""}`) ? `${type}:${a.kind}` : type;
    const r = rows.get(key);
    if (r) {
      r.units += units;
      r.quantity += quantity;
      r.ha += ha;
    } else rows.set(key, { units, quantity, ha, price });
  }

  const typeOf = (key: string) => key.split(":")[0]!;
  const drop = (key: string, text: string) => {
    if (rows.delete(key)) note("counted_once", typeOf(key), text, true);
  };
  // One rescued animal already includes its treatment.
  const rescued = rows.get("animals_rescued");
  const treated = rows.get("animals_treated");
  if (rescued && treated) {
    treated.units -= rescued.units;
    note("counted_once", "animals_treated", `Rescue already includes treatment: ${say(Math.min(rescued.units, treated.units + rescued.units))} rescued animals are not counted here again.`, treated.units <= 0);
    if (treated.units <= 0) rows.delete("animals_treated");
  }
  if (["students_taught", "people_trained", "teachers_trained"].some((t) => rows.has(t))) drop("workshops_held", "The people taught are counted already; the workshops are not counted again.");
  if (rows.has("waste_collected_kg")) drop("plastic_recycled_kg", "This plastic is counted already as collected waste.");

  const esm = clampEsm(ctx.esm);
  const lines: ReferenceLine[] = [];
  for (const [key, r] of rows) {
    const type = typeOf(key);
    const units = r.quantity > MAX_ACTION_QUANTITY_V02 ? (r.units * MAX_ACTION_QUANTITY_V02) / r.quantity : r.units;
    const factor = (r.ha > 0 ? areaFactor(r.ha, ctx.adjacentToHabitat === true) : 1) * (ACTION_WEIGHTS_V02[type]!.domain === "environment" ? esm : 1);
    const unitUsd = r.price.price.value;
    lines.push({ actionType: type, units: round(units), unit: r.price.unit, each: r.price.each, unitUsd, usd: round(units * factor * unitUsd), ...(round(factor) === 1 ? {} : { factor: round(factor) }) });
  }

  // The same land, or the same families, are paid once: by the line that is worth more.
  const once = (a: string[], b: string[], text: string) => {
    const sum = (types: string[]) => lines.filter((l) => types.includes(l.actionType)).reduce((s, l) => s + l.usd, 0);
    if (!sum(a) || !sum(b)) return;
    const out = sum(a) >= sum(b) ? b : a;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!out.includes(lines[i]!.actionType)) continue;
      note("counted_once", lines[i]!.actionType, text, true);
      lines.splice(i, 1);
    }
  };
  once([LAND], PLANTS, "The land and the plants on it are paid once, by the line that is worth more.");
  once(["meals_provided"], ["families_supported"], "Meals and food packs for the same families are paid once, by the line that is worth more.");
  return { lines, notes };
}

const KIND_MISSING: Readonly<Record<string, string>> = {
  students_taught: "Say whether the lessons were free and outside regular school.",
  workshops_held: "Say whether the workshops were free and outside regular school.",
  people_trained: "Say whether the training was free.",
  books_distributed: "Say whether the books were new or used.",
  meals_provided: "Say whether the meals were free, for people in need.",
  families_supported: "Say what the families received.",
  medical_kits_distributed: "Say what kind of kit it was.",
  animals_treated: "Say whether it was a named illness or wound.",
  wildlife_released: "Say where the released animals came from.",
};
const needsKind = (type: string) => Object.hasOwn(KIND_MISSING, type);
