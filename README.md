# Smogon Stats Analyzer

A fully static web app that lets you explore [Pokémon Showdown](https://pokemonshowdown.com/) usage statistics straight from [smogon.com/stats](https://www.smogon.com/stats/) — no backend required.

**Live site:** [https://mystudyingaccount.github.io/smogon-stats-analysis/](https://mystudyingaccount.github.io/smogon-stats-analysis/)

---

## Features

| Tab | What you get |
|---|---|
| **Usage Overview** | Full ranked usage table with one column per ELO bracket. The **Δ High−Low** column highlights Pokémon whose popularity differs significantly between casual (ELO 0) and top-ladder (ELO 1760) play. Sort by any ELO column or by the gain/loss value. Click any row to open the detail view. |
| **Pokémon Detail** | ELO comparison bar chart, top moves (horizontal bar), items & abilities (doughnut), top-10 EV spreads / natures, common teammates, and Checks & Counters with KO and switch-out rates. All data is switchable per ELO bracket. |
| **Leads** | Top lead Pokémon for each selected ELO bracket side-by-side. |
| **Metagame** | Team stalliness histogram, overall stalliness score and description, team-style distribution (hyperoffense → stall), and a per-ELO stalliness comparison table. |

---

## ELO Brackets

| Bracket | Meaning |
|---|---|
| **All (0)** | Every game, weighted by rating |
| **1500+** | Established ladder players |
| **1695+** | High-level competitive play |
| **1760+** | Top-ladder / tournament-level play |

Comparing usage across brackets reveals *weight differences* — Pokémon with a large positive Δ are stronger in skilled hands, while a large negative Δ often indicates a "ladder Pokémon" that falls off at high ELO.

---

## Deployment

The site is deployed automatically to GitHub Pages on every push to `main` via the workflow in `.github/workflows/deploy.yml`.

To deploy your own fork:
1. Fork this repository.
2. Go to **Settings → Pages** and set the source to **GitHub Actions**.
3. Push any change to `main` — the workflow will publish the site.

---

## Data Source

All data is fetched client-side directly from `https://www.smogon.com/stats/`.  
If your browser blocks the request due to CORS, the app automatically retries through [corsproxy.io](https://corsproxy.io/).

---

## Project Structure

```
index.html          Main page
css/style.css       Custom styles
js/
  api.js            Fetch + cache layer (smogon.com/stats)
  parser.js         Parse usage .txt, chaos .json, leads, metagame files
  charts.js         Chart.js wrappers (bar, horizontal bar, doughnut, histogram)
  app.js            App logic — init, fetch, render all tabs
.github/workflows/
  deploy.yml        GitHub Pages deployment workflow
```