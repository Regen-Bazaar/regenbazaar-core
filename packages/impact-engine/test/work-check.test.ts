import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWork } from "../src/work-check.ts";

const codes = (a: Parameters<typeof checkWork>[0], h?: number) => checkWork(a, h).map((f) => f.code);

test("a number that people could not have done is worth a look; an ordinary one is not", () => {
  const trees = { actionType: "trees_planted", quantity: 1000, unit: "trees" };
  assert.deepEqual(codes([{ ...trees, people: 5, days: 2 }]), []);
  assert.deepEqual(codes([{ ...trees, people: 4, days: 2 }]), ["planting_fast"]);
  assert.deepEqual(codes([trees]), [], "nothing said, nothing flagged");
  assert.deepEqual(codes([trees], 40), ["planting_fast"], "declared volunteer hours stand in");
  assert.deepEqual(codes([{ ...trees, living: 1200 }]), ["living_over"]);
  const dogs = { actionType: "animals_sterilized", quantity: 70, unit: "animals" };
  assert.deepEqual(codes([{ ...dogs, days: 2, leaders: 2 }]), []);
  assert.deepEqual(codes([{ ...dogs, days: 2 }]), ["vets_fast"]);
  assert.match(checkWork([{ ...dogs, days: 2 }])[0]!.text, /not said/);
});

test("meals, packs and kits go with the people who got them", () => {
  assert.deepEqual(codes([{ actionType: "meals_provided", quantity: 90, unit: "meals", people: 30, days: 1 }]), []);
  assert.deepEqual(codes([{ actionType: "meals_provided", quantity: 91, unit: "meals", people: 30, days: 1 }]), ["meals_over"]);
  assert.deepEqual(codes([{ actionType: "families_supported", quantity: 50, unit: "families", people: 40 }]), ["kits_over"]);
  assert.deepEqual(codes([{ actionType: "animals_treated", quantity: 5, unit: "animals" }, { actionType: "animals_vaccinated", quantity: 5, unit: "animals" }]), ["treated_vaccinated"]);
  assert.deepEqual(checkWork(null as never), []);
});
