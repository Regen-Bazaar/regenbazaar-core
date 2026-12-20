# ESM layers (environmental sensitivity suggestions)

The validator confirms ESM (1.0 to 1.3) for environment actions. To help, the server checks the site
coordinates against open map layers and suggests a value. Only layers whose licence allows commercial use
with attribution are used.

| Layer | Licence | Suggested ESM inside |
|---|---|---|
| Global Mangrove Watch (extent) | CC BY 4.0 | 1.3 |
| Allen Coral Atlas (reef extent) | CC BY 4.0 | 1.3 |
| Hansen / UMD Global Forest Change (tree cover, not lost) | CC BY 4.0 | 1.2 |
| RESOLVE Ecoregions 2017 (for context, no bonus by default) | CC BY 4.0 | 1.0 |
| OpenStreetMap protected areas (own extract, not the public Overpass API) | ODbL | 1.2 |

Not used: WDPA / Protected Planet, IUCN Red List, KBA, IBAT (their terms forbid commercial use). A test in
`packages/impact-engine/test/esm-layers.test.ts` fails if code calls their APIs.

Attribution for every layer is listed on https://app.regenbazaar.com/methodology#sources.
