import { test } from "node:test";
import assert from "node:assert/strict";
import { computeImpactValueV02 } from "../src/score-v02.ts";
import { computePriceV02, PRICE_MODEL_VERSION_V02 } from "../src/price-v02.ts";
import { priceImpact as priceBy, priceModelOf, PRICE_MODEL_VERSION_V03, type PriceModel } from "../src/price-v03.ts";
import type { ProofLevel } from "../src/proof.ts";

// The model of 26 December: impacts listed with it are repeated by it.
const priceImpact = (iv: Parameters<typeof priceBy>[0], level: Parameters<typeof priceBy>[1], cost?: Parameters<typeof priceBy>[2], editions?: number, model: PriceModel = PRICE_MODEL_VERSION_V03) => priceBy(iv, level, cost, editions, model);

const LEVELS: ProofLevel[] = ["P1", "P2", "P3", "P4"];
const waste = (kg: number, more: object = {}) => ({ actionType: "waste_collected_kg", quantity: kg, unit: "kg", ...more });
const prices = (kg: number, cost?: Parameters<typeof priceImpact>[2]) => LEVELS.map((l) => priceImpact(computeImpactValueV02([waste(kg)]), l, cost)!.totalUsd);
const near = (got: number[], want: number[]) => got.forEach((g, i) => assert.ok(Math.abs(g - want[i]!) < 0.006, `${got} is not ${want}`));

const baht = { currency: "THB", volunteerHours: 0, hourlyValue: 0, spent: { other: 550 } };

test("the two first cleanups cost what the approved table says", () => {
  near(prices(50, baht), [13.5, 18, 20.25, 22.5]);
  near(prices(25, baht), [6.75, 9, 10.125, 11.25]);
  near(prices(50), [9, 12, 13.5, 15]);
});

test("points stay those of v0.2; the time and the bags do not change score or price", () => {
  const bare = computeImpactValueV02([waste(50)]);
  assert.equal(bare.impactValue, 2.5);
  const full = computeImpactValueV02([waste(50, { people: 2, hours: 1.5, bags: 20, wasteTo: "recycling" })]);
  assert.deepEqual(full, bare);
});

test("an action without a reference price costs the same as in v0.2", () => {
  const iv = computeImpactValueV02([{ actionType: "students_taught", quantity: 30, unit: "students" }]);
  for (const l of LEVELS) {
    assert.equal(priceImpact(iv, l, baht, 100)!.totalUsd, computePriceV02(iv.impactValue, l, baht, 100)!.totalUsd);
    assert.equal(priceImpact(iv, l, baht, 100)!.perEditionUsd, computePriceV02(iv.impactValue, l, baht, 100)!.perEditionUsd);
  }
});

test("a mixed report: the waste by the kilogram, the rest by the point", () => {
  const both = computeImpactValueV02([waste(100), { actionType: "students_taught", quantity: 30, unit: "students" }]);
  const taught = computeImpactValueV02([{ actionType: "students_taught", quantity: 30, unit: "students" }]).impactValue;
  const p = priceImpact(both, "P4")!;
  assert.ok(Math.abs(p.totalUsd - (30 + taught)) < 0.001);
  assert.deepEqual(p.parts, [{ actionType: "waste_collected_kg", units: 100, unit: "kg", unitUsd: 0.3, usd: 30 }]);
  assert.ok(Math.abs(p.otherPoints - taught) < 0.001);
});

test("place sensitivity multiplies the quantity, once", () => {
  assert.equal(priceImpact(computeImpactValueV02([waste(100)], { esm: 1.3 }), "P4")!.totalUsd, 39);
});

test("recycled plastic alone gets the price of collected waste; next to collected waste it is not paid twice", () => {
  const alone = priceImpact(computeImpactValueV02([{ actionType: "plastic_recycled_kg", quantity: 100, unit: "kg" }]), "P4")!;
  assert.ok(Math.abs(alone.totalUsd - 30.105) < 0.001, String(alone.totalUsd));
  const with_ = priceImpact(computeImpactValueV02([waste(100), { actionType: "plastic_recycled_kg", quantity: 100, unit: "kg" }]), "P4")!;
  assert.ok(Math.abs(with_.totalUsd - 30.105) < 0.001, String(with_.totalUsd));
});

test("a listing priced with v0.2 reproduces its price; an unknown version is not guessed", () => {
  const iv = computeImpactValueV02([waste(50)]);
  const old = priceImpact(iv, "P2", baht, 100, PRICE_MODEL_VERSION_V02)!;
  assert.equal(old.totalUsd, computePriceV02(2.5, "P2", baht, 100)!.totalUsd);
  assert.equal(old.modelVersion, PRICE_MODEL_VERSION_V02);
  assert.equal(priceImpact(iv, "P2")!.modelVersion, PRICE_MODEL_VERSION_V03);
  assert.equal(priceModelOf(PRICE_MODEL_VERSION_V02), PRICE_MODEL_VERSION_V02);
  assert.equal(priceModelOf("v0.1"), null);
  assert.equal(priceModelOf(null), null);
});

test("P0, a missing breakdown and a zero score are safe", () => {
  const iv = computeImpactValueV02([waste(50)]);
  assert.equal(priceImpact(iv, "P0"), null);
  assert.equal(priceImpact(iv, null), null);
  assert.equal(priceImpact({ impactValue: 2.5 }, "P4")!.totalUsd, 2.5);
  assert.equal(priceImpact(computeImpactValueV02([]), "P4")!.totalUsd, 0);
});
