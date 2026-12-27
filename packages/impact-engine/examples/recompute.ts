// Recompute an Impact Value and a first-sale price from the actions of an impact.
//   node --experimental-strip-types examples/recompute.ts                  the sample below
//   node --experimental-strip-types examples/recompute.ts my-impact.json   your own file, same shape
import { readFileSync } from "node:fs";
import { PRICE_MODEL_NOW, computeImpactValueV02, priceImpact, priceModelOf, type ExtractedActionV02, type ImpactContextV02, type ProofLevel } from "../src/index.ts";

interface Input {
  actions: ExtractedActionV02[];
  context?: ImpactContextV02;
  proofLevel: ProofLevel;
  /** The price model stored with a listed impact, "v0.3-units-2026-12" for example. Without it: the current one. */
  priceModel?: string;
}

const sample: Input = {
  actions: [
    { actionType: "waste_collected_kg", quantity: 380, unit: "kg" },
    { actionType: "students_taught", quantity: 30, unit: "students", kind: "extra", hours: 2 },
  ],
  proofLevel: "P2",
};

const file = process.argv[2];
const input: Input = file ? JSON.parse(readFileSync(file, "utf8")) : sample;
const score = computeImpactValueV02(input.actions, input.context);
for (const r of score.breakdown) {
  console.log(`${r.actionType}: ${r.units} ${r.scoredUnit} x AW ${r.aw} x SM ${r.sm} x ESM ${r.esm} x S ${r.s} = ${r.raw}`);
}
for (const f of score.flags) console.log(`flag ${f.code}: ${f.detail}`);
console.log(`Impact Value: ${score.impactValue} (${score.tablesVersion})`);
const model = input.priceModel === undefined ? PRICE_MODEL_NOW : priceModelOf(input.priceModel);
if (!model) throw new Error(`unknown price model ${input.priceModel}`);
const price = priceImpact({ ...score, actions: input.actions, context: input.context }, input.proofLevel, null, 1, model);
for (const n of price?.notes ?? []) console.log(`${n.actionType}: ${n.text}`);
console.log(price ? `Price at ${input.proofLevel}, no declared costs: $${price.totalUsd} (${price.modelVersion})` : `${input.proofLevel} cannot be listed`);
