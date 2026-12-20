# Original Nemo Character Assets

Place the two supplied original Nemo illustrations here:
1. `nemo-waving.png` — Nemo waving
2. `nemo-jar.png` — Nemo holding a savings jar

Then run from `mobile/`:
```bash
node scripts/sync-nemo-assets.js
```
This wires `src/assets/nemoAssets.ts` directly to the original artwork without altering proportions or facial features.
