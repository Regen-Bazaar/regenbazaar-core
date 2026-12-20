# Regen Bazaar contracts

| Folder | What | Where it runs |
|---|---|---|
| `src/` | first contracts (TRWI, sale, marketplace, REBAZ, staking) | test networks |
| `src/revision4/` | TRWIV4, RegenPrimarySaleV3, RegenMarketplaceV2 | live on Celo Sepolia and Arbitrum Sepolia |
| `src/generation5/` | TRWIV5, RegenPrimarySaleV4, AuthorizedAttesterResolverV2, with RegenMarketplaceV2 unchanged | not deployed |

Generation 5 takes the terms of an impact from its attestation (ImpactClaim v3): edition count, minimum price in USD
(6 decimals), the partner's share of a first sale and the three resale shares. The token number is the attestation UID,
the payee is the attested creator, the first sale opens 24 hours after the attestation, and attestations are never
revoked: a false claim is stopped by the withdrawn mark. Deploy script: `script/DeployGeneration5.s.sol`; its settings
start with `G5_` in `.env.example`.

Sources of deployed contracts are not edited; a change gets a new folder. Addresses are in `deployments/`, ABIs in
`abis/` (`node scripts/export-abis.mjs` after `forge build`).

## Test

```bash
bash scripts/install-deps.sh   # once: pinned dependencies into lib/
forge test
```
