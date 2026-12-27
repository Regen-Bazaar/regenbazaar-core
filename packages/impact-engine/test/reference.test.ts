// Every kind of work has its own price per unit (methodology v0.3, parts B and C). The examples are the ones the owner
// saw in the approved table; levels 1, 2 and 4, no declared costs, place sensitivity 1.0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeImpactValueV02 } from "../src/score-v02.ts";
import { PRICE_MODEL_NOW, PRICE_MODEL_VERSION_V03, PRICE_MODEL_VERSION_V03_UNITS, priceImpact, priceModelOf } from "../src/price-v03.ts";
import { UNIT_PRICES, referenceValue, unitPrice } from "../src/reference.ts";
import { ACTION_WEIGHTS_V02 } from "../src/tables-v02.ts";
import { ACTION_DETAILS, WORK_KINDS, detailsText, fullYears, isIsoDay, readDetails } from "../src/details.ts";
import type { ExtractedActionV02, ImpactContextV02 } from "../src/types-v02.ts";

const U = PRICE_MODEL_VERSION_V03_UNITS;
const act = (actionType: string, quantity: number, more: Partial<ExtractedActionV02> = {}): ExtractedActionV02 => ({ actionType, quantity, unit: ACTION_WEIGHTS_V02[actionType]!.inputUnit, ...more });
const price = (actions: ExtractedActionV02[], level: "P1" | "P2" | "P3" | "P4" = "P4", ctx: ImpactContextV02 = {}, cost?: Parameters<typeof priceImpact>[2]) =>
  priceImpact({ ...computeImpactValueV02(actions, ctx), actions, context: ctx }, level, cost, 100, U)!;
const YEAR = { startedOn: "2025-06-10", checkedOn: "2026-06-10" };
const trees = (more: Partial<ExtractedActionV02> = {}) => act("trees_planted", 1000, { areaHa: 0.8, living: 820, ...YEAR, ...more });

const TABLE: [string, ExtractedActionV02[], [number, number, number]][] = [
  ["1,000 trees on 0.8 ha, 820 alive after a year", [trees()], [310, 413, 517]],
  ["the same, not counted", [trees({ living: undefined, checkedOn: undefined })], [212, 282, 353]],
  ["820 alive on 0.1 ha", [trees({ areaHa: 0.1 })], [98, 130, 163]],
  ["1,000 mangroves on 0.25 ha, 600 alive", [act("mangroves_planted", 1000, { areaHa: 0.25, living: 600, ...YEAR })], [149, 198, 248]],
  ["the same, not counted", [act("mangroves_planted", 1000, { areaHa: 0.25 })], [50, 66, 83]],
  ["40 dogs sterilised and vaccinated", [act("animals_sterilized", 40), act("animals_vaccinated", 40)], [324, 432, 540]],
  ["30 children, 40 hours", [act("students_taught", 30, { kind: "extra", hours: 40 })], [130, 173, 216]],
  ["25 children, a workshop of 2 hours", [act("workshops_held", 1, { kind: "extra", people: 25, hours: 2 })], [5.4, 7.2, 9]],
  ["12 teachers, 3 days", [act("teachers_trained", 12, { days: 3 })], [173, 230, 288]],
  ["200 new books", [act("books_distributed", 200, { kind: "new" })], [60, 80, 100]],
  ["5 ha after three years of care", [act("hectares_restored", 5, { startedOn: "2023-01-10", checkedOn: "2026-02-01" })], [1710, 2280, 2850]],
  ["500 corals, 350 alive", [act("coral_planted", 500, { living: 350, ...YEAR })], [567, 756, 945]],
  ["60 treated on site", [act("animals_treated", 60, { kind: "illness" })], [216, 288, 360]],
  ["10 rescued", [act("animals_rescued", 10)], [300, 400, 500]],
  ["8 adopted", [act("animals_adopted", 8)], [168, 224, 280]],
  ["20 birds released after treatment", [act("wildlife_released", 20, { kind: "care" })], [420, 560, 700]],
  ["20 adults, 60 hours", [act("people_trained", 20, { kind: "free", hours: 60 })], [108, 144, 180]],
  ["500 meals", [act("meals_provided", 500, { kind: "free" })], [195, 260, 325]],
  ["50 food packs", [act("families_supported", 50, { kind: "food" })], [383, 510, 638]],
  ["40 hygiene kits", [act("medical_kits_distributed", 40, { kind: "hygiene", items: 6 })], [360, 480, 600]],
];

test("every example of the approved table gives its price", () => {
  for (const [name, actions, want] of TABLE) {
    const got = (["P1", "P2", "P4"] as const).map((l) => price(actions, l).totalUsd);
    // The table is in whole dollars from 10 up, in cents below.
    got.forEach((g, i) => assert.ok(Math.abs(g - want[i]!) <= (want[i]! < 10 ? 0.005 : 0.5) + 1e-6, `${name}: ${got}, wanted ${want}`));
  }
});

test("waste costs what it did, by the kilogram and by the place", () => {
  assert.deepEqual((["P1", "P2", "P3", "P4"] as const).map((l) => price([act("waste_collected_kg", 50)], l).totalUsd), [9, 12, 13.5, 15]);
  assert.equal(price([act("waste_collected_kg", 100)], "P4", { esm: 1.3 }).totalUsd, 39);
  assert.equal(price([act("plastic_recycled_kg", 100)]).totalUsd, 30);
  assert.equal(price([act("waste_collected_kg", 100), act("plastic_recycled_kg", 100)]).totalUsd, 30, "one plastic is paid once");
});

test("points do not move: the details change the price only", () => {
  const bare = computeImpactValueV02([act("students_taught", 30)]).impactValue;
  assert.equal(computeImpactValueV02([act("students_taught", 30, { kind: "extra", hours: 40, leaders: 2 })]).impactValue, bare);
  const dogs = computeImpactValueV02([act("animals_treated", 40)]).impactValue;
  assert.equal(computeImpactValueV02([act("animals_vaccinated", 40)]).impactValue, dogs, "vaccination keeps the points it had as treatment");
  assert.equal(computeImpactValueV02([act("mangroves_planted", 1000, { areaHa: 2, living: 600 })]).impactValue, computeImpactValueV02([act("mangroves_planted", 1000, { areaHa: 2, survivalRate: 0.6 })]).impactValue);
});

test("nothing is paid per point, and every kind of work is priced or says why not", () => {
  assert.equal(PRICE_MODEL_NOW, U);
  for (const [type, w] of Object.entries(ACTION_WEIGHTS_V02)) {
    if (w.parked || type === "volunteers_mobilized") continue;
    const p = price([act(type, 10)]);
    assert.equal(p.otherPoints, 0, type);
    assert.ok(p.totalUsd > 0 || p.notes.some((n) => n.noPrice && n.actionType === type), `${type}: no price and no reason`);
  }
  for (const [key, u] of Object.entries(UNIT_PRICES)) {
    const type = key.split(":")[0]!;
    assert.ok(ACTION_WEIGHTS_V02[type] && u.price.value > 0 && u.price.source.length > 10, key);
  }
});

test("the count a year after planting is what counts, not a day earlier and not more than planted", () => {
  const alive = (more: Partial<ExtractedActionV02>) => referenceValue([trees(more)]).lines[0]!.units;
  assert.equal(alive({}), 820);
  assert.equal(alive({ checkedOn: "2026-06-09" }), 560, "one day short of a year");
  assert.equal(alive({ checkedOn: "2025-06-10", living: 1000 }), 560, "counted on the day of planting");
  assert.equal(alive({ startedOn: undefined }), 560, "no day of planting");
  assert.equal(alive({ checkedOn: "2025-09-01", living: 100 }), 100, "a poor early count is not raised");
  assert.equal(alive({ living: 5000 }), 1000);
  assert.equal(alive({ living: undefined, survivalRate: 0.9, checkedOn: undefined }), 560, "a share without the dates");
  assert.equal(price([trees({ living: 0 })]).totalUsd, 0);
});

test("area is asked for, limits the number and small plots count less", () => {
  const bare = price([trees({ areaHa: undefined })]);
  assert.equal(bare.totalUsd, 0);
  assert.match(bare.notes[0]!.text, /planted area/);
  const tight = referenceValue([trees({ areaHa: 0.1 })]);
  assert.equal(tight.lines[0]!.units, 310);
  assert.equal(tight.lines[0]!.factor, 0.75);
  assert.ok(tight.notes.some((n) => n.code === "capped" && !n.noPrice));
  assert.equal(referenceValue([trees({ areaHa: 0.4 })], { adjacentToHabitat: true }).lines[0]!.factor, undefined, "next to living nature");
  assert.equal(referenceValue([trees({ areaHa: 2 })], { esm: 1.3 }).lines[0]!.factor, 1.3);
});

test("land and the plants on it are paid once; land needs a full year of care", () => {
  const land = act("hectares_restored", 1, { startedOn: "2024-01-01", checkedOn: "2026-01-01" }); // 380
  const both = referenceValue([land, trees({ areaHa: 1 })]); // plants: 574
  assert.deepEqual(both.lines.map((l) => l.actionType), ["trees_planted"]);
  assert.deepEqual(referenceValue([land, trees({ areaHa: 1, living: 100 })]).lines.map((l) => l.actionType), ["hectares_restored"]);
  const early = referenceValue([act("hectares_restored", 5, { startedOn: "2026-01-01", checkedOn: "2026-12-31" })]);
  assert.deepEqual([early.lines.length, early.notes[0]!.code], [0, "too_early"]);
  assert.equal(referenceValue([act("hectares_restored", 5, { startedOn: "2010-01-01", checkedOn: "2026-12-31" })]).lines[0]!.units, 15, "three years at most");
});

test("a registered carbon project has no price here, the rest of the report has", () => {
  for (const registry of [{ standard: "verra" }, { standard: "other", serial: "X-1" }]) {
    assert.deepEqual(referenceValue([trees(), act("hectares_restored", 2, YEAR), act("waste_collected_kg", 10)], { registry }).lines.map((l) => l.actionType), ["waste_collected_kg"]);
  }
  assert.equal(referenceValue([trees()], { registry: { standard: "none" } }).lines.length, 1);
});

test("lessons: hours and leaders are part of the equation", () => {
  const lesson = (n: number, more: Partial<ExtractedActionV02> = {}) => price([act("students_taught", n, { kind: "extra", hours: 2, ...more })]).totalUsd;
  assert.equal(lesson(500), 18);
  assert.equal(lesson(500, { leaders: 10 }), 180);
  assert.equal(lesson(30, { hours: undefined }), 0);
  assert.equal(lesson(500, { kind: "school" }), 0);
  assert.equal(lesson(30, { kind: undefined }), 0);
  const twice = referenceValue([act("students_taught", 25, { kind: "extra", hours: 2 }), act("workshops_held", 1, { kind: "extra", people: 25, hours: 2 })]);
  assert.deepEqual(twice.lines.map((l) => l.actionType), ["students_taught"]);
});

test("what is easy to abuse has no price", () => {
  const nothing = (a: ExtractedActionV02) => assert.equal(price([a]).totalUsd, 0, JSON.stringify(a));
  nothing(act("wildlife_released", 1000, { kind: "bred" }));
  nothing(act("animals_treated", 100, { kind: "parasites" }));
  nothing(act("meals_provided", 1000, { kind: "regular" }));
  nothing(act("medical_kits_distributed", 40, { kind: "hygiene", items: 2 }));
  nothing(act("medical_kits_distributed", 40, { kind: "first_aid", items: 6 }));
  nothing(act("community_events_held", 3));
  nothing(act("women_empowered", 30));
  nothing({ actionType: "wells_dug", quantity: 3, unit: "wells" });
  nothing({ actionType: "constructor", quantity: 3, unit: "x" });
  nothing(act("books_distributed", 10, { kind: "constructor" }));
});

test("one animal, one help: rescue includes treatment", () => {
  const units = (rescued: number, treated: number) => referenceValue([act("animals_rescued", rescued), act("animals_treated", treated, { kind: "illness" })]).lines.map((l) => [l.actionType, l.units]);
  assert.deepEqual(units(10, 60), [["animals_rescued", 10], ["animals_treated", 50]]);
  assert.deepEqual(units(10, 10), [["animals_rescued", 10]]);
});

test("meals and packs for the same families are paid once; new and used books have their own lines", () => {
  assert.deepEqual(referenceValue([act("meals_provided", 100, { kind: "free" }), act("families_supported", 50, { kind: "food" })]).lines.map((l) => l.actionType), ["families_supported"]);
  assert.deepEqual(referenceValue([act("books_distributed", 10, { kind: "new" }), act("books_distributed", 20, { kind: "used" })]).lines.map((l) => l.usd), [5, 2]);
  assert.equal(unitPrice("books_distributed"), null);
});

test("splitting a report into lines gains nothing, and a million is the limit", () => {
  assert.equal(price([act("animals_sterilized", 20), act("animals_sterilized", 20)]).totalUsd, price([act("animals_sterilized", 40)]).totalUsd);
  assert.equal(price([trees({ quantity: 500, areaHa: 0.4, living: 410 }), trees({ quantity: 500, areaHa: 0.4, living: 410 })]).totalUsd, price([trees()]).totalUsd);
  assert.equal(price([act("meals_provided", 5_000_000, { kind: "free" })]).baseUsd, 650_000);
});

test("costs still raise the price by half at most, level 0 has no price", () => {
  const cost = { currency: "USD", volunteerHours: 0, hourlyValue: 0, spent: { other: 10_000 } };
  assert.equal(price([act("animals_rescued", 10)], "P4", {}, cost).totalUsd, 750);
  assert.equal(price([act("animals_rescued", 10)], "P4").perEditionUsd, 5);
  assert.equal(priceImpact({ impactValue: 5, actions: [act("animals_rescued", 10)] }, "P0"), null);
  assert.throws(() => priceImpact({ impactValue: 5 }, "P4", null, 1, U), /actions/);
});

test("a listing priced by the model of 26 December repeats its price", () => {
  const actions = [act("waste_collected_kg", 100), act("students_taught", 30)];
  const iv = { ...computeImpactValueV02(actions), actions };
  const old = priceImpact(iv, "P4", null, 100, priceModelOf("v0.3-reference-2026-12")!)!;
  assert.deepEqual([old.totalUsd, old.modelVersion], [36, PRICE_MODEL_VERSION_V03]);
  assert.equal(priceModelOf(U), U);
});

test("days are real days, years are full years", () => {
  assert.ok(isIsoDay("2024-02-29") && !isIsoDay("2025-02-29") && !isIsoDay("2026-13-01") && !isIsoDay("yesterday") && !isIsoDay(null));
  assert.equal(fullYears("2024-02-29", "2025-02-28"), 0);
  assert.equal(fullYears("2024-02-29", "2025-03-01"), 1);
  assert.equal(fullYears("2026-01-01", "2025-01-01"), 0);
});

test("details from outside: only those of this work, in their types and sizes, never ahead of today", () => {
  const today = "2026-12-27";
  const all = { kind: "extra", hours: 40, leaders: 2, people: 9, living: 5, areaHa: 1, startedOn: "2025-01-01", checkedOn: "2026-01-01", days: 3, items: 5, bags: 7, price: 1 };
  assert.deepEqual(readDetails("students_taught", all, today), { kind: "extra", hours: 40, leaders: 2 });
  assert.deepEqual(readDetails("animals_rescued", all, today), {});
  assert.deepEqual(readDetails("constructor", all, today), {});
  assert.deepEqual(readDetails("trees_planted", { ...all, checkedOn: "2027-01-01", startedOn: "1200-01-01", living: 0 }, today), { areaHa: 1, living: 0, people: 9, days: 3 });
  assert.deepEqual(readDetails("students_taught", { kind: "toString", hours: "40", leaders: -1 }, today), {});
  assert.deepEqual(readDetails("students_taught", { hours: 1001, leaders: Infinity }, today), {});
  for (const t of [...Object.keys(ACTION_DETAILS), ...Object.keys(WORK_KINDS)]) assert.ok(ACTION_WEIGHTS_V02[t], t);
  for (const t of Object.keys(WORK_KINDS)) assert.ok(ACTION_DETAILS[t]!.priced.includes("kind"), t);
});

test("the answers about an action read as words, only those of its own kind of work", () => {
  assert.equal(detailsText({ actionType: "students_taught", quantity: 30, unit: "students", kind: "extra", hours: 40, bags: 3 }), "Free, outside regular school, hours of one person: 40");
  assert.equal(detailsText({ actionType: "trees_planted", quantity: 1000, unit: "trees", living: 0, startedOn: "2025-06-01" }), "0 alive at the last count, started 2025-06-01");
  assert.equal(detailsText({ actionType: "animals_adopted", quantity: 2, unit: "animals" }), "");
});
