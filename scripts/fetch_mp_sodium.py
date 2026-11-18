"""Fetch sodium insertion-electrode records from the Materials Project API.

This is a staging/audit step only. It does not alter the curated training CSV,
model, or deployed app. It reads MP_API_KEY from the project-root .env file and
never writes or prints the key.
"""

from datetime import datetime, timezone
import json
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv


ROOT = Path(__file__).resolve().parents[1]
ENDPOINT = "https://api.materialsproject.org/materials/insertion_electrodes/"
FIELDS = [
    "material_ids",
    "battery_formula",
    "working_ion",
    "framework",
    "framework_formula",
    "elements",
    "num_steps",
    "last_updated",
    # Each adj_pair represents a voltage-step row in the existing CSV.
    "adj_pairs",
]
PAGE_SIZE = 1000


def main():
    load_dotenv(ROOT / ".env")
    api_key = os.environ.get("MP_API_KEY")
    if not api_key:
        raise SystemExit(
            "MP_API_KEY is missing. Add it to the project-root .env file; "
            "do not put it in a VITE_* variable or commit it."
        )

    records = []
    total = None
    api_metadata = {}
    with httpx.Client(
        headers={"X-API-KEY": api_key, "accept": "application/json"},
        timeout=45,
    ) as client:
        skip = 0
        while total is None or skip < total:
            response = client.get(
                ENDPOINT,
                params={
                    "working_ion": "Na",
                    "_fields": ",".join(FIELDS),
                    "_limit": PAGE_SIZE,
                    "_skip": skip,
                },
            )
            response.raise_for_status()
            payload = response.json()
            page = payload.get("data") or []
            if not isinstance(page, list):
                raise SystemExit("Materials Project returned an unexpected data format.")
            if total is None:
                meta = payload.get("meta") or {}
                total = meta.get("total_doc")
                api_metadata = {
                    "api_version": meta.get("api_version"),
                    "time_stamp": meta.get("time_stamp"),
                }
            records.extend(page)
            if len(page) < PAGE_SIZE:
                break
            skip += len(page)

    wrong_ion = [r for r in records if r.get("working_ion") not in ("Na", "Element.Na")]
    if wrong_ion:
        raise SystemExit(
            f"The API returned {len(wrong_ion)} records with a non-Na working ion; "
            "refusing to stage the response."
        )

    # Materials Project derives battery_id from the lowest non-mvc material ID
    # plus the working ion. The computed property is not included in API results.
    for record in records:
        material_ids = [str(value) for value in record.get("material_ids") or []]
        eligible_ids = [value for value in material_ids if not value.startswith("mvc")]
        if not eligible_ids:
            raise SystemExit("Missing a usable material ID; refusing to stage the response.")
        record["battery_id"] = f"{min(eligible_ids)}_{record['working_ion']}"

    ids = [r["battery_id"] for r in records]
    if len(set(ids)) != len(ids):
        raise SystemExit("Duplicate derived battery_id values; refusing to stage the response.")
    voltage_steps = sum(len(r.get("adj_pairs") or []) for r in records)

    result = {
        "source": "Materials Project insertion_electrodes API",
        "endpoint": ENDPOINT,
        "query": {"working_ion": "Na", "fields": FIELDS},
        "retrieved_at_utc": datetime.now(timezone.utc).isoformat(),
        "api_metadata": api_metadata,
        "api_total_doc": total,
        "record_count": len(records),
        "voltage_step_count": voltage_steps,
        "records": records,
    }
    out_dir = ROOT / "data/staging"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / "materials_project_na_insertion_electrodes.json"
    out_path.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")

    print(f"Materials Project Na insertion-electrode records fetched: {len(records)}")
    print(f"Unique battery IDs: {len(set(ids))}")
    print(f"Voltage-step rows available for the existing dataset: {voltage_steps}")
    print(f"Staged file: {out_path.relative_to(ROOT)}")
    print("The training dataset and model artifacts were not changed.")


if __name__ == "__main__":
    main()
