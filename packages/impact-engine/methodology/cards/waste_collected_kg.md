# Waste collected (`waste_collected_kg`)

Methodology v0.2, Community layer. Domain: environment. Part of Regen Bazaar's own relative index; not a certification.

| Field | Value |
|---|---|
| Definition and unit | Mass of waste removed from the environment, in kg. Unit definitions: Verra Plastic Standard Waste Collection Credit (1 t plastic), OBP (1 kg ocean-bound plastic), BVRio CCM v2.0 (1 t any solid waste). Evidence schema: Ocean Conservancy ICC data card, NOAA MDMAP. |
| Input unit / scored unit | kg / kg |
| What the weight represents | Pollution removed from beaches, rivers and streets per kg. No public source values litter removal against carbon. |
| Weight (points per kg) | 0.05 |
| Anchor | None (v0.1 value 0.05 per kg kept). Implies 1 t of litter = 50 tCO2e-equivalent points, likely high relative to carbon. |
| Calculation | kg × 0.05 × ESM. Tonnes, grams and pounds are converted to kg first; When no weight is given it is estimated from the bags, their size and what was in them, or from the people and the time, and shown as an estimate. |
| Status | assumption (needs check). Source: v0.1 value; unit per Verra Plastic / OBP / BVRio definitions, value needs check |
| Multipliers | SM (area factor): no, 1.0. ESM: yes, 1.0–1.3. Domain coefficient k: 1.0 (categories not compared) |
| Sensitivity (±50%) | unstable (ranking moves at −50%: 7, at +50%: 3) |
| Five Dimensions rubric | depth 1, duration 1, vulnerability 2 → product 2; rubric-implied weight 0.09 (1.80× current) |
| Proof that fits | P1 public post; P2 geotagged photos of bags and scale, two independent posts; P3 local authority or beach manager confirmation; P4 weighbridge or collection-point receipt. |
| SDG tags (contributes to) | SDG-12, SDG-14 |
| v0.1 value | 0.05 per kg |

## When no weight is given

The weight is then estimated for each cleanup from what is known about it, and every page calls it an estimate
(`src/weight-estimate.ts`):

- **Bags known** (the maker's number, otherwise the bags seen in the photos): bags × size × weight per litre, at most 15 kg a bag.
- **Size:** 30, 60 or 120 litres, chosen by the maker or read from a photo; 60 when nobody knows.
- **Weight per litre:** 0.04 kg for light waste (empty bottles, cans, packaging: US EPA 2016, commingled containers, 67 lb a
  cubic yard); 0.16 for mixed household waste (US EPA 2016, 250 to 300 lb a cubic yard); 0.10 in between is our assumption.
  Light unless the photos show otherwise, so the usual bag of 60 litres counts as 2.4 kg, the same as the Marine Conservation
  Society's average of September 2025 (3,516 kg in 1,494 bags).
- **No bags:** people × hours × 1.8 kg (Tangaroa Blue, Western Australia 2024-25). Published paces run from 0.3 to about 10 kg an
  hour, so this is the weakest estimate. One person when the number of people is not known.
- At most 100 kg without the maker's own number of bags. Nothing known: no estimate, the maker is asked.

An estimate fits proof level 2 at most. People and time are still compared with an estimate made from bags.

## Open questions for experts

- Weight of mixed waste per litre of a hand-filled bag (0.10 is our assumption).

- Value of 1 kg of litter removed relative to 1 tCO2e.
- Different values for plastic and other waste?
- Beaches refill: should repeated cleanups of the same site count fully?
