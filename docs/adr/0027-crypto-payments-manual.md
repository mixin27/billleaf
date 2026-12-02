# ADR-0027: Crypto wallets are a manual, proof-based payment method

- **Status:** Accepted (2026-12-02)
- **Date:** 2026-12-02
- **Deciders:** Billleaf maintainers

## Context

Freelancers asked to be paid in crypto, mostly USD stablecoins (USDT, USDC), and the same option was requested for paying Billleaf itself. The constraints:

- **No payment gateway:** online card and wallet gateways don't serve the operating country yet (future-plan, 2C2P as of 2026-12-01).
- **No custody:** holding or moving coins would make Billleaf a custodian, which isn't acceptable.
- **Regulation varies:** the Central Bank of Myanmar restricts crypto. Who offers it must stay each business's own choice.
- **Fiat stays the unit of account:** money is integer minor units of ISO currencies (`moneySchema`). Invoices, prices, reports and tax all depend on that.

## Decision

**A fourth payment account kind, `crypto`,** on both workspace `payment_accounts` and Billleaf's `platform_payment_accounts`.

- **Fields:**
  - `asset`: the coin, such as USDT;
  - `network`: one of `tron`, `ethereum`, `bsc`, `polygon`, `solana`, `bitcoin` or `other`;
  - the wallet address, kept in `accountNumber`.
- **Address check:** the address must match the network's format, checked in `packages/contracts/src/payments/crypto.ts`, which the API and the forms share.
- **Currencies:** `currencies[]` still lists the _invoice_ currencies the wallet is offered for. Amounts are never converted; the payer is told to **send the equivalent** of the amount due, with a "1 USDT ≈ 1 USD" hint for stablecoins against USD.

**Payment stays proof-based,** exactly like bank and mobile-wallet payments (ADR-0013, payment proofs):

- **Required hash:** a proof (client portal) or subscription payment (owner) to a crypto account must include the **transaction hash**, in the network's format. It's stored in the existing `reference` field.
- **Explorer link:** reviewers get a link to the network's block explorer and confirm by hand.
- **Recording:** confirmation records `payments.method = "crypto"`.

**Who decides to offer it:**

- **Not checked:** no automatic on-chain verification, no exchange rates, no custody.
- **Opt-in:** each workspace decides whether to add a crypto wallet, and platform admins decide whether Billleaf lists one.
- **Docs:** they point out local restrictions.

## Consequences

- **Small change:** freelancers can take stablecoins today with the same review flow they already use. It needs two nullable columns (migration 0044) and one enum value; reports, tax and receipts are unchanged.
- **Human checks:** verification is by a person. Mistakes are possible, such as a hash for the wrong amount, or a payment on the wrong network. Mitigations: the explorer link, the "use this network only" warning, and address and hash format checks.
- **No conversion:** the amount received in coins isn't converted or stored. The recorded payment is the fiat amount the reviewer confirms.
- **Possible later step:** automatic verification through explorer APIs (TronGrid, Etherscan) could fill in the amount and confirmations, without changing this model.

## Alternatives considered

- **A crypto payment processor** (NOWPayments, Coinbase Commerce): custody-like flows, extra KYC, fees, and an availability question in the operating country.
- **Pricing invoices in crypto:** this breaks money as integer ISO minor units across invoices, reports and tax.
- **Free-form "Other" instructions only:** they already work, but give no address check, no required hash, and no way to record payments as crypto.
