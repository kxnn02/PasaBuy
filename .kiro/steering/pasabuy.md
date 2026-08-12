# PasaBuy — Project Standards & Interview Prep Guide

## Project Context

PasaBuy is a **Soroban smart contract + vanilla JS frontend** that provides trustless escrow for informal cross-border "buy-on-behalf" (pasabuy) transactions on the Stellar blockchain. Deployed to Stellar Testnet with a live Vercel frontend.

**Stack:**
- Smart contract: Rust / Soroban SDK 22.0.7 (compiled to WASM)
- Frontend: Vanilla JS + Vite, Stellar SDK, Freighter wallet integration
- Network: Stellar Testnet (near-zero fees, ~5s finality)
- Hosting: Vercel (frontend), Stellar Testnet (contract)

---

## Architecture Overview

```
┌─────────────┐     Freighter      ┌────────────────┐     Soroban RPC     ┌──────────────┐
│  Browser UI │ ←── sign tx ──→    │  Stellar SDK   │ ←── invoke ──→     │  PasaBuy     │
│  (Vite/JS)  │                    │  (contract.js) │                     │  Contract    │
└─────────────┘                    └────────────────┘                     │  (Rust/WASM) │
                                                                          └──────────────┘
```

**State Machine (on-chain):**
```
Open → Accepted → Shipped → Completed
                         ↘ Disputed → Resolved
```

**Key design decisions:**
- All escrow logic lives on-chain (no backend server)
- Off-chain communication happens on existing social platforms (Messenger, WhatsApp)
- Item name limited to 9-char Symbol (Soroban optimization, acts as reference code)
- Full amount locked upfront; released only on buyer confirmation or admin resolution

---

## Code Standards

### Rust (Contract)

- `#![no_std]` — Soroban contracts have no standard library
- All public functions require `Env` as first parameter
- Use `require_auth()` on every caller-sensitive function
- Storage: instance storage for all state (orders, admin, token ID)
- Enums for state machine (`OrderStatus`) and storage keys (`DataKey`)
- Panic on invalid state transitions (Soroban convention, not Result types)
- Tests use `soroban-sdk` testutils with mock token contracts

### JavaScript (Frontend)

- Vanilla JS, no framework — intentional simplicity
- Module pattern: `wallet.js`, `contract.js`, `ui.js`, `utils.js`, `main.js`
- All XLM math uses BigInt (via `toStroops`/`fromStroops`) to avoid floating-point errors
- `invokeContract()` = write transactions (needs Freighter signature)
- `viewContract()` = read-only simulations (no signature)
- Friendly error handling: catches contract panics and maps to human-readable messages
- Auto-funds unfunded testnet accounts via Friendbot

### CSS

- Custom properties for theming (dark mode)
- No framework — hand-written responsive layout
- Component classes: `.card`, `.order-card`, `.btn`, `.badge`, `.toast`

---

## Key Technical Talking Points (Interview)

### What makes this non-trivial for a beginner project:

1. **On-chain state machine** — Not just storing data; the contract enforces valid transitions (can't ship before accepting, can't confirm before shipping). This is real smart contract logic.

2. **Token transfers inside a contract** — The contract holds and releases XLM via the Stellar Asset Contract. This is DeFi-level fund management, not just a read/write database.

3. **Full-stack blockchain app** — Rust contract compiled to WASM → deployed to testnet → frontend invokes it via Stellar SDK → user signs with Freighter wallet. Every layer is production-real.

4. **Dispute resolution pattern** — An admin resolution path for frozen funds. This is a real escrow design pattern used in production marketplaces.

5. **Proper XLM precision handling** — BigInt arithmetic for stroops, no floating-point. This is the kind of financial precision that production apps require.

### What you should be able to explain:

- Why Stellar over Ethereum (fees: 0.00001 XLM vs $2-50 gas)
- What an escrow is and how yours works step by step
- What `require_auth()` does and why every function needs it
- How Soroban storage works (instance vs persistent vs temporary)
- What happens if the buyer never confirms (dispute path exists)
- Why the item name is 9 chars (Soroban Symbol type optimization)
- How Freighter wallet signing works (XDR → sign → submit)

### Honest limitations to acknowledge (shows maturity):

- No persistent indexer — frontend loops through all orders (O(n) reads)
- Admin is a single address (centralization risk)
- No rating/reputation system for agents
- 9-char item name is a UX constraint for on-chain storage efficiency
- Testnet only — mainnet deployment requires security audit

---

## Build & Run

```bash
# Contract
cd contract
stellar contract build                    # → target/wasm32-unknown-unknown/release/pasabuy.wasm
cargo test                                # 5 tests

# Frontend
cd frontend
npm install
npm run dev                               # localhost:5173
```

---

## Deployment

- Contract: `CA6LHTMGCJFEI7IG3OULVX47MHZ6SZKTGYL6WYAXX6QC2TDYRUP4SSAH` on Stellar Testnet
- Frontend: https://pasa-buy.vercel.app/
- Explorer: https://stellar.expert/explorer/testnet/contract/CA6LHTMGCJFEI7IG3OULVX47MHZ6SZKTGYL6WYAXX6QC2TDYRUP4SSAH

---

## Priority Order

When instructions conflict:
1. User's explicit request (highest priority)
2. This workspace steering document
3. Global steering rules (ponytail.md)
4. Default practices
