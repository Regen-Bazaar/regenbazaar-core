// Could the people named in a report have done this much? (owner, 2026-12-27) Shown to the validator next to the number.
// It never changes a score or a price: a person decides. Waste has its own check (weight-check.ts).
import type { ExtractedActionV02 } from "./types-v02.ts";

/** Seedlings one person plants in a day when the holes are ready (FAO, Philippines). */
export const PLANTS_PER_PERSON_DAY = 100;
/** Animals one vet sterilises in a day: 17 on average (Sri Lanka 2026); twice that is worth a look. The same for treatment. */
export const ANIMALS_PER_VET_DAY = { usual: 17, look: 35 } as const;
export const MEALS_PER_PERSON_DAY = 3;

export interface WorkFlag {
  code: string;
  actionType: string;
  title: string;
  text: string;
}

const pos = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
const n = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** What is worth a look in the numbers of a report. `volunteerHours` of the declared costs stand in for people and days. */
export function checkWork(actions: ExtractedActionV02[], volunteerHours?: number | null): WorkFlag[] {
  const list = Array.isArray(actions) ? actions : [];
  const out: WorkFlag[] = [];
  const add = (code: string, a: ExtractedActionV02, title: string, text: string) => out.push({ code, actionType: a.actionType, title, text });
  for (const a of list) {
    const q = pos(a?.quantity);
    if (!q) continue;
    if (typeof a.living === "number" && a.living > q) add("living_over", a, "More alive than planted", `${n(a.living)} alive of ${n(q)} planted. No more than the planted number is counted.`);
    if (a.actionType === "trees_planted" || a.actionType === "mangroves_planted") {
      const own = pos(a.people) * pos(a.days);
      const personDays = own || (list.length === 1 ? pos(volunteerHours) / 8 : 0);
      const most = personDays * PLANTS_PER_PERSON_DAY;
      if (personDays && q > most) add("planting_fast", a, "More plants than people usually plant", `${n(q)} plants in ${n(personDays)} days of work. One person usually plants up to ${PLANTS_PER_PERSON_DAY} a day, ${n(most)} in this time.`);
    }
    if ((a.actionType === "animals_sterilized" || a.actionType === "animals_treated") && pos(a.days)) {
      const vetDays = pos(a.days) * (pos(a.leaders) || 1);
      if (q / vetDays >= ANIMALS_PER_VET_DAY.look) {
        const usual = a.actionType === "animals_sterilized" ? ` One vet usually sterilises about ${ANIMALS_PER_VET_DAY.usual} a day.` : "";
        add("vets_fast", a, "More animals than vets usually manage", `${n(q / vetDays)} animals a day for one vet.${pos(a.leaders) ? "" : " How many vets worked is not said."}${usual}`);
      }
    }
    if (a.actionType === "meals_provided" && pos(a.people) && pos(a.days) && q > a.people! * a.days! * MEALS_PER_PERSON_DAY) {
      add("meals_over", a, "More meals than people eat", `${n(q)} meals for ${n(a.people!)} people in ${n(a.days!)} ${a.days === 1 ? "day" : "days"}: more than ${MEALS_PER_PERSON_DAY} a day for each.`);
    }
    if ((a.actionType === "families_supported" || a.actionType === "medical_kits_distributed") && pos(a.people) && a.people! < q) {
      add("kits_over", a, "Fewer people than kits", `${n(q)} given out, ${n(a.people!)} received them. Usually one goes to one.`);
    }
  }
  const has = (t: string) => list.find((a) => a?.actionType === t);
  const treated = has("animals_treated");
  if (treated && has("animals_vaccinated")) add("treated_vaccinated", treated, "Treated and vaccinated animals", "Check that a vaccinated animal is not counted a second time as treated.");
  return out;
}
