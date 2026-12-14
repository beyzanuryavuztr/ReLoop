<p align="center">
  <img src="docs/demo.gif" alt="ReLoop demo — overview, passport, marketplace, provenance, public dashboard" width="100%">
</p>

<h1 align="center">ReLoop</h1>

<p align="center"><b>Every offcut, a passport. Every passport, a buyer.</b><br>
Digital Material Passports, explainable matching and public-sector reporting for pre-consumer textile waste.</p>

<p align="center"><a href="https://github.com/beyzanuryavuztr/ReLoop/actions/workflows/ci.yml"><img src="https://github.com/beyzanuryavuztr/ReLoop/actions/workflows/ci.yml/badge.svg" alt="CI"></a></p>

<p align="center">
  🏆 <b>1st place — TEKNOFEST 2026 Zero Waste & Circular Economy Competition</b> (Industrial Waste Management & Reuse)<br>
  <a href="README.tr.md">Türkçe</a> · <a href="#quick-start">Quick start</a> · <a href="#architecture">Architecture</a> · <a href="#honesty-notes">Honesty notes</a>
</p>

---

## The problem

Türkiye is one of the world's largest textile producers, and its factories generate hundreds of thousands of tonnes of **pre-consumer offcuts** a year (national anchor: ~458,000 t, Altun 2012). Most of it is clean and recyclable, but it rarely reaches a recycler:

- **Buyers can't trust what they're buying.** Fibre composition is declared by hand, and one percent of elastane can ruin a mechanical-recycling batch.
- **Trade runs through brokers.** Middlemen take a cut, keep the price opaque and leave both sides exposed to payment and delivery risk.
- **The state sees what is produced, not what is recovered.** The national registry (UÇBS / TABS) records waste declarations, but not where the material ends up.

## What ReLoop does

1. **Offcut → passport.** A factory photographs a batch and declares its composition. ReLoop issues a **Digital Material Passport (DMP)** and instantly flags inconsistencies (for example, "denim is typically cotton, but 80% polyester was declared").
2. **Explainable matching.** A two-stage engine applies hard filters (contaminants, quantity, grade, distance, price), then a graded six-component score. Every match comes with its full breakdown.
3. **Blind bid → escrow.** Identities stay hidden until a deal is reached. Payment is held in escrow until delivery is verified, so taking the deal off-platform gives the parties no advantage.
4. **Tamper-evident provenance.** Every event is appended to a **SHA-256 hash chain**. A QR/NFC tag opens a public passport page, and GRS-style certificates and EU DPP JSON-LD can be exported.
5. **Public data.** Anonymised, aggregated reporting for the Ministry: a UÇBS/TABS-ready payload, schema-validated, with company identity and price never shared.

| | |
|---|---|
| ![Marketplace](docs/screenshots/marketplace.png) | ![Passport](docs/screenshots/passport.png) |
| **Marketplace** — ranked, explainable matches, range map and blind bid / escrow flow | **Create Passport** — live passport with an in-browser SHA-256 fingerprint and instant inconsistency checks |
| ![Provenance](docs/screenshots/provenance.png) | ![Public dashboard](docs/screenshots/dashboard-light.png) |
| **Provenance** — the hash chain links up event by event and gets verified | **Public dashboard** — anonymous national view for the Ministry and industrial zones |
| ![Impact](docs/screenshots/impact.png) | <img src="docs/screenshots/public-passport-mobile.png" alt="Public passport on a phone" width="320"> |
| **Impact & policy** — scenarios framed by the 2053 net-zero / 2030 NDC targets, the national ETS and EU ESPR | **Public passport** — what a visitor sees after scanning the QR code |

## The app — 12 tabs, two personas

The app opens in two personas, **Industry** and **Public sector**. Seven tabs run fully offline on embedded data. Five tabs, marked *(live)*, use the FastAPI backend.

| Tab | Persona | What it shows |
|---|---|---|
| Overview | both | Headline impact (material diverted, CO₂e, water, match rate), end-to-end flow, score breakdown, score distribution |
| Create Passport | industry | Passport form → instant inconsistency check, live SHA-256 fingerprint, live best match |
| Marketplace | industry | Pick a buyer request → ranked matches → explainable score, range map, blind bid → escrow |
| Provenance *(live)* | industry | Passport document card with QR, animated SHA-256 chain, GRS-style PDF, EU DPP JSON-LD |
| Pricing *(live)* | industry | Offcut price index (fibre × grade × region) and a hedonic price model with a confidence band |
| Vision AI *(live)* | industry | Colour / texture / contamination from a photo, plus a real MobileNet CNN running in the browser (proof of concept) |
| Optimisation *(live)* | industry | Pareto re-ranking on carbon / cost / distance / value, cascade (MFA) Sankey, proactive matching |
| Compliance | industry | Two-layer eligibility: government (blocks the deal) + buyer standards GRS / OEKO-TEX / ZDHC (warns) |
| Why ReLoop | industry | Why taking the deal direct costs more: fees, escrow, carbon documentation, reputation |
| Public Dashboard | public | Anonymous aggregates, national map, impact equivalences |
| Government Reporting | public | Sample UÇBS/TABS payload with real local schema validation (live submission is **planned**) |
| Impact & Policy *(live)* | public | National projections and “what if?” simulator with assumptions and sources |

**Built for a booth and a big screen:**
- **EN / TR** throughout: the UI, API messages, the public passport page, PDFs and Swagger.
- **Dark / light themes.** Dark is the default for the stand; both are tuned for contrast on projectors.
- **Presentation mode** (*Present*, or `?present=1`): larger type, full screen, `←` `→` to switch tabs.
- **Reset demo** button to return to the sample state.
- **Honest labels**: everything synthetic is badged **Demo data**, and integrations that aren't live yet are badged **Planned**.

## Quick start

**Requirements:** Python 3.9+. Internet is needed once, for the first install only.

| | Windows | macOS |
|---|---|---|
| **Normal** | double-click `baslat_windows.bat` | double-click `baslat_mac.command` |
| **Stand mode** (phones can scan QR codes) | double-click `baslat_stant_windows.bat` | double-click `baslat_stant_mac.command` |

The launcher creates a virtual environment, installs dependencies, picks a free port and opens **http://127.0.0.1:8000/app**. Close the terminal window (or press `Ctrl+C`) to stop.

- **Stand mode** binds to the local network and encodes your LAN address in every QR code. A visitor's phone on the **same Wi-Fi** (a phone hotspot works) can then open the public passport page. Nothing is published to the internet. If the OS firewall asks, allow access on private networks.
- **Offline:** you can also open `reloop_app.html` directly. The seven offline tabs work without any server.
- **Troubleshooting** (Python not found, macOS "unidentified developer", port in use): see [`BASLAT_OKU.txt`](BASLAT_OKU.txt).

**Permanent public demo (one click):** [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/beyzanuryavuztr/ReLoop). This builds the Docker image from [`render.yaml`](render.yaml) on Render's free plan and gives you a public HTTPS URL. All 12 tabs are live, and passport QR codes open from any phone.

<details>
<summary>Manual / Docker</summary>

```bash
cd backend
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload                          # http://127.0.0.1:8000/app · /docs
```

PostgreSQL with Docker (set `POSTGRES_PASSWORD` and `RELOOP_ADMIN_KEY` in your environment or a `.env` file):

```bash
cd backend && docker compose up --build                # http://localhost:8000/app
```
</details>

**API docs:** http://127.0.0.1:8000/docs. Swagger switches to English automatically for English browsers. Any endpoint accepts `Accept-Language: en` or `?lang=en`.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["reloop_app.html<br/>(single file, works offline)"]
    JS["JS engine mirror<br/>+ TR/EN dictionaries"]
    CNN["MobileNet CNN<br/>(TF.js, in-browser)"]
  end
  subgraph Backend["FastAPI backend"]
    API["REST API + i18n layer"]
    ENG["reloop.py<br/>single source of truth"]
    CH["SHA-256 hash chain"]
    PDF["PDF / QR / DPP JSON-LD"]
  end
  DB[("SQLite / PostgreSQL")]
  UÇBS["UÇBS / TABS<br/>(planned live submission)"]

  UI --> JS
  UI -- "live tabs" --> API
  API --> ENG
  API --> CH --> DB
  API --> PDF
  API -. "anonymous aggregate" .-> UÇBS
```

- **One engine, three runtimes.** `reloop.py` is the single source of truth. The backend wraps it (`backend/app/engine_service.py`), the UI mirrors it in JavaScript, and `parite_testi.js` proves the Python and JS results are identical.
- **UI source** lives in `ui/` (`index.html`, `styles.css`, `app.js`) and `i18n/` (`tr.json`, `en.json`). `build_app.py` bundles everything, including fonts and data, into one `reloop_app.html` with no external dependencies.

### Matching formula

**Stage 1 — hard filters:** elastane below the contaminant limit · quantity ≥ 100 kg · grade at or above the buyer's floor · cotton ≥ requirement · price ≤ buyer's ceiling · distance ≤ 200 km · verification if required.

**Stage 2 — graded score (0–1):**

```
MatchScore = 0.30·fibre + 0.20·logistics + 0.15·quantity + 0.15·price + 0.10·quality + 0.10·trust
```

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && pytest -q   # 73 tests
python build_app.py && node parite_testi.js                        # 20 Python ↔ JS parity checks
python i18n/check_i18n.py                                          # TR/EN dictionary consistency
```

The suites cover:
- dashboard parity: 110/250 matched · 44% · 80.6 t diverted · 129 t CO₂e;
- engine equality and SHA-256 tamper detection;
- blind-bid / escrow state machine and role-based access;
- TR/EN response translation, PDF fonts, the stand-mode QR address and the guarded demo reset.

## Honesty notes

- **All data is synthetic** (80 factories, 250 batches, 60 buyer requests; seed = 42). A second, semi-real dataset with real geography is included for an independent run.
- **Real companies:** where real company names appear (for example, Haksa İplik), only their *publicly certified standards* are used to derive acceptance criteria. Representative firms are labelled as such.
- **Environmental figures are estimates**, labelled as assumptions with sources: CO₂ 1.6 kg/kg (conservative; ecoinvent upper bound ~2.9), water ~2,100 L/kg, at fibre level. They are not accredited measurements, and the certificates are not accredited carbon credits or GRS certificates.
- **Proof of concept:**
  - Fibre-family detection from photos uses few-shot similarity on synthetic textures.
  - UÇBS/TABS submission is validated against a local schema but not yet sent to the live system (**planned**).
  - Learning-to-rank weights are on the roadmap.

## Security

- **No secrets are stored in the repository.**
- **Demo API keys** (`demo-seller-key`, …) are intentionally public. Disable them with `RELOOP_SEED_DEMO_USERS=false` in a real deployment.
- **Admin endpoints** stay closed unless `RELOOP_ADMIN_KEY` is set (fail-closed).
- **Demo reset** (`/demo/reset`) only works when `RELOOP_DEMO_MODE=true`, and only from the host machine.
- **Configuration:** see [`backend/.env.example`](backend/.env.example).

## Project structure

| Path | What it is |
|---|---|
| `reloop.py` | Ontology, passport inconsistency checks, two-stage matching, two-layer compliance |
| `seed.py` | Deterministic synthetic ecosystem (seed = 42) |
| `ui/`, `i18n/`, `assets/fonts/` | UI source, translations and embedded fonts (Inter Tight, JetBrains Mono — SIL OFL) |
| `build_app.py` | Bundles `ui/` + `i18n/` + fonts + engine data into `reloop_app.html` |
| `backend/` | FastAPI app, Alembic migrations, tests, Docker |
| `parite_testi.js` | Python ↔ JS engine parity test |
| `baslat_*.bat` / `baslat_*.command` | Double-click launchers (normal and stand mode) |
| `docs/` | Screenshots and the design exploration (three visual directions) |
| `tools/report/` | Scripts that produced the competition report (not needed to run the app) |

## Team

| Role | Name |
|---|---|
| Co-founder & CEO — coordination, business model, backend / API | Beyzanur Yavuz |
| Co-founder & CTO — matching engine, interface, infrastructure | Şevval Asi |
| Software Architect — architecture, algorithms, regulatory compliance | Asst. Prof. Dr. Tuğçem Partal |

## License

© 2026 Arge-T ZeroCode. **All rights reserved.** You may view and run ReLoop for evaluation; any other use requires written permission. See [`LICENSE`](LICENSE). Bundled fonts and libraries keep their own licences: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
