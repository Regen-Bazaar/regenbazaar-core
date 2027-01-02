import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWeight, wasteClaim } from "../src/weight-check.ts";
import type { ExtractedActionV02 } from "../src/types-v02.ts";

const line = (quantity: number, more: Partial<ExtractedActionV02> = {}): ExtractedActionV02 => ({ actionType: "waste_collected_kg", quantity, unit: "kg", ...more });
const check = (a: ExtractedActionV02[], hours?: number) => checkWeight(wasteClaim(a, hours)!);

test("50 kg in 1 h 20 min: too much for one person, possible for two", () => {
  assert.equal(check([line(50, { people: 1, hours: 4 / 3 })]).verdict, "high");
  assert.equal(check([line(50, { people: 2, hours: 4 / 3 })]).verdict, "fast");
  const unknown = check([line(50, { hours: 4 / 3, bags: 20 })]);
  assert.equal(unknown.verdict, "high");
  assert.equal(unknown.peopleNeeded, 2);
  assert.equal(unknown.byBags!.over, false);
  assert.deepEqual(unknown.byBags!.usual.map(Math.round), [48, 104]);
});

test("60 kg in 3 bags is too much; 50 kg in 20 bags fits", () => {
  assert.equal(check([line(60, { bags: 3 })]).verdict, "high");
  assert.equal(check([line(50, { bags: 20 })]).verdict, "fits");
});

test("the usual pace fits, nothing to check against is said openly", () => {
  assert.equal(check([line(50, { people: 5, hours: 2 })]).verdict, "fits");
  assert.equal(check([line(50)]).verdict, "unknown");
});

test("lines and units are added up", () => {
  const c = wasteClaim([line(0.1, { unit: "t", people: 2, hours: 2, wasteTo: "recycling" }), line(20, { bags: 4, wasteTo: "burned" })])!;
  assert.equal(c.kg, 120);
  assert.equal(c.personHours, 4);
  assert.equal(c.bags, 4);
  assert.deepEqual(c.places, ["recycling", "burned"]);
});

test("volunteer hours of the cost count only when the report is this cleanup alone", () => {
  assert.equal(check([line(50)], 4).verdict, "fast");
  assert.equal(check([line(50), { actionType: "trees_planted", quantity: 10, unit: "trees" }], 4).verdict, "unknown");
});

test("a report without a cleanup has nothing to check", () => {
  assert.equal(wasteClaim([{ actionType: "trees_planted", quantity: 10, unit: "trees", people: 3, hours: 2 }]), null);
  assert.equal(wasteClaim([]), null);
});

test("a line with our estimate is left out of the comparison it came from, the other lines are still checked", () => {
  const fromBags = line(2.4, { bags: 1, weightFrom: "bags" });
  const c = check([line(100, { bags: 1 }), fromBags]);
  assert.deepEqual([c.verdict, c.byBags!.limit], ["high", 15]);
  assert.equal(check([fromBags]).verdict, "unknown");
  const t = check([line(100, { people: 1, hours: 1 }), line(18, { people: 5, hours: 2, weightFrom: "time" })]);
  assert.deepEqual([t.verdict, t.byTime!.limit], ["high", 28]);
});
