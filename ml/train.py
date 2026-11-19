"""Run from project root: python -m ml.train. Test data is never used for selection."""

import argparse
import hashlib, json, platform
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor, HistGradientBoostingRegressor
from sklearn.svm import SVR
from sklearn.kernel_ridge import KernelRidge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from ml.feature_builder import build_frame

ROOT = Path(__file__).resolve().parents[1]


def metrics(y, p):
    return {
        "mae": float(mean_absolute_error(y, p)),
        "rmse": float(np.sqrt(mean_squared_error(y, p))),
        "r2": float(r2_score(y, p)),
    }


def _battery_id_split(df):
    """Create a deterministic record-level split with no battery IDs shared."""
    fallback_ids = pd.Series(df.index.astype(str), index=df.index)
    groups = df.battery_id.fillna(fallback_ids).astype(str).to_numpy()
    split = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
    train_idx, test_idx = next(split.split(df, groups=groups))
    is_train = np.zeros(len(df), dtype=bool)
    is_test = np.zeros(len(df), dtype=bool)
    is_train[train_idx] = True
    is_test[test_idx] = True
    folds = np.full(len(df), -1, dtype=int)
    train_groups = groups[train_idx]
    # Assign whole battery groups to folds; folds 0 and 4 remain validation/calibration.
    for fold, (_, held_idx) in enumerate(
        GroupKFold(n_splits=5).split(train_idx, groups=train_groups)
    ):
        folds[train_idx[held_idx]] = fold
    return is_train, is_test, folds


def main():
    parser = argparse.ArgumentParser(description="Train and evaluate CrystalForge voltage models.")
    parser.add_argument(
        "--split-strategy",
        choices=["framework", "battery_id"],
        default="battery_id",
        help="battery_id is the record-level training default; framework runs the stricter unseen-framework benchmark.",
    )
    parser.add_argument(
        "--artifact-suffix",
        default="",
        help="Optional suffix for model and report files, e.g. _battery_id, to avoid replacing production artifacts.",
    )
    args = parser.parse_args()
    path = ROOT / "data/crystalforge_dataset_enriched.csv"
    df = pd.read_csv(path)
    X = build_frame(df)
    y = df.target_voltage.to_numpy()
    assert np.isfinite(y).all()
    if args.split_strategy == "framework":
        assert df.groupby("split_group_id").data_split.nunique().max() == 1, (
            "Groups cross train/test boundary"
        )
        assert (
            df[df.data_split == "train"].groupby("split_group_id").cv_fold_5.nunique().max()
            == 1
        )
        train = (df.data_split == "train").to_numpy()
        test = (df.data_split == "test").to_numpy()
        folds = df.cv_fold_5.to_numpy()
        split_method = str(df.split_method.iloc[0])
        split_group = df.split_group_id.astype(str)
    else:
        train, test, folds = _battery_id_split(df)
        split_method = "deterministic_group_shuffle_battery_id_80_20_v1"
        split_group = df.battery_id.fillna(pd.Series(df.index.astype(str), index=df.index)).astype(str)
    fit = train & ~np.isin(folds, [0, 4])
    val = train & (folds == 0)
    cal = train & (folds == 4)
    cats = ["working_ion", "crystal_system"]
    nums = [c for c in X if c not in cats]
    pre = ColumnTransformer(
        [
            (
                "numeric",
                Pipeline(
                    [
                        (
                            "impute",
                            SimpleImputer(strategy="median", keep_empty_features=True),
                        ),
                        ("scale", StandardScaler()),
                    ]
                ),
                nums,
            ),
            (
                "category",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                cats,
            ),
        ]
    )
    candidates = {
        "Baseline": DummyRegressor(),
        "Random Forest": RandomForestRegressor(
            n_estimators=160,
            min_samples_leaf=2,
            max_features=0.8,
            n_jobs=-1,
            random_state=42,
        ),
        "SVR": SVR(C=10, epsilon=0.1),
        "Kernel Ridge": KernelRidge(alpha=1, kernel="rbf", gamma=0.01),
        "Gradient Boosting": HistGradientBoostingRegressor(
            max_iter=180, l2_regularization=1, random_state=42
        ),
    }
    runs = []
    fitted = {}
    for name, model in candidates.items():
        pipe = Pipeline([("preprocessor", pre), ("model", model)])
        pipe.fit(X[fit], y[fit])
        runs.append({"name": name, "validation": metrics(y[val], pipe.predict(X[val]))})
        fitted[name] = pipe
        print(name, runs[-1]["validation"], flush=True)
    winner = min(runs, key=lambda r: r["validation"]["mae"])["name"]
    # Refit each candidate on fit + validation only. Calibration and test remain held out.
    for run in runs:
        pipe = fitted[run["name"]]
        pipe.fit(X[fit | val], y[fit | val])
        run["test"] = metrics(y[test], pipe.predict(X[test]))
    pipe = fitted[winner]
    residual = np.abs(y[cal] - pipe.predict(X[cal]))
    q = float(
        np.quantile(
            residual,
            min(1, np.ceil((len(residual) + 1) * 0.9) / len(residual)),
            method="higher",
        )
    )
    pred = pipe.predict(X[test])
    framework_overlap = int(
        df.assign(_split=np.where(test, "test", np.where(train, "train", "unused")))
        .groupby("framework_formula")._split.nunique().gt(1).sum()
    )
    group_overlap = int(
        pd.DataFrame({"group": split_group, "split": np.where(test, "test", np.where(train, "train", "unused"))})
        .groupby("group").split.nunique().gt(1).sum()
    )
    version = "cf-" + hashlib.sha256(path.read_bytes()).hexdigest()[:10]
    meta = {
        "version": version,
        "selected_model": winner,
        "selection": "Lowest validation MAE on supplied training fold 0; fold 4 reserved for calibration. No test-driven selection.",
        "models": runs,
        "counts": {
            "fit": int(fit.sum()),
            "validation": int(val.sum()),
            "calibration": int(cal.sum()),
            "test": int(test.sum()),
        },
        "interval": {
            "method": "Split conformal absolute residuals",
            "nominal_coverage": 0.9,
            "radius_volts": q,
            "test_coverage": float(np.mean(np.abs(y[test] - pred) <= q)),
        },
        "split_method": split_method,
        "split_strategy": args.split_strategy,
        "split_group_overlap_count": group_overlap,
        "framework_overlap_count": framework_overlap,
        "limitations": [
            "Battery-ID holdout can place related framework compositions in train and test; it measures new records, not unseen chemistry families.",
            "Framework holdout keeps matching framework compositions out of both sets, but is not external experimental validation and does not establish performance on synthesized or out-of-domain chemistry.",
            "Formula-based descriptors are recomputed consistently; supplied Magpie and historical prediction columns are not used.",
            "Prediction intervals are marginal, not guarantees for each ion or out-of-domain compound.",
            "Dataset provenance is user-supplied and has not been independently verified.",
        ],
        "features": list(X.columns),
        "python": platform.python_version(),
        "sklearn": sklearn.__version__,
        "test_points": [
            {"actual": float(a), "predicted": float(p), "residual": float(a - p)}
            for a, p in zip(y[test], pred)
        ],
    }
    (ROOT / "models").mkdir(exist_ok=True)
    (ROOT / "reports").mkdir(exist_ok=True)
    suffix = args.artifact_suffix
    joblib.dump(
        {"pipeline": pipe, "metadata": meta}, ROOT / f"models/model{suffix}.joblib", compress=3
    )
    (ROOT / f"models/model_metadata{suffix}.json").write_text(json.dumps(meta, indent=2))
    (ROOT / f"reports/evaluation{suffix}.json").write_text(json.dumps(meta, indent=2))
    if not suffix:
        np.save(ROOT / "models/catalog_predictions.npy", pipe.predict(X))
        joblib.dump(
            pipe.named_steps["preprocessor"].transform(X),
            ROOT / "models/catalog_features.joblib",
            compress=3,
        )
    print("Selected", winner, "interval radius", q, flush=True)


if __name__ == "__main__":
    main()
