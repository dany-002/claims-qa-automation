# Apex Claims Management — Full-Stack QA Automation Framework

[![Apex Claims E2E & API Tests](https://github.com/dany-002/claims-qa-automation/actions/workflows/playwright.yml/badge.svg)](https://github.com/dany-002/claims-qa-automation/actions/workflows/playwright.yml)

An end-to-end QA automation framework and full-stack Insurance Claims Management system built with **Playwright, TypeScript, k6, Node.js/Express, React, and PostgreSQL**.

This repository demonstrates production-style test architecture—combining UI automation, REST API contract testing, programmatic test data seeding, Page Object Model (POM), API load testing, and CI/CD execution in GitHub Actions.

---

## System & Test Architecture

```text
                        ┌─────────────────────────────────────────┐
                        │        Playwright Test Suite (e2e)      │
                        │  ┌──────────────┐   ┌────────────────┐  │
                        │  │ UI Specs (8) │   │ API Specs (3)  │  │
                        │  │  via POMs    │   │ + API Seeding  │  │
                        │  └──────┬───────┘   └───────┬────────┘  │
                        └─────────┼───────────────────┼───────────┘
                                  │ Browser (Chromium)│ HTTP (REST / JWT)
                                  ▼                   ▼
                        ┌──────────────────┐  ┌───────────────────┐
                        │  React Frontend  ├──►  Node/Express API │◄── k6 Load Test
                        │  (localhost:5173)│  │  (localhost:4000) │    (20 Concurrent VUs)
                        └──────────────────┘  └─────────┬─────────┘
                                                        │ SQL
                                                        ▼
                                              ┌───────────────────┐
                                              │   PostgreSQL 15   │
                                              │  (localhost:5432) │
                                              └───────────────────┘
```

---

## Key Engineering & Testing Decisions

| Area | Design Choice | Rationale & Trade-off |
| :--- | :--- | :--- |
| **Page Object Model** | Strict separation of UI actions (`e2e/pages/`) from test assertions (`e2e/tests/`). | Keeps locator maintenance centralized while ensuring tests remain readable and assertion logic stays explicit in spec files. Avoided over-engineering POMs for static/single-check views. |
| **Test Data Management** | API-driven seeding in `test.beforeEach` (`POST /api/auth/login` + `POST /api/claims`). | Eliminates slow, brittle UI setup for Adjuster workflows and guarantees a fresh `SUBMITTED` claim before every test run. |
| **Concurrency Strategy** | Sequential execution (`--workers=1`) against a shared PostgreSQL instance. | Prevents database race conditions when Adjuster tests mutate top-row claim states. *(See Scaling Roadmap below for parallelization strategy.)* |
| **CI/CD Reliability** | Ephemeral PostgreSQL 15 service container + `npx wait-on` health checks + `if: always()` artifact upload. | Ensures deterministic runs from a clean database state, prevents tests from firing before servers boot, and preserves HTML reports specifically when failures occur. |

---

## Test Coverage & Requirements Traceability

The automated suite validates **11 core scenarios (8 UI + 3 API)** mapped directly to the insurance domain specifications in `docs/BRD.md` and `docs/FRD.md`.

| Test Suite | Layer | Count | Business Workflows & Rules Verified |
| :--- | :--- | :---: | :--- |
| `e2e/tests/login.spec.ts` | UI | 3 | Policyholder authentication, Adjuster role-based routing, invalid credential rejection |
| `e2e/tests/claims.spec.ts` | UI | 2 | Claim submission on `ACTIVE` policy; enforcement of **BR-01** (blocking claims on `EXPIRED` policies) |
| `e2e/tests/adjuster.spec.ts` | UI + API | 3 | End-to-end Adjuster lifecycle: `SUBMITTED -> UNDER_REVIEW -> APPROVED`, hold-to-close (`CLOSED`), and `REJECTED` with mandatory reason |
| `e2e/tests/api.spec.ts` | API | 3 | Service health (`/api/health`), JWT authentication contract, and REST endpoint status/payload validation |

*Manual exploratory & API testing artifacts are also included under `Postman/` (exported collection) and `docs/` (`BRD.md`, `FRD.md`).*

---

## Performance Testing (k6)

A k6 load test (`performance/claims-load.js`) simulates concurrent user traffic against the Express + PostgreSQL backend to measure API stability and latency under load.

* **Load Profile:** Ramps up to 10 VUs (15s), holds at 20 concurrent VUs (30s), and ramps down to 0 VUs (15s).
* **User Flow:** Authenticates via `POST /api/auth/login` and fetches claims via `GET /api/claims` using the returned JWT token.
* **SLA Thresholds:** Error rate `< 1%` (`http_req_failed`) and `p(95)` response time `< 500ms` (`http_req_duration`).
* **Benchmark & Bottleneck Finding:**
  * **1 VU Baseline:** `0%` error rate, `p(95) = 102.27ms` (Pass).
  * **20 Concurrent VUs (778 total requests):** Maintained a **`0%` error rate** across all 389 iterations, while `p(95)` latency rose to **`1.19s`** (breaching the `500ms` SLA)—pinpointing CPU contention from repeated concurrent `bcrypt` password hashing during login impacting downstream `/api/claims` response times.

---

## CI/CD Pipeline Overview

Configured in `.github/workflows/playwright.yml`, the pipeline triggers on every `push` and `pull_request` to `main` on `ubuntu-latest`:
* **`schedule` (`0 2 * * *`):** Scheduled daily regression run at 2:00 AM UTC (7:30 AM IST) — *note: GitHub pauses scheduled runs on public repos after 60 days of inactivity.*
* **`workflow_dispatch`:** Enables a manual **Run workflow** button in the GitHub Actions tab for on-demand smoke runs without pushing code.

1. **Provision Database:** Spins up an isolated `postgres:15` service container with health checks (`pg_isready`).
2. **Clean Install:** Runs `npm ci` across `backend`, `frontend`, and `e2e` for reproducible dependency resolution, then installs Playwright Chromium binaries.
3. **Seed & Boot:** Executes `npm run seed`, starts the Express API and Vite frontend in the background, and blocks via `wait-on` until `/api/health` and `:5173` respond.
4. **Execute & Archive:** Runs `npx playwright test --project=chromium --workers=1` and uploads `e2e/playwright-report/` as a downloadable artifact (`retention-days: 14`, `if: always()`).


---

## Project Structure

```text
apex-claims-qa-portfolio/
├── .github/workflows/
│   └── playwright.yml         # GitHub Actions CI pipeline
├── backend/                   # Express + TypeScript REST API, JWT auth, PostgreSQL schema & seed
├── frontend/                  # React + TypeScript Policyholder & Adjuster portals
├── e2e/
│   ├── pages/                 # Page Object Models (loginpage, claimspage, adjusterpage)
│   ├── tests/                 # UI & API test specifications
│   └── playwright.config.ts   # Playwright test runner configuration
├── performance/
│   └── claims-load.js         # k6 API load test script (20-VU ramp-up + SLA thresholds)
├── docs/                      # Insurance domain BRD.md & FRD.md
└── Postman/                   # Exported Postman API test collection
```

---

## Local Setup & Execution

### Prerequisites
- Node.js v20+
- PostgreSQL 15+ running locally (configure connection in `backend/.env`)
- [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) (for running performance tests)

### 1. Start Backend & Seed Baseline Data
```bash
cd backend
npm ci
npm run seed
npm run dev
```

### 2. Start Frontend
```bash
cd frontend
npm ci
npm run dev
```

### 3. Execute Playwright Test Suite
```bash
cd e2e
npm ci
npx playwright install chromium
npx playwright test --project=chromium --workers=1
```

### 4. Inspect HTML Test Report
```bash
npx playwright show-report
```

### 5. Run k6 Load Test
*(With the backend running on port `4000`)*
```bash
k6 run performance/claims-load.js
```

---

## Known Limitations & Scaling Roadmap

- **Parallel Worker Scaling:** Currently runs with `--workers=1` because Adjuster tests target `.first()` matching rows in a shared DB. Next iteration: capture the unique `claim_id` returned by the API seed response and target rows by ID to enable full multi-worker parallelization.
- **Cross-Browser Matrix:** Expand GitHub Actions to run a matrix across Chromium, Firefox, and WebKit on nightly schedules while keeping Chromium as the fast PR gate.
- **Demo Walkthrough:** *Link to 2-minute architectural & CI walkthrough video (in progress).*