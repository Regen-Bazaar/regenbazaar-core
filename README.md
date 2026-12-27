<p align="center"><a href="https://app.regenbazaar.com"><img src="https://raw.githubusercontent.com/Regen-Bazaar/.github/main/profile/images/hero.jpg" width="100%" alt="Regen Bazaar: impact makers tokenize and list finished work, impact buyers buy and support it. On Celo and Arbitrum."></a></p>

<h1 align="center">Regen Bazaar core</h1>
<p align="center"><b>The smart contracts and the scoring formula behind Regen Bazaar, a marketplace for tokenized real-world impact.</b></p>
<p align="center">
  <a href="https://app.regenbazaar.com"><b>App</b></a> ·
  <a href="https://app.regenbazaar.com/guide">Guide</a> ·
  <a href="https://app.regenbazaar.com/methodology">How impact is scored</a> ·
  <a href="#contracts">Contracts</a> ·
  <a href="#recompute-a-score">Recompute a score</a>
</p>

On Regen Bazaar an impact maker (a foundation, a community or one person) describes work already done, such as a beach
cleanup or a class for children. A validator checks the proof, and the impact is sold in 100 editions called tRWI
(tokenized real-world impact). The contracts here take the payment, issue the editions and pay the people who did the
work. The formula here gives the impact its score, the Impact Value (IV), and its first-sale price.

With this repository you can read the contracts and the formula, run their tests and recompute a score. The app built
around this core (site, proof checks, partner programme) is developed in a private repository. The contracts are live on
Celo and Arbitrum One; sales are not open yet.

## What is here

| Folder | What | Licence |
|---|---|---|
| [`packages/contracts`](packages/contracts) | Solidity contracts of all generations, tests, ABIs, deployed addresses | [MIT](LICENSE-MIT) |
| [`packages/impact-engine`](packages/impact-engine) | Impact Value, proof levels, price. TypeScript, no dependencies | [AGPL-3.0-or-later](LICENSE-AGPL-3.0) |
| [`packages/impact-engine/methodology`](packages/impact-engine/methodology) | The methodology in words: [v0.2](packages/impact-engine/methodology/v0.2.md), a [card for each of the 35 actions](packages/impact-engine/methodology/cards/README.md), [changelog](packages/impact-engine/methodology/CHANGELOG.md) | [CC BY 4.0](LICENSE-CC-BY-4.0), credit "Regen Bazaar" |

The contracts are MIT so that anyone can build on them. The formula is AGPL: a service that runs a changed formula has to
show its version.

## Recompute a score

```
IV                                = Σ units × AW × SM × ESM × S
price in USD                      = Σ units × price of one unit × P × E
```

`AW` is the weight of one unit of an action, `SM` the area factor, `ESM` the sensitivity of the place, `S` the share that
survives (planted coral, for example). `P` is the factor of the proof level, from P1 (a public link) to P4 (a third-party
measurement), and `E` rises to at most 1.5 with the declared costs of the work. A unit of the price is a
kilogram of waste, a living tree, an animal or an hour of one student:
[the table](packages/impact-engine/methodology/v0.2.md#price) names the source of each price. Many weights are still our
own assumptions, and each [card](packages/impact-engine/methodology/cards/README.md) says which ones.

You need Node 22.6 or newer.

```bash
cd packages/impact-engine
npm run example
```

The sample is a cleanup of 380 kg and a two-hour lesson for 30 students:

```
waste_collected_kg: 380 kg x AW 0.05 x SM 1 x ESM 1 x S 1 = 19
students_taught: 30 students x AW 0.2 x SM 1 x ESM 1 x S 1 = 6
Impact Value: 25 (v0.2-community-2026-09)
Price at P2, no declared costs: $99.84 (v0.3-units-2026-12)
```

To check an impact from the marketplace, take its `actions`, `context` and `proofLevel` from the public catalogue
([`/api/impact`](https://app.regenbazaar.com/api/impact)), put them in a JSON file shaped like the sample in
[`examples/recompute.ts`](packages/impact-engine/examples/recompute.ts) and pass the file name to the script. Impacts whose
methodology version starts with `v0.1` use the older formula, `computeImpactValue` in `src/score.ts`.
Impacts listed before 27 December 2026 keep the price of that time: add `"priceModel": "v0.2-iv-cost-2026-10"` to the file.

The script repeats the arithmetic. Two inputs come from elsewhere: an AI model lists the actions from the impact maker's text, and
a person sets the proof level after looking at the evidence.

## Contracts

The app uses generation 5 on Celo and Arbitrum One. The test-network sets below it ran in our public beta and
stay here as a record, with example purchases. Each contract keeps its own version number. Full records with addresses and
roles: [`packages/contracts/deployments`](packages/contracts/deployments).

**Generation 5 on Celo mainnet (42220) and Arbitrum One (42161)**, deployed on 23 December 2026, paid in Circle USDC,
source verified on [Sourcify](https://sourcify.dev) (exact match). Sales are not open yet.

| Contract | Celo (42220) | Arbitrum One (42161) |
|---|---|---|
| RegenPrimarySaleV4 | [`0x60665E17f9b2C43a18A061dC633b444dbcc89399`](https://repo.sourcify.dev/42220/0x60665E17f9b2C43a18A061dC633b444dbcc89399) | [`0x6Cf30Bc0C45FD13749A8cEd5f42212fcb8FE4Cf4`](https://repo.sourcify.dev/42161/0x6Cf30Bc0C45FD13749A8cEd5f42212fcb8FE4Cf4) |
| TRWIV5 (ERC-1155, UUPS proxy) | [`0x9d144d2E8A4f5F6290AD6e10A480deEC175A46bE`](https://repo.sourcify.dev/42220/0x9d144d2E8A4f5F6290AD6e10A480deEC175A46bE) | [`0x12acca70ccF536B7059f010B1BE26401A6f53cfe`](https://repo.sourcify.dev/42161/0x12acca70ccF536B7059f010B1BE26401A6f53cfe) |
| RegenMarketplaceV2 (resale, not in the app yet) | [`0xeab4e7791Fcbd38788A71a9002534eE18ac67536`](https://repo.sourcify.dev/42220/0xeab4e7791Fcbd38788A71a9002534eE18ac67536) | [`0xc72058Aa71D525B1E6a7cA6CB3b28Ff3519fB8a7`](https://repo.sourcify.dev/42161/0xc72058Aa71D525B1E6a7cA6CB3b28Ff3519fB8a7) |
| AuthorizedAttesterResolverV2 | [`0x1D5978Ea1Ef00511bcdF1A8d781eb37645da8463`](https://repo.sourcify.dev/42220/0x1D5978Ea1Ef00511bcdF1A8d781eb37645da8463) | [`0x282d81D295878761A4e558680c00aFc882206E7b`](https://repo.sourcify.dev/42161/0x282d81D295878761A4e558680c00aFc882206E7b) |
| TimelockController (admin, 48 hours) | [`0x5c9461FAca5099A7fAd7E63680Eb72Ca3A280a2E`](https://repo.sourcify.dev/42220/0x5c9461FAca5099A7fAd7E63680Eb72Ca3A280a2E) | [`0x7a5985859B6f66c17605f9363b5c0Aa45F558b2F`](https://repo.sourcify.dev/42161/0x7a5985859B6f66c17605f9363b5c0Aa45F558b2F) |

On these two networks, an address that is not in this table or in the records ([Celo](packages/contracts/deployments/celo-mainnet.json),
[Arbitrum One](packages/contracts/deployments/arbitrum-one.json)) is not ours.
Changes to the contracts need two of four signatures of the admin Safe and wait 48 hours. Sales of an impact open 24 hours
after its record is made, never below the lowest price written in that record, and only the wallet named in the purchase
permission can pay.

**Revision 4** on the test networks, paid in Circle's testnet USDC, source verified on [Sourcify](https://sourcify.dev) (exact match):

| Contract | Arbitrum Sepolia (421614) | Celo Sepolia (11142220) |
|---|---|---|
| RegenPrimarySaleV3 | [`0x0AbbEa7A36eB4d66A264E5908032fD8835a9A34C`](https://repo.sourcify.dev/421614/0x0AbbEa7A36eB4d66A264E5908032fD8835a9A34C) | [`0x7F992AAbE7D6EB69363711CdDeaf8895646A0C69`](https://repo.sourcify.dev/11142220/0x7F992AAbE7D6EB69363711CdDeaf8895646A0C69) |
| TRWIV4 (ERC-1155, UUPS proxy) | [`0xa9C4FFDA1Be1b2eFd05FAE25A48399E17D4D2cf8`](https://repo.sourcify.dev/421614/0xa9C4FFDA1Be1b2eFd05FAE25A48399E17D4D2cf8) | [`0xa46c092D014D8Fc79712f566F5b96BDfa3Af53A5`](https://repo.sourcify.dev/11142220/0xa46c092D014D8Fc79712f566F5b96BDfa3Af53A5) |
| RegenMarketplaceV2 (resale, not in the app yet) | [`0x120fbD2A998f5280e412C29CC9b25CE00dA353bB`](https://repo.sourcify.dev/421614/0x120fbD2A998f5280e412C29CC9b25CE00dA353bB) | [`0x36AE5263280A4F371975512f362ee5eEfDCFe166`](https://repo.sourcify.dev/11142220/0x36AE5263280A4F371975512f362ee5eEfDCFe166) |
| AuthorizedAttesterResolver | [`0x20586F5E981761a3C0132eF21d93661f1142b94D`](https://repo.sourcify.dev/421614/0x20586F5E981761a3C0132eF21d93661f1142b94D) | [`0x7AaDFBDbb21f8F208119266aFC81585357BBb18E`](https://repo.sourcify.dev/11142220/0x7AaDFBDbb21f8F208119266aFC81585357BBb18E) |
| TimelockController (admin) | [`0x787c0Ac5009134B7bA8D326e4Cf938D09e808a85`](https://repo.sourcify.dev/421614/0x787c0Ac5009134B7bA8D326e4Cf938D09e808a85) | [`0xbcb23d2792c016D7ab5752EA05A6c1b78C143764`](https://repo.sourcify.dev/11142220/0xbcb23d2792c016D7ab5752EA05A6c1b78C143764) |
| Example purchase | [`0x67720ded…`](https://sepolia.arbiscan.io/tx/0x67720ded1e3ba145fa2aeb3505c322b311ea5a4378bb3637c693163b74390e0d) | [`0xbbad0bf7…`](https://celo-sepolia.blockscout.com/tx/0xbbad0bf7cc6b78c06b795f3e2d2a9b46ee5ed3ac58533eed16c463b134035b7e) |

**Robinhood Chain testnet (46630)**, paid in Paxos testnet USDG:

| Contract | Address |
|---|---|
| RegenPrimarySale v2 | [`0x7E8bE9B2278EF55c3C05316035d0F9BA35757FCf`](https://explorer.testnet.chain.robinhood.com/address/0x7E8bE9B2278EF55c3C05316035d0F9BA35757FCf) |
| TRWI (ERC-1155, UUPS proxy) | [`0x6F2C6F81DDd35199d2e015710c61CC6D8B5de9da`](https://explorer.testnet.chain.robinhood.com/address/0x6F2C6F81DDd35199d2e015710c61CC6D8B5de9da) |
| Example purchase with a partner share | [`0xea018465…`](https://explorer.testnet.chain.robinhood.com/tx/0xea018465f438220f00aff9cd172254556d6bcb110ae6d90e61bf472133d1b338) |

**How a sale is split.** The platform takes 2.5% and the impact maker receives the rest, 97.5% in both revision 4 examples
above. If a partner organisation brought the impact, it receives a fixed share from the impact maker's part. In the
Robinhood example the split is 92.5% impact maker, 5% partner, 2.5% platform. The contract sets upper limits for any sale:
10% for the platform, 10% for a partner, 15% for both together.

**What revision 4 changed:**
- The attestation now carries the proof level, the methodology version, the validator and the partner.
- The voucher carries a mint cap. An impact at proof level 1 can sell 25 of its 100 editions until a validator
  confirms a higher level, 30 days pass after the first sale without a dispute, or an admin lifts the limit.
- A false claim can be withdrawn. Minting, retiring and resale on our marketplace stop; editions already bought stay with their holders.
- Admin rights sit behind a timelock (5 minutes on the test networks), and a separate guardian key can only pause.

The source of generation 5 is in [`src/generation5`](packages/contracts/src/generation5). The staking and REBAZ contracts in `src/` are early ones for the test networks and are not used by the app.

**Arc mainnet (5042)** holds an experiment from October 2026: the sale contracts of the previous version with one key in every
role. The app does not list it ([record](packages/contracts/deployments/arc-mainnet.json)).

The contracts have been through our own internal security review, with invariant tests in this repository and Slither in its
CI. An external audit has not been done.

## Test

```bash
cd packages/impact-engine && npm test && cd ../..
bash packages/contracts/scripts/install-deps.sh   # once: pinned Foundry dependencies
forge test --root packages/contracts
```

## Contributing

Issues and questions are welcome. Before sending code to `packages/impact-engine`, open an issue: the same code also
runs in our app, so we ask for your written agreement in the pull request that it may be used there too.
