import numpy as np
from backend.services.catalog import catalog


def discover(p):
    c = catalog()
    if not c.bundle:
        raise RuntimeError("Model unavailable. Train the model first.")
    d = c.df
    d = d[d.working_ion == p["working_ion"]]
    if p.get("crystal_system"):
        d = d[d.crystal_system == p["crystal_system"]]
    if p.get("space_group_number"):
        d = d[d.space_group_number == p["space_group_number"]]
    d = d[(d.prediction >= p["voltage_min"]) & (d.prediction <= p["voltage_max"])]
    if p.get("cost_max") is not None:
        d = d[d.cost <= p["cost_max"]]
    if p["cost_priority"] > 0:
        d = d[d.cost.notna()]
    if p["sustainability_priority"] > 0:
        d = d[d.sustainability.notna()]
    target = (p["voltage_min"] + p["voltage_max"]) / 2
    width = max(0.25, (p["voltage_max"] - p["voltage_min"]) / 2)
    weights = {
        "voltage_match": 1,
        "performance": p["performance_priority"] / 100,
        "cost": p["cost_priority"] / 100,
        "sustainability": p["sustainability_priority"] / 100,
        "stability": p["performance_priority"] / 100,
    }
    total = sum(weights.values())
    # Score the filtered catalogue as compact arrays. Building a nested record
    # dictionary for every match can use hundreds of MB on broad searches,
    # even though the API only returns ten results.
    prediction = d["prediction"].to_numpy(dtype=float, copy=False)
    capacity = d["capacity_grav"].to_numpy(dtype=float, na_value=np.nan, copy=False)
    cost = d["cost"].to_numpy(dtype=float, na_value=np.nan, copy=False)
    sustainability = d["sustainability"].to_numpy(
        dtype=float, na_value=np.nan, copy=False
    )
    stability = d["e_above_hull"].to_numpy(dtype=float, na_value=np.nan, copy=False)

    scores = {
        "voltage_match": np.maximum(0, 1 - np.abs(prediction - target) / (2 * width)),
        "performance": np.where(np.isfinite(capacity), np.clip(capacity / 300, 0, 1), 0),
        "cost": np.where(np.isfinite(cost), 1 / (1 + cost / 25), 0),
        "sustainability": np.where(np.isfinite(sustainability), sustainability / 100, 0),
        "stability": np.where(
            np.isfinite(stability),
            np.maximum(0, 1 - np.maximum(0, stability) / 0.2),
            0,
        ),
    }
    contribution_arrays = {
        key: np.round(value * weights[key] / total * 100, 2)
        for key, value in scores.items()
    }
    combined = np.round(
        sum(contribution_arrays.values(), np.zeros(len(d), dtype=float)), 1
    )
    # Stable ordering keeps catalogue order for candidates with equal scores.
    top_positions = np.argsort(-combined, kind="stable")[:10]
    top_rows = d.iloc[top_positions]
    items = []
    for position, row in zip(top_positions, top_rows.itertuples()):
        contributions = {
            key: float(values[position])
            for key, values in contribution_arrays.items()
        }
        items.append(
            dict(
                c.record(row.record_id, False),
                score=float(combined[position]),
                contributions=contributions,
            )
        )
    return {
        "total": len(d),
        "items": items,
        "weights": weights,
        "target_voltage": target,
        "method": "Weighted screening score, not a probability. Voltage match uses distance to target midpoint; capacity saturates at 300 mAh/g, cost uses 1/(1+USD/kg /25), stability declines to zero at 0.2 eV/atom. Missing performance/stability contributes zero. Candidates missing requested cost/sustainability are excluded.",
    }
