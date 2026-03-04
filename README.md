# Stake Arena Platinum Arena

A simulated earning/mining/staking web app with a user dashboard and admin management features.

## Features
- User miner dashboard with per-second earnings updates.
- Watch-ad flow that increases account hash power.
- Private conversion model in backend (`1 hash = $100000` reference) used by internal calculations.
- Admin ratio controls for earning, staking boost, and treasury multiplier.
- Admin ad-provider management (add/remove).
- Admin payout-provider management (add/remove), seeded with CCPayments/CWallet style provider.
- Payout request queue with approval/rejection controls.

## Run
```bash
npm start
```
Then open http://localhost:3000.

## Test
```bash
npm test
```
