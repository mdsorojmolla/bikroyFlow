# BikroyFlow

Turns a Bangla or Banglish customer message into a checked, human-approved, stock-safe order, then carries it through payment and delivery.

- **Claims and test results:** `/features` and `/audit` in the app

This is a demo on synthetic data. It runs fully in the browser, needs no account or API key, and connects to no messaging, payment or courier service. Reading messages uses a built-in rules engine, not a language model.

```sh
npm install
npm run dev      # local app
npm test         # rules and agent tests
npm run build    # static site in dist/, one index.html per route
node scripts/e2e.mjs http://localhost:4173/bikroyFlow/   # browser checks
```

`src/engine` holds the business rules, `src/pages` the screens, and `db/schema.sql` a PostgreSQL design that is not running here. Set `BASE_PATH` when hosting under a sub-path. `vercel.json` holds the settings for Vercel, and `scripts/deploy.sh` publishes to GitHub Pages.
