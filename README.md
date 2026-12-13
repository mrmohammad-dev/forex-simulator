# FX Sim Terminal – offline Forex trading simulator (PWA)

A professional-style **educational** Forex trading terminal that runs entirely in the browser and
keeps working **offline** once it has been installed. It is built with TypeScript, React, Vite,
Tailwind CSS, TradingView Lightweight Charts, IndexedDB (Dexie) and a Workbox service worker, and it
compiles to plain static files that can be uploaded to InfinityFree (or any static host).

> **This is a simulation.** Every price, spread and market condition is generated locally by a
> synthetic price engine. Nothing is real or live market data, no broker is involved, and the app can
> never place a real trade. The word **SIMULATED** is shown in the top bar, on the chart and in the
> instrument header.

---

## Contents

1. [Features](#1-features)
2. [Quick start](#2-quick-start)
3. [Deploying to InfinityFree](#3-deploying-to-infinityfree)
4. [Building on an Android phone (Termux)](#4-building-on-an-android-phone-termux)
5. [How the simulation works](#5-how-the-simulation-works)
6. [Trading rules implemented](#6-trading-rules-implemented)
7. [Data storage and backups](#7-data-storage-and-backups)
8. [Project structure and architecture](#8-project-structure-and-architecture)
9. [Testing and verification status](#9-testing-and-verification-status)
10. [Requirements checklist](#10-requirements-checklist)
11. [Known limitations](#11-known-limitations)
12. [Credits and licences](#12-credits-and-licences)

---

## 1. Features

**Terminal**
- Candlestick chart (Lightweight Charts): crosshair, zoom, pan, price and time scales, responsive
  resize, timeframes M1 · M5 · M15 · M30 · H1 · H4 · D1 · W1, live Bid and Ask lines, entry / stop-loss /
  take-profit lines for open positions and pending orders.
- Indicators calculated locally: SMA, EMA, Bollinger Bands (overlays) and RSI, MACD (separate panes),
  each with configurable periods.
- Order ticket: market orders, Buy Limit, Sell Limit, Buy Stop, Sell Stop; lot presets
  (0.01 · 0.02 · 0.05 · 0.10 · 0.20 · 0.50 · 1.00 · 2.00 · 5.00) and custom lots within configurable limits;
  stop loss / take profit in pips or price; live margin, pip value and risk estimate.
- Bottom panel: open positions, pending orders, closed trades, account figures, transactions.
- Desktop layout (sidebar + chart + ticket + bottom panel) and a **separately designed phone layout**
  (bottom navigation, card lists instead of wide tables, docked SELL / BUY bar and an order bottom sheet).

**Market and accounts**
- Ten simulated pairs: EUR/USD, GBP/USD, USD/JPY, USD/CHF, USD/CAD, AUD/USD, NZD/USD, EUR/GBP, EUR/JPY, GBP/JPY.
- Market Watch: Bid, Ask, spread, daily change (pips and %), status; search, add, remove and reorder.
- Demo account: $10,000, USD, 1:100 by default. Balance, equity, used margin, free margin, margin level,
  floating and realised P/L. Account currencies: USD, EUR, GBP, JPY, CHF, CAD, AUD, NZD.
- Several local demo profiles; change initial balance, leverage, commission, stop-out level; deposit /
  withdraw; reset with confirmation.
- Trade history with sorting and filtering, account statistics (win rate, profit factor, drawdown,
  expectancy, per-instrument results, balance curve).

**Platform**
- Persian (RTL) and English (LTR); prices, symbols and chart axes always stay left-to-right.
- Everything is stored in IndexedDB (Dexie): accounts, positions, orders, closed trades, transactions,
  candles, simulation state, watchlist, preferences and indicator settings. JSON backup / restore.
- Installable PWA with offline app shell, versioned precache, update prompt and Android icons.

---

## 2. Quick start

Requirements: **Node.js 18.18 or newer** (20 or 22 LTS recommended) and npm.

```bash
npm install            # install dependencies
npm run dev            # development server on http://localhost:5173 (service worker is off in dev)
npm run typecheck      # strict TypeScript check
npm test               # unit tests (Vitest)
npm run build          # production build -> dist/
npm run preview        # serve dist/ on http://localhost:4173 to test the PWA and offline mode
npm run verify         # typecheck + tests + build in one go
npm run build:strict   # same as build, but fails on TypeScript errors
```

`npm run build` is a plain `vite build`: it never stops on a type error, so a deployment is never
blocked by one. Use `npm run verify` / `build:strict` as the quality gate.

---

## 3. Deploying to InfinityFree

The build is a folder of static files. It uses relative URLs (`base: './'`) and a hash-based router
(`#/terminal`), so it needs **no server configuration, no rewrites and no Node.js on the server**.

### 3.1 Install dependencies
```bash
npm install
```

### 3.2 Run it locally
```bash
npm run dev
```
Open <http://localhost:5173>. To try the installable / offline behaviour locally, build first and use
`npm run preview` (<http://localhost:4173>) – service workers are active in the production build only.

### 3.3 Build the production version
```bash
npm run build
```
The output is written to **`dist/`**.

### 3.4 Which files to upload
Upload **the contents of `dist/`** (not the folder itself):

| File / folder | Purpose |
|---|---|
| `index.html` | application shell |
| `assets/` | fingerprinted JavaScript and CSS bundles (React, charts, database, app code) |
| `icons/` | PWA icons (192, 512, maskable, Apple touch icon) |
| `favicon.svg` | browser tab icon |
| `manifest.json` | web app manifest |
| `sw.js` and `workbox-*.js` | service worker (offline cache) |
| `.htaccess` | optional – correct MIME types and cache headers on Apache hosts. It is a *hidden* file; enable "show hidden files" in your FTP client |

Upload **all** of them. A missing `sw.js`, `manifest.json` or `assets/` file breaks installation or offline use.

### 3.5 Where to upload them on InfinityFree
1. Log in to the InfinityFree client area and open your hosting account.
2. Open **FTP Details** and note the hostname, username and password (the username is not your account e-mail).
3. Connect with any FTP client and upload the files into the **`htdocs`** folder – that is your site's web root.
   (The *Online File Manager* in the control panel also works, but FTP is more reliable for many files.)
4. Remove the default placeholder page InfinityFree may have put in `htdocs`, so your `index.html` is served.

Hosting in a sub-folder (for example `htdocs/fx/`) works too, because every URL in the build is relative:
open `https://your-site/fx/`.

### 3.6 Enable HTTPS
Service workers (and therefore install + offline mode) only run on **HTTPS** (or `localhost`).
- Custom domain: in the InfinityFree client area use **Free SSL Certificates**, request a certificate for
  your domain and install it as shown in InfinityFree's guide:
  <https://forum.infinityfree.com/t/how-to-get-free-ssl-https-on-infinityfree/49323>. Wait for it to become
  active, then always open the site with `https://`.
- Free sub-domains: HTTPS availability is handled differently from custom domains – check InfinityFree's
  current documentation for your domain type before relying on the PWA features.

### 3.7 Install on Android
1. Open the `https://…` address in **Chrome** and wait a few seconds. A toast says *"Ready to work offline"*
   once everything is cached. **The first visit needs an internet connection.**
2. Chrome menu ⋮ → **Install app** (or **Add to Home screen**). Alternatively use *Settings → App → Install app*
   inside the simulator when the button is offered.
3. Launch it from the home screen. It opens full screen with its own icon and a splash screen that Android
   generates from the manifest (name, 512 px icon and `#0b101a` background colour).

### 3.8 Test offline mode
1. Open the installed app (or the site) once while online and wait for *"Ready to work offline"*.
2. Turn on airplane mode (or in desktop Chrome: DevTools → Network → *Offline*).
3. Close and reopen the app: it still loads, the chart works, trading works and your data is intact.
4. *Settings → App* shows connection state, offline readiness and storage type. In desktop DevTools,
   *Application → Service Workers / Cache storage* shows the precache.

### 3.9 Updating the deployed app
Upload the new `dist/` contents over the old ones. Installed copies detect the new `sw.js`, show
*"A new version is ready – Reload"* and switch over when you press it. Your data is untouched.

### 3.10 InfinityFree's "browser check" (read this if install or updates misbehave)
Free InfinityFree hosting protects sites with a JavaScript challenge: the first request from a browser is
answered with a small page that sets a `__test` cookie and redirects to the same URL with `?i=1`.
Requests that carry no cookie (this includes the default web-manifest request) may receive that challenge
page instead of the real file. The app is prepared for it:
- `index.html` requests the manifest **with credentials** (`crossorigin="use-credentials"`), so the cookie is sent;
- if the manifest still is not valid JSON, the app attaches an equivalent in-memory manifest (absolute URLs);
- the service worker ignores the `?i=1` query parameter when matching its cache.

If *Install* is not offered, or a new version never arrives:
- open the site online in a normal Chrome tab and reload twice (this refreshes the cookie);
- make sure the site is opened over `https://`;
- as a last resort clear the site's data in Chrome. **That deletes your simulator data – export a backup first**
  (*Settings → Data & backup → Export backup*).

---

## 4. Building on an Android phone (Termux)

You can build the project on the phone itself:

```bash
pkg update && pkg upgrade
pkg install nodejs-lts git unzip zip
termux-setup-storage                       # allow access to shared storage (once)
cd ~
unzip ~/storage/downloads/fx-sim-terminal.zip
cd fx-sim-terminal
npm install                                # takes a few minutes
npm run build
cd dist && zip -r ~/storage/downloads/fx-sim-dist.zip . && cd ..
```

`fx-sim-dist.zip` (in your Downloads folder) contains exactly what step 3.4 asks you to upload. Extract it
and upload it with an FTP app, or upload the zip with InfinityFree's Online File Manager and extract it there.

If `npm install` fails on a native package (Tailwind's engine, esbuild or Rollup ship Android builds, but
npm occasionally picks the wrong one): delete `node_modules`, make sure Node is 20 or newer
(`node -v`), run `npm install` again, or build once on a PC.

---

## 5. How the simulation works

Prices come from a seeded, local engine (`src/engine`). The engine is deliberately separated into
price generation, market state, candle storage / aggregation, spread calculation and trading.

**Price model (`model.ts`).** Seven major pairs are simulated as log-price processes with:
three correlated latent factors (USD strength, risk / commodity, Europe) plus idiosyncratic noise;
stochastic volatility (a mean-reverting log-volatility process, partly shared between pairs); a slowly
varying drift that produces trending and ranging phases; an intraday session profile (quiet Asian hours,
busy London / New York overlap); and weak mean reversion towards an anchor price so very long runs stay
plausible. Each pair has its own volatility level (EUR/USD ≈ 0.45 % per day … NZD/USD ≈ 0.66 %).
**EUR/GBP, EUR/JPY and GBP/JPY are derived from the majors**, so the synthetic market has no triangular
arbitrage and currency conversion is always consistent. A global volatility multiplier is configurable.

**Seeded and reproducible.** A mulberry32 generator drives everything. The same seed always produces the
same 2-year history; the live generator state is saved, so the market continues exactly where you left off.

**Candles (`candles.ts`, `history.ts`).** On first launch ≈ 2 years of candles are generated and stored in
four contiguous resolution tiers (like a round-robin database):

| Tier | Resolution | Covers (approx.) |
|---|---|---|
| 1 | H4 | 2 years |
| 2 | M30 | 5–6 months |
| 3 | M5 | 4 weeks |
| 4 | M1 | 4–5 days |

Every timeframe (M1 … W1) is aggregated from these base candles, so all timeframes agree with each other.
New data arrives as M1 candles; when a tier grows too large its oldest part is merged into the next coarser
tier, which keeps storage bounded. Highs and lows of generated candles are sampled from the exact
distribution of Brownian-bridge extremes, so candles look natural at any resolution.
Consequence: M1 charts show ≈ 4–5 days, M5 / M15 ≈ 4 weeks, M30 / H1 ≈ 6 months, H4 / D1 / W1 ≈ 2 years.

**Time and speed.** Simulated time runs in 1-second ticks (UTC, 24/7 – no weekend gaps, so the market is
always tradable). Speed is selectable: 1× (real time), 5×, 10× (default), 30×, 60×, 300×. At high speeds every
simulated second is still processed individually, so stop losses, take profits and pending orders trigger
in the correct order. While the app is closed or the tab is hidden the simulation **pauses and resumes from
the last saved state**; a stalled tab never fast-forwards the market.

**Spreads.** Each instrument has a configurable spread in pips (defaults 1.0 – 2.5), quantised to points.
Optional *dynamic spread* widens spreads while simulated volatility is high.

---

## 6. Trading rules implemented

All maths lives in small, pure, unit-tested modules in `src/trading`.

- **Execution prices:** BUY opens at the **Ask** and closes at the **Bid**; SELL opens at the **Bid** and
  closes at the **Ask**. Stop loss / take profit of BUY positions are checked against the Bid, of SELL
  positions against the Ask. If both are touched in the same update the stop loss wins.
- **Pips:** 0.0001 for most pairs, **0.01 for JPY pairs**; one point = 1/10 pip. Contract size 100,000.
- **Lots:** step 0.01, limits configurable (default 0.01 – 100).
- **Pending orders:** Buy Limit (Ask ≤ price), Buy Stop (Ask ≥ price), Sell Limit (Bid ≥ price), Sell Stop
  (Bid ≤ price). They trigger automatically and fill at their entry price. Entry prices and SL / TP must be at
  least *min stop distance* (default 1 pip) away from the market.
- **Margin:** `lots × 100,000 / leverage`, converted from the pair's base currency into the account currency.
  Free margin = equity − used margin. Orders without enough free margin are rejected; a pending order that
  triggers without enough margin is marked *Rejected*.
- **Currency conversion:** profit (quote currency), margin (base currency) and pip value are converted to the
  account currency using simulated mid prices over the shortest available chain of pairs (direct, inverse or
  via another currency). If no path exists the calculation is **rejected** instead of showing a wrong number.
- **Profit/loss:** `(close − open) × lots × 100,000` (reversed for SELL) in the quote currency, then converted.
  Floating P/L shown in tables includes swap and commission.
- **Commission:** per lot, round turn, in account currency (default 7.00, configurable); settled at close.
- **Swap:** synthetic per-instrument values in pips per lot per day, charged at 00:00 UTC (triple on Wednesday).
- **Stop-out:** below the stop-out level (default 50 %) the position with the largest loss is closed
  automatically until the margin level recovers.
- **Rounding:** money is rounded to cents (whole units for JPY accounts).

---

## 7. Data storage and backups

IndexedDB database `fx-sim-terminal` (Dexie), schema version 1:

`accounts` · `positions` · `orders` (pending and finished) · `closedTrades` · `transactions` · `watchlists` ·
`settings` (preferences, indicator settings) · `simState` (seed, simulated time, RNG and model state) ·
`candles` (one record per symbol and tier).

- Trading changes are written immediately and atomically; the simulation state and changed candle tiers
  are saved every 15 seconds and whenever the page is hidden or closed.
- Schema changes are made by adding a new `this.version(n)` block in `src/db/database.ts`; Dexie upgrades
  existing databases in place (use `.upgrade()` to transform rows).
- **Export:** *Settings → Data & backup → Export backup* downloads one JSON file (≈ 8 MB because it contains the
  chart history). **Import** validates the whole file first (JSON syntax, app id, schema version, every
  record, candle consistency) and only then replaces the database; damaged files are rejected untouched.
- If IndexedDB is unavailable (some private modes) the app runs in memory and shows a warning banner.
- Browsers can evict site data under storage pressure; the app asks for persistent storage and installed PWAs
  normally get it. Export a backup before clearing browser data.

---

## 8. Project structure and architecture

```
.
├── index.html                  app shell + inline splash
├── vite.config.ts              base './', React, Tailwind, PWA / Workbox
├── vitest.config.ts            unit-test config (pure TypeScript modules, node environment)
├── public/                     favicon, PWA icons, optional .htaccess
└── src/
    ├── main.tsx · App.tsx      entry, boot / splash / error screens, route -> page
    ├── types/                  shared domain types
    ├── utils/                  formatting, parsing (Persian digits), math, result type, time, ids
    ├── engine/                 price generation (model.ts), seeded RNG, instruments, spread, candle
    │                           store + aggregation, history generation, MarketSimulator
    ├── trading/                pips, lots, conversion, P/L, margin, execution rules, validation,
    │                           stateless trading engine, statistics   (+ tests)
    ├── indicators/             SMA, EMA, RSI, MACD, Bollinger Bands   (+ tests)
    ├── db/                     Dexie schema, repository, candle records, backup / restore, defaults
    ├── store/                  tiny external store + selector hook
    ├── app/controller.ts       boot, simulation loop, trading actions on every profile, persistence
    ├── i18n/                   English + Persian dictionaries, translate(), provider
    ├── chart/                  Lightweight Charts wrapper (candles, lines, indicator panes)
    ├── pwa/                    service-worker registration, install prompt, manifest fallback
    ├── hooks/                  media queries, hash router
    ├── components/             ui primitives, layout, chart, market, trading components
    └── pages/                  Dashboard, Market Watch, Terminal, Positions, Orders, History,
                                Statistics, Settings
```

Data flow: `MarketSimulator.step()` (1 s) → quotes + candles → `trading/engine.processQuotes()` for every
profile → `Outcome { state, events, changes }` → controller commits state, persists `changes`, shows toasts →
`appStore` → React components (selectors) and the chart (imperative, one update per frame).
Trading functions never touch the database or the UI; the controller is the only place with side effects.

---

## 9. Testing and verification status

**Unit tests** (`npm test`, Vitest, 109 tests) cover: pip sizes and conversions, lot validation, spread
calculation, BUY / SELL execution prices, profit and loss, currency conversion (direct, inverse, multi-hop and
missing paths), margin calculations, stop-loss and take-profit execution, pending-order activation, account
balance updates and transactions, stop-out, swap, deposits / withdrawals, statistics, indicators, seeded RNG,
history generation, candle aggregation / compaction / live candles, simulator resume-from-snapshot, backup
validation, preference sanitising, translations (key parity between languages) and a randomised end-to-end run in
which the real simulator drives the trading engine while invariants are checked after every tick.

**What was verified while this project was written** (the authoring sandbox had **no network access**, so
`npm install` was impossible there):

| Check | Result |
|---|---|
| All 109 unit tests, executed through a small Vitest-compatible runner with `tsx` | passed |
| Strict TypeScript compile of the whole `src/` tree (`strict`, `noUnused*`, `noImplicitReturns`, …) against hand-written stubs for React, Dexie, Lightweight Charts, lucide-react | no errors |
| Whole UI bundled with esbuild and driven in **headless Chromium** (desktop, tablet and phone sizes): placing / closing / modifying orders, automatic SL / TP, pending orders, indicators, timeframes, all eight pages, English ↔ Persian (RTL), profiles, persistence across reloads, backup export / import | passed, no console errors |

In that browser run Dexie, Lightweight Charts and lucide-react were replaced by small stand-ins (the real
packages could not be installed), and Tailwind was compiled with the real Tailwind v4 engine.

**Not verified in the authoring sandbox – please run these once on your machine:**
`npm install`, the real `vitest` run, `vite build` (including the service worker generation),
rendering with the real Lightweight Charts library, PWA installation and offline behaviour on a real
HTTPS origin, and the InfinityFree upload itself. `npm run verify` runs the first three.

---

## 10. Requirements checklist

| # | Requirement | Status |
|---|---|---|
| 1 | TypeScript, React, Vite, Tailwind, Lightweight Charts, Dexie, vite-plugin-pwa, Lucide, Vitest | ✅ |
| 1 | Static build to `dist/`, relative base, static-host-friendly navigation (hash routes) | ✅ |
| 2 | Dark professional UI, sidebar, main area, bottom panel, desktop / tablet / phone layouts | ✅ |
| 2 | Persian (RTL) and English (LTR), prices / symbols / chart axes stay LTR | ✅ |
| 3 | Offline price simulation for all 10 pairs, OHLC, history, speeds, state persisted, seeded RNG, SIMULATED labels | ✅ |
| 3 | Separation: generation / market state / candles / spreads / trading | ✅ |
| 4 | Charts: crosshair, zoom, pan, resize, price line, Bid/Ask, 8 timeframes | ✅ |
| 4 | Indicators SMA, EMA, RSI, MACD, Bollinger with local calculation and settings | ✅ |
| 5 | BUY / SELL, lots, SL / TP, close, modify, floating + realised P/L, cancel pending | ✅ |
| 5 | Market, Buy/Sell Limit, Buy/Sell Stop; automatic triggering; Bid/Ask rules; per-pair spreads; pip sizes | ✅ |
| 5 | Account-currency conversion that rejects missing paths | ✅ |
| 6 | Balance, equity, margins, margin level, floating / realised P/L; balance, leverage, reset, multiple profiles | ✅ |
| 7 | Market Watch with search, add, remove, select, reorder | ✅ |
| 8 | Positions / pending / closed tables with all requested columns, sorting and filtering, no dead buttons | ✅ |
| 9 | IndexedDB via Dexie, autosave, migrations pattern, JSON export / import, reset with confirmation | ✅ |
| 10 | Manifest, service worker, offline shell, icons, theme colours, cache versioning, update prompt | ✅ (configured; see §9) |
| 10 | InfinityFree deployment guide | ✅ §3 |
| 11 | Unit tests for all listed areas; error handling for invalid input, DB errors, reloads, interrupted updates | ✅ |
| 12 | Modular architecture, strict TypeScript | ✅ |

---

## 11. Known limitations

- Prices are synthetic by design. Realistic *statistics* (volatility, correlations, sessions) are modelled,
  but there are no news events, gaps or liquidity effects.
- The simulated market runs 24/7 and pauses while the app is closed or hidden; positions are not monitored
  while the app is not running.
- M1 history reaches back only a few days (see §5); W1 history is ≈ 100 candles.
- Swap and commission values are synthetic; there is no tick volume.
- Trailing stops, partial closes and OCO orders are not implemented.
- One watch-list per installation (shared by all profiles); profiles share the same simulated market.
- InfinityFree's free-plan browser check can interfere with installation or updates (see §3.10).
- Real Lightweight Charts rendering, PWA install and the Workbox build were not exercised in the authoring
  sandbox (§9).

---

## 12. Credits and licences

- Charts: **TradingView Lightweight Charts™** (Apache-2.0). Its licence requires attribution; a link to
  <https://www.tradingview.com/> is shown in *Settings → About*.
- React, Vite, Vitest, Tailwind CSS, Workbox (MIT) · Dexie (Apache-2.0) · Lucide (ISC).
- No proprietary logos, brand names or assets are used; the app icon was drawn for this project.
