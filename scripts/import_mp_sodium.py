"""Append Materials Project Na insertion-electrode voltage steps to the CSV.

Run after scripts/fetch_mp_sodium.py. The source API key is read from the
process environment or the project-root .env and is never written to disk.
The staged API response is retained for provenance and safe re-runs.
"""

from __future__ import annotations

import csv
import hashlib
import json
import os
import shutil
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

import httpx
import numpy as np
from dotenv import load_dotenv
from matminer.featurizers.composition import ElementProperty
from pymatgen.core import Composition
from pymatgen.core import Structure
from pymatgen.symmetry.analyzer import SpacegroupAnalyzer

from backend.services.economics import economics


ROOT = Path(__file__).resolve().parents[1]
DATASET_PATH = ROOT / "data/crystalforge_dataset_enriched.csv"
STAGING_DIR = ROOT / "data/staging"
ELECTRODE_STAGE_PATH = STAGING_DIR / "materials_project_na_insertion_electrodes.json"
SUMMARY_STAGE_PATH = STAGING_DIR / "materials_project_na_summary.json"
TASK_STAGE_PATH = STAGING_DIR / "materials_project_na_legacy_tasks.json"
BACKUP_PATH = STAGING_DIR / "crystalforge_dataset_enriched_before_na.csv"
SUMMARY_ENDPOINT = "https://api.materialsproject.org/materials/summary/"
SPLIT_METHOD = "deterministic_sha256_framework_formula_80_20_v2"
SUMMARY_FIELDS = (
    "material_id,symmetry,formation_energy_per_atom,band_gap,energy_above_hull"
)
SUMMARY_BATCH_SIZE = 100

PRICE_REFERENCE = "https://en.wikipedia.org/wiki/Prices_of_chemical_elements"
CRITICALITY_REFERENCE = (
    "https://www.usgs.gov/programs/mineral-resources-program/science/"
    "about-2025-list-critical-minerals"
)
CIF_METHOD = "Materials Project website Export As CIF or mp-api get_structure_by_material_id"


def _api_key() -> str:
    load_dotenv(ROOT / ".env")
    key = os.environ.get("MP_API_KEY", "").strip()
    if not key:
        raise SystemExit(
            "MP_API_KEY is missing. Set it in the process environment or project-root .env."
        )
    return key


def _source_rows(stage: dict) -> list[tuple[dict, dict]]:
    out: list[tuple[dict, dict]] = []
    for record in stage.get("records", []):
        if record.get("working_ion") not in ("Na", "Element.Na"):
            raise ValueError("Staged source contains a non-sodium working ion.")
        battery_id = record.get("battery_id")
        framework = record.get("framework_formula")
        if not battery_id or not framework:
            raise ValueError("A staged electrode is missing its battery ID or framework formula.")
        for pair in record.get("adj_pairs") or []:
            required = (
                "formula_charge",
                "formula_discharge",
                "id_charge",
                "id_discharge",
                "fracA_charge",
                "fracA_discharge",
                "average_voltage",
                "capacity_grav",
                "capacity_vol",
                "max_delta_volume",
                "stability_discharge",
            )
            if any(pair.get(field) is None for field in required):
                raise ValueError(
                    f"A staged voltage step for {battery_id} lacks a required field."
                )
            out.append((record, pair))
    return out


def _fetch_summaries(
    client: httpx.Client, material_ids: list[str]
) -> tuple[dict[str, dict], list[str]]:
    summaries: dict[str, dict] = {}
    for start in range(0, len(material_ids), SUMMARY_BATCH_SIZE):
        batch = material_ids[start : start + SUMMARY_BATCH_SIZE]
        response = client.get(
            SUMMARY_ENDPOINT,
            params={
                "material_ids": ",".join(batch),
                "_fields": SUMMARY_FIELDS,
                "_limit": len(batch),
            },
        )
        response.raise_for_status()
        payload = response.json()
        for item in payload.get("data") or []:
            material_id = item.get("material_id")
            if material_id:
                summaries[str(material_id)] = item
    missing = sorted(set(material_ids) - set(summaries))
    return summaries, missing


def _fetch_legacy_tasks(
    client: httpx.Client, material_ids: list[str]
) -> tuple[dict[str, dict], list[dict], list[str], dict]:
    """Recover legacy IDs absent from summary using MP's supported tasks endpoint."""
    if not material_ids:
        return {}, [], [], {}
    response = client.get(
        "https://api.materialsproject.org/materials/tasks/",
        params={
            "task_ids": ",".join(material_ids),
            "_fields": "task_id,structure,output",
            "_limit": len(material_ids),
        },
    )
    response.raise_for_status()
    payload = response.json()
    fallbacks: dict[str, dict] = {}
    stage_records = []
    for task in payload.get("data") or []:
        bare_task_id = str(task.get("task_id") or "").removeprefix("mp-")
        material_id = f"mp-{bare_task_id}"
        if material_id not in material_ids or not task.get("structure"):
            continue
        structure = Structure.from_dict(task["structure"])
        analyzer = SpacegroupAnalyzer(structure, symprec=0.1, angle_tolerance=5.0)
        symbol = analyzer.get_space_group_symbol()
        output = task.get("output") or {}
        fallbacks[material_id] = {
            "material_id": material_id,
            "symmetry": {
                "crystal_system": analyzer.get_crystal_system().capitalize(),
                "number": analyzer.get_space_group_number(),
                "symbol": symbol,
            },
            "formation_energy_per_atom": None,
            "band_gap": output.get("bandgap"),
            "energy_above_hull": None,
            "_property_source": "Materials Project tasks endpoint; symmetry derived from task structure",
        }
        stage_records.append(
            {
                "material_id": material_id,
                "task_id": task.get("task_id"),
                "structure": task["structure"],
                "band_gap": output.get("bandgap"),
            }
        )
    still_missing = sorted(set(material_ids) - set(fallbacks))
    return fallbacks, stage_records, still_missing, payload.get("meta") or {}


def _magpie_values(featurizer: ElementProperty, formula: str, labels: list[str]) -> dict:
    composition = Composition(formula, strict=True)
    values = featurizer.featurize(composition)
    if len(values) != len(labels):
        raise ValueError(f"Magpie feature count changed for {formula}.")
    return {
        label: (float(value) if np.isfinite(value) else "")
        for label, value in zip(labels, values)
    }


def _economics_columns(formula: str) -> dict:
    result = economics(formula)
    comp = Composition(formula, strict=True)
    breakdown = {item["element"]: item for item in result["breakdown"]}
    abundance_values = [item["abundance"] for item in breakdown.values()]
    all_abundances = all(value is not None for value in abundance_values)
    weighted_abundance = (
        sum(
            comp.get_atomic_fraction(element) * breakdown[element.symbol]["abundance"]
            for element in comp.elements
        )
        if all_abundances
        else None
    )
    # Existing data uses human-readable USGS commodity names for linked elements.
    ref_by_element = _element_reference()
    critical_elements = []
    criticality_fraction = 0.0
    for element in comp.elements:
        ref = ref_by_element.get(element.symbol, {})
        if str(ref.get("criticality_status_2025", "")).startswith("USGS_2025"):
            criticality_fraction += float(comp.get_atomic_fraction(element))
            note = str(ref.get("critical_commodity_note", "")).strip()
            label = f"{element.symbol}({note})" if note else element.symbol
            critical_elements.append(label)

    missing_prices = result["missing_prices"]
    missing_abundance = result["missing_abundance"]
    price_status = (
        "COMPLETE_HISTORICAL_INDICATIVE"
        if not missing_prices
        else "INCOMPLETE_MISSING_PRICE:" + ";".join(sorted(missing_prices))
    )
    abundance_status = (
        "COMPLETE_HEURISTIC_V1"
        if not missing_abundance
        else "INCOMPLETE_MISSING_ABUNDANCE:" + ";".join(sorted(missing_abundance))
    )
    return {
        "material_formula_for_cost_and_sustainability": formula,
        "elements_in_material": ";".join(sorted(element.symbol for element in comp.elements)),
        "estimated_raw_material_cost_usd_per_kg": result["cost"] or "",
        "cost_estimate_status": price_status,
        "cost_price_reference": PRICE_REFERENCE,
        "weighted_mean_crust_abundance_mg_per_kg": (
            round(weighted_abundance, 4) if weighted_abundance is not None else ""
        ),
        "lowest_constituent_crust_abundance_mg_per_kg": (
            round(min(abundance_values), 4) if all_abundances else ""
        ),
        "critical_elements_2025": ";".join(sorted(critical_elements)),
        "criticality_atomic_fraction": round(criticality_fraction, 4),
        "sustainability_score_v1": result["sustainability"] or "",
        "sustainability_score_status": abundance_status,
        "abundance_criticality_reference": f"{PRICE_REFERENCE} | {CRITICALITY_REFERENCE}",
    }


@lru_cache(maxsize=1)
def _element_reference() -> dict[str, dict]:
    path = ROOT / "data/crystalforge_element_reference.csv"
    with path.open(newline="", encoding="utf-8") as handle:
        return {row["element_symbol"]: row for row in csv.DictReader(handle)}


def _canonical_framework(formula: str) -> str:
    try:
        return Composition(formula, strict=True).reduced_formula
    except Exception as exc:
        raise ValueError(f"Cannot normalize framework formula {formula!r}.") from exc


def _split_for(group: str) -> tuple[str, str]:
    is_test = int(hashlib.sha256(group.encode("utf-8")).hexdigest()[:16], 16) / 2**64 < 0.2
    if is_test:
        return "test", ""
    fold_hash = hashlib.sha256(f"{SPLIT_METHOD}:cv:{group}".encode("utf-8")).hexdigest()
    return "train", str(int(fold_hash[:16], 16) % 5)


def main() -> None:
    api_key = _api_key()
    if not ELECTRODE_STAGE_PATH.exists():
        raise SystemExit(
            "The sodium electrode response is not staged. Run scripts/fetch_mp_sodium.py first."
        )
    stage = json.loads(ELECTRODE_STAGE_PATH.read_text(encoding="utf-8"))
    source_rows = _source_rows(stage)
    if not source_rows:
        raise SystemExit("The staged Materials Project response contains no voltage steps.")

    material_ids = sorted({str(pair["id_discharge"]) for _, pair in source_rows})
    with httpx.Client(
        headers={"X-API-KEY": api_key, "accept": "application/json"}, timeout=60
    ) as client:
        summaries, summary_missing = _fetch_summaries(client, material_ids)
        fallbacks, task_records, still_missing, task_metadata = _fetch_legacy_tasks(
            client, summary_missing
        )
    if still_missing:
        raise RuntimeError(
            f"Materials Project summary and tasks data are both missing {len(still_missing)} "
            f"discharge IDs; examples: {', '.join(still_missing[:5])}"
        )
    summaries.update(fallbacks)

    # Keep a non-secret copy of the exact summary records used to enrich the CSV.
    summary_stage = {
        "source": SUMMARY_ENDPOINT,
        "fields": SUMMARY_FIELDS.split(","),
        "retrieved_at_utc": datetime.now(timezone.utc).isoformat(),
        "records": [summaries[material_id] for material_id in material_ids],
    }
    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    SUMMARY_STAGE_PATH.write_text(
        json.dumps(summary_stage, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    TASK_STAGE_PATH.write_text(
        json.dumps(
            {
                "source": "Materials Project materials/tasks API",
                "api_metadata": task_metadata,
                "retrieved_at_utc": datetime.now(timezone.utc).isoformat(),
                "records": task_records,
            },
            indent=2,
            allow_nan=False,
        )
        + "\n",
        encoding="utf-8",
    )

    if not DATASET_PATH.exists():
        raise SystemExit(f"Existing training dataset not found: {DATASET_PATH}")
    with DATASET_PATH.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        columns = reader.fieldnames
        existing_rows = list(reader)
    if not columns:
        raise SystemExit("The current dataset has no header row.")
    magpie_labels = columns[18:150]
    featurizer = ElementProperty.from_preset("magpie")
    actual_labels = featurizer.feature_labels()
    if magpie_labels != actual_labels:
        raise SystemExit(
            "The current Magpie descriptor columns do not match matminer 0.10.1. "
            "The CSV was left unchanged."
        )

    existing_keys = {
        (row["battery_id"], row["id_charge"], row["id_discharge"], row["working_ion"])
        for row in existing_rows
    }
    incoming_keys = set()
    timestamp = stage.get("retrieved_at_utc", "unknown retrieval time")
    api_version = (stage.get("api_metadata") or {}).get("api_version") or "unspecified"
    provenance = (
        "Materials Project insertion_electrodes API (Na voltage steps) and summary API "
        f"(symmetry and thermodynamic properties); retrieved {timestamp}; "
        f"MP API version {api_version}."
    )

    new_rows: list[dict] = []
    duplicate_count = 0
    for record, pair in source_rows:
        battery_id = str(record["battery_id"])
        charge_id = str(pair["id_charge"])
        discharge_id = str(pair["id_discharge"])
        row_key = (battery_id, charge_id, discharge_id, "Na")
        if row_key in incoming_keys:
            raise ValueError(f"Duplicate source voltage-step key: {row_key}")
        incoming_keys.add(row_key)
        if row_key in existing_keys:
            duplicate_count += 1
            continue

        charge_formula = str(pair["formula_charge"])
        discharge_formula = str(pair["formula_discharge"])
        # Fail before modifying the curated CSV if any formula or descriptor is invalid.
        Composition(charge_formula, strict=True)
        discharge_composition = Composition(discharge_formula, strict=True)
        summary = summaries[discharge_id]
        symmetry = summary.get("symmetry") or {}
        crystal_system = symmetry.get("crystal_system") or "Unknown"
        if crystal_system not in {
            "Triclinic", "Monoclinic", "Orthorhombic", "Tetragonal",
            "Trigonal", "Hexagonal", "Cubic",
        }:
            crystal_system = "Unknown"
        space_group_number = symmetry.get("number")
        symbol = str(symmetry.get("symbol") or "")
        bravais_lattice = symbol.strip()[:1].upper()
        if bravais_lattice not in {"A", "C", "F", "I", "P", "R"}:
            bravais_lattice = ""

        row = {column: "" for column in columns}
        row.update(
            battery_id=battery_id,
            working_ion="Na",
            formula_charge=charge_formula,
            formula_discharge=discharge_formula,
            id_charge=charge_id,
            id_discharge=discharge_id,
            framework_formula=str(record["framework_formula"]),
            frac_charge=pair["fracA_charge"],
            frac_discharge=pair["fracA_discharge"],
            crystal_system=crystal_system,
            space_group_number=space_group_number if space_group_number is not None else "",
            bravais_lattice=bravais_lattice,
            e_above_hull=pair["stability_discharge"],
            formation_energy_per_atom=summary.get("formation_energy_per_atom", ""),
            band_gap=summary.get("band_gap", ""),
            max_delta_volume=pair["max_delta_volume"],
            capacity_grav=pair["capacity_grav"],
            capacity_vol=pair["capacity_vol"],
            target_voltage=pair["average_voltage"],
            good_electrode=int(float(pair["average_voltage"]) >= 3.0),
            preferred_structure_mp_id=discharge_id,
            materials_project_structure_url=(
                "https://next-gen.materialsproject.org/materials/"
                f"{discharge_id}?material_ids={discharge_id}"
            ),
            cif_mapping_status="MAPPED_TO_MATERIALS_PROJECT_ID",
            cif_retrieval_method=CIF_METHOD,
            source_provenance=provenance,
        )
        if discharge_id in fallbacks:
            row["source_provenance"] = (
                provenance
                + " Symmetry and band gap recovered from the Materials Project tasks API; "
                "formation energy per atom is unavailable for this legacy ID."
            )
        row.update(_magpie_values(featurizer, discharge_formula, magpie_labels))
        row.update(_economics_columns(discharge_formula))
        new_rows.append(row)

    combined = existing_rows + new_rows
    seen_groups: dict[str, tuple[str, str]] = {}
    for row in combined:
        group = _canonical_framework(row["framework_formula"])
        split, fold = _split_for(group)
        previous = seen_groups.get(group)
        if previous and previous != (split, fold):
            raise AssertionError("Framework split assignment is not deterministic.")
        seen_groups[group] = (split, fold)
        row["split_group_id"] = group
        row["data_split"] = split
        row["cv_fold_5"] = fold
        row["split_method"] = SPLIT_METHOD

    if len(combined) != len(existing_rows) + len(new_rows):
        raise AssertionError("Unexpected combined dataset row count.")
    if not BACKUP_PATH.exists():
        shutil.copy2(DATASET_PATH, BACKUP_PATH)

    temporary = DATASET_PATH.with_suffix(".csv.tmp")
    with temporary.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="raise")
        writer.writeheader()
        writer.writerows(combined)
    temporary.replace(DATASET_PATH)

    print(f"Existing dataset rows: {len(existing_rows)}")
    print(f"New Na voltage-step rows appended: {len(new_rows)}")
    print(f"Existing source rows skipped on re-run: {duplicate_count}")
    print(f"Combined dataset rows: {len(combined)}")
    print(f"Distinct Na battery IDs: {len({r['battery_id'] for r in new_rows})}")
    print(f"Schema columns retained: {len(columns)}")
    print(f"Framework groups: {len(seen_groups)}; test framework groups: "
          f"{sum(split == 'test' for split, _ in seen_groups.values())}")
    print(f"Dataset backup: {BACKUP_PATH.relative_to(ROOT)}")
    print("Legacy DNN/SVR/KRR/Random Forest prediction columns remain blank for new Na rows.")


if __name__ == "__main__":
    main()
