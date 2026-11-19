# CrystalForge

A full-stack battery-material screening application built with React, TypeScript, Vite and FastAPI. It includes Supabase authentication and PostgreSQL-backed private account data, a trained voltage model, a 6,660-row dataset spanning seven working ions, reference-based elemental economics, discovery ranking, comparison, and PDF/CSV reports. The dataset now includes 475 sodium voltage steps from Materials Project insertion-electrode records.

## Run on Windows (PowerShell)

Install **Python 3.11 or 3.12**, **Node.js 22 LTS or newer**, and Git. Python 3.14 is not the tested environment.

```powershell
git clone https://github.com/viveksingh130707/crystalforge.git
cd CrystalForge
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
cd frontend
npm.cmd ci
npm.cmd run build
cd ..
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

If using Python 3.11, substitute `py -3.11` in the venv command. If PowerShell blocks activation, run `.\.venv\Scripts\python.exe -m pip install -r requirements.txt` and use that same Python executable for Uvicorn instead of activation. Use the repository root for all Python commands.

Open **http://127.0.0.1:8000**. API documentation: **http://127.0.0.1:8000/docs**.

The trained model is included; training is not needed for the first run. First-time dependency installation requires internet access. For Supabase setup, see [SUPABASE_SETUP.md](SUPABASE_SETUP.md).

The in-app CrystalForge Assistant uses Gemini through the FastAPI backend. Set `GEMINI_API_KEY` in the project-root `.env` for local development and as a server-only environment variable on Render. Optionally set `GEMINI_MODEL`; the default is `gemini-3.8-flash`. Never add the Gemini key to a `VITE_` variable or commit a real key. Chat requests require a signed-in user, are not saved by CrystalForge, and are sent to Gemini to generate responses.

## Development

Run FastAPI as above. In a second terminal:

```powershell
cd CrystalForge\frontend
npm.cmd run dev
```

Open the Vite URL printed in the terminal. Vite proxies `/api` to port 8000. To refresh the single-server version, run `npm.cmd run build` again.

## Included workflows

- **Home:** spacious light/olive scientific landing page.
- **Predict Material:** formula inputs or exact catalog record; real model inference; 90% marginal calibrated interval; analogous materials; elemental economics. Run again to see a what-if comparison.
- **Discovery Studio:** ion, voltage window, optional structure/cost constraints, adjustable cost/sustainability/performance priorities. Ranks existing records, with numeric score contributions.
- **Materials:** server-side search, filters, sorting, pagination, card/table views.
- **Material profile:** electrochemistry, source metadata, real-CIF viewer or honest unavailable state, economics, similar materials.
- **Comparison:** 2–4 catalog candidates; voltage chart, property table and criterion-specific highlights.
- **Analytics / Model Information:** dataset distributions, five evaluated regressors, test scatterplot, residual distribution, uncertainty and split disclosure.
- **History:** automatic persistence, open, rerun, compare catalog predictions and delete.
- **Saved materials:** persistent bookmarks and editable research notes.
- **Reports:** PDF and CSV downloads for catalog profiles and saved predictions.
- **CrystalForge Assistant:** signed-in, context-aware Gemini chat for materials and model questions; conversations are sent to Gemini but not saved by CrystalForge.

## Scientific interpretation

Only **electrode voltage** is model-predicted. Capacity, band gap, formation energy, energy above hull and source structure metadata are dataset values. Cost, sustainability and ranking are calculated. CIF coordinates must come from actual supplied structures.

The dataset describes charged and discharged states. The model uses the **discharged formula**, working ion, discharge fraction and available crystal metadata. It predicts the supplied target voltage and does not resolve a full voltage profile or all possible intercalation steps from a formula alone. Use catalog mode to identify a specific record. Distinct records can share formulas and battery IDs; stable `cf-00001` style row IDs distinguish them.

For novel formula inputs, dataset-only properties are unavailable rather than borrowed from unrelated compounds. The formula, working ion and space group are checked, but these checks do not prove synthesizability or stability. What-if results are hypothetical research screening only. Structure space group consistency is checked against crystal system ranges.

### Model training

```powershell
python3 -m ml.train
```

Training recomputes consistent elemental composition descriptors; it does **not** ingest historical prediction columns, target-derived labels, split labels, cost or sustainability as input features. The supplied Magpie features are not mixed with a different live featurizer. The exact feature names are recorded in model metadata.

By default, rows are grouped by `battery_id` and assigned to an 80/20 train/test split with a fixed random seed. Five group folds are assigned within the training portion: folds 1–3 fit candidates, fold 0 selects by validation MAE, and fold 4 calibrates split-conformal absolute-residual intervals. Test data is not used in training, selection or calibration. This evaluates unseen battery records, but related framework formulas can occur in both partitions.

**Selected:** Gradient Boosting. **Battery-ID test:** MAE 0.496 V, RMSE 0.771 V, R² 0.735. The test contains 460 framework formulas that also occur in training, so these scores do not establish accuracy on entirely unseen chemistry families. The previous stricter framework-heldout evaluation is retained in `reports/evaluation_framework.json`: MAE 0.537 V, RMSE 0.810 V, R² 0.672. Its Na-only holdout (97 voltage steps across 58 frameworks) has MAE 0.501 V, RMSE 0.692 V and R² 0.617. These Na target values are Materials Project computed data, not experimental measurements. The active battery-ID model report is `reports/evaluation.json`.

For the stricter unseen-framework benchmark, run `python3 -m ml.train --split-strategy framework`. That split keeps matching framework compositions out of both partitions. Both evaluations are internal validation on computed dataset targets, not proof of performance on synthesized electrodes. Conformal intervals do not guarantee accuracy for individual compounds or out-of-domain chemistry; source provenance has not been independently verified.

### Sodium data refresh

The Na additions use the existing 177-column dataset schema and the same 132 Matminer Magpie composition descriptors as the original rows. One older Materials Project ID is absent from the current summary collection; symmetry and band gap are recovered from its Materials Project task structure, while unavailable formation energy is left blank. Historical DNN/SVR/KRR/Random Forest prediction columns are left blank for new records rather than filled with fabricated predictions; CrystalForge's current trained predictions live in the model artifacts.

To refresh this data, install the optional data-preparation dependencies, set `MP_API_KEY` in the project-root `.env` file, and run:

```powershell
python -m pip install -r requirements-data.txt
python scripts/fetch_mp_sodium.py
python scripts/import_mp_sodium.py
python -m ml.train
```

The API key is read only for retrieval and must not be committed. Staged API responses and the pre-import CSV backup are stored under the ignored `data/staging/` directory.

### Cost and sustainability

Cost is `sum(element mass fraction × reference elemental USD/kg)`. Reference prices are **historical indicative values**, not live commodity quotes or manufacturing costs. Missing prices prevent a complete cost total. Per-element amounts, reference URLs and statuses are visible.

Sustainability is a transparent **heuristic screening indicator**, not a lifecycle assessment: compute `clip((log10(crust abundance in mg/kg) + 6) / 12 × 100, 0, 100)` per element, apply a 0.75 multiplier to reference-flagged critical elements, then take the composition's atomic-fraction-weighted mean. Missing abundance prevents a complete score. It does not measure emissions, toxicity, recyclability or ethical sourcing.

Ranking normalizes explicit criterion contributions and discloses its formula. Missing cost/sustainability excludes a candidate when that criterion has positive priority; missing capacity/stability contributes zero. The score is not a probability of success.

### Actual crystal structures

The dataset includes Materials Project identifiers and URLs. The backend fetches a verified structure on demand using the server-side `MP_API_KEY`, caches it locally as CIF, and uses the Materials Project tasks endpoint for legacy IDs missing from the summary endpoint. It never displays fabricated atoms. On Render, set `MP_API_KEY` as a private backend environment variable; for local use, set it in the project-root `.env` file.

To enable a verified structure, obtain the correct discharged-state CIF from its source and save it as:

```text
data/structures/<preferred_structure_mp_id>.cif
```

For example, a record mapped to `mp-1236215` expects `data/structures/mp-1236215.cif`. Use only a CIF that actually matches that ID. The backend parses it with pymatgen and returns lattice vectors and Cartesian atomic positions. The lazy-loaded Three.js viewer supports rotate, zoom, reset, atoms, distance-guide bonds, cell, legend and fullscreen. Bonds are a visual distance heuristic, not a chemical bond-order calculation. No automatic external structure retrieval or Materials Project API key is configured.

## Project layout

```text
frontend/src/      React routes, components, API client, responsive styles
backend/           FastAPI routes, data validation and static build serving
backend/services/  Catalog, economics, discovery, SQLite persistence, exports
ml/                Shared feature builder and offline training/evaluation
models/            Trusted trained model, transformed catalog, metadata
reports/           Reproducible evaluation results
data/             Supplied CSVs; local SQLite database; optional CIFs
tests/             API workflows, scientific validation, economics and leakage checks
docs/              Supplied product specification
```

`data/application.db` is an ignored local-development artifact; private profiles, preferences, saved materials, prediction history, and reports use Supabase with row-level security. The legacy local history endpoints are disabled. Do not use the SQLite file as production storage on Cloud Run because its container filesystem is temporary.

## Deploy on Google Cloud Run

The included `Dockerfile` builds the Vite frontend and serves it with FastAPI. Use the Google Cloud project created for CrystalForge, enable billing, then from this repository root run:

```sh
gcloud config set project crystalforge
gcloud run deploy crystalforge --source . --region asia-south1 --allow-unauthenticated --min 0 --memory 2Gi
```

`--min 0` avoids idle-instance charges, but the first request after an idle period may have a cold start. Setting a minimum instance to `1` can reduce that delay and incurs charges while idle. After deployment, add the Cloud Run URL to Supabase Authentication → URL Configuration as the Site URL and an allowed redirect URL (`https://YOUR-SERVICE-URL/**`). The Google OAuth client should keep Supabase's `/auth/v1/callback` as its authorized redirect URI. Keep any Supabase secret key only in Cloud Run's server-side environment/secrets; never add it to the frontend build or Git.

Model artifacts are pickle-based trusted local assets: never replace them with untrusted downloaded joblib files. Use the pinned Python dependencies or retrain in your environment. Dataset changes require `python -m ml.train` to regenerate the model and catalog caches together. Dataset licensing and provenance follow the supplied source; no independent laboratory certification is implied.

## Browser verification

CI is configured to build the app and run Playwright desktop workflows and mobile overflow checks. To run locally after building:

```powershell
cd frontend
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Stop any existing server on port 8000 first. The browser-test runner starts its own backend. The development environment verified the API tests and production frontend build, but blocked browser execution; browser tests were authored and are pending execution on a supported runner.
