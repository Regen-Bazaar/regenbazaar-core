import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateText, estimateWeight, withEstimate } from "../src/weight-estimate.ts";
import { checkWeight, wasteClaim } from "../src/weight-check.ts";
import { computeImpactValueV02 } from "../src/score-v02.ts";
import { detailsText, readDetails } from "../src/details.ts";
import type { ExtractedActionV02 } from "../src/types-v02.ts";

const line = (more: Partial<ExtractedActionV02>): ExtractedActionV02 => ({ actionType: "waste_collected_kg", quantity: 0, unit: "kg", ...more });
const kg = (more: Partial<ExtractedActionV02>) => estimateWeight(line(more))?.kg ?? null;

test("bags: their number, their size and what was in them each change the weight", () => {
  assert.equal(kg({ bags: 14, bagLitres: 60 }), 34, "DeCleanup #10: the maker wrote 33.73 kg");
  assert.equal(kg({ bags: 20 }), 48, "DeCleanup #0: the maker wrote 50 kg");
  assert.equal(kg({ bags: 1 }), 2.4);
  assert.equal(kg({ bags: 20, bagLitres: 30 }), 24);
  assert.equal(kg({ bags: 20, bagLitres: 120 }), 96);
  assert.equal(kg({ bags: 20, bagLitres: 60, wasteLoad: "heavy" }), 192);
  assert.equal(kg({ bags: 2, bagLitres: 120, wasteLoad: "heavy" }), 30, "15 kg a bag at most");
});

test("an unknown size widens the spread", () => {
  const spread = (e: ReturnType<typeof estimateWeight>) => [e!.low, e!.high];
  assert.deepEqual(spread(estimateWeight(line({ bags: 20 }))), [24, 96]);
  assert.deepEqual(spread(estimateWeight(line({ bags: 20, bagLitres: 60 }))), [36, 72]);
});

test("the maker's bags go before the photos, the photos before the time; without the maker's bags 100 kg at most", () => {
  assert.equal(estimateWeight(line({ bags: 5, seenBags: 9, people: 3, hours: 2 }))!.from, "bags");
  assert.equal(estimateWeight(line({ seenBags: 9, people: 3, hours: 2 }))!.from, "photos");
  assert.equal(kg({ people: 5, hours: 2 }), 18);
  assert.equal(kg({ hours: 2 }), 3.6, "one person when nobody says how many");
  assert.equal(kg({ seenBags: 300 }), 100);
  assert.equal(kg({ people: 500, hours: 8 }), 100);
  assert.equal(kg({ people: 5 }), null);
  assert.equal(kg({}), null);
  assert.equal(estimateWeight({ actionType: "trees_planted", bags: 5 }), null);
});

test("the estimate is called one in words and in the score", () => {
  assert.equal(estimateText(estimateWeight(line({ bags: 20 }))!), "20 bags, taken as 60 litres each, light waste");
  assert.equal(estimateText(estimateWeight(line({ seenBags: 1, bagLitres: 30 }))!), "about 1 bag seen in the photos, 30 litres each, light waste");
  assert.equal(estimateText(estimateWeight(line({ people: 1, hours: 1.5 }))!), "1 person for 1.5 hours");
  const a = withEstimate(line({ bags: 20 }))!;
  assert.deepEqual([a.quantity, a.unit, a.weightFrom], [48, "kg", "bags"]);
  assert.equal(computeImpactValueV02([a]).breakdown[0]!.estimated, true);
  assert.equal("estimated" in computeImpactValueV02([line({ quantity: 48 })]).breakdown[0]!, false);
  assert.equal(detailsText(line({ bags: 20, bagLitres: 60, weightFrom: "bags" })), "bags: 20, litres in one bag: 60");
  assert.equal(detailsText(line({ seenBags: 9, bagLitres: 60 })), "", "what only we read is not the maker's answer");
});

test("an estimate is not checked against what it was made from", () => {
  const check = (more: Partial<ExtractedActionV02>) => checkWeight(wasteClaim([withEstimate(line(more))!])!);
  const c = check({ bags: 20, people: 1, hours: 4 / 3 });
  assert.equal(c.byBags, null);
  assert.equal(c.verdict, "high", "48 kg in 1 h 20 min is too much for one person");
  assert.equal(check({ people: 5, hours: 2 }).verdict, "unknown");
});

test("only the known sizes, kinds of waste and sources are read", () => {
  const read = (raw: Record<string, unknown>) => readDetails("waste_collected_kg", raw, "2027-01-02");
  assert.deepEqual(read({ bagLitres: 60, wasteLoad: "mixed", weightFrom: "photos", seenBags: 4 }), { bagLitres: 60, wasteLoad: "mixed", weightFrom: "photos", seenBags: 4 });
  assert.deepEqual(read({ bagLitres: 61, wasteLoad: "toString", weightFrom: "me", seenBags: -1 }), {});
  assert.deepEqual(readDetails("trees_planted", { bagLitres: 60, weightFrom: "bags" }, "2027-01-02"), {});
});
