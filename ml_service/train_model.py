"""Training script for the LIFE LINK experimental crash severity classifier.

IMPORTANT:
This script expects a REAL, authorized, labeled CSV dataset containing motion and
optional collision-related audio features. It does NOT invent fake training records
or fabricate model accuracy metrics.

Expected CSV columns:
  All columns listed in feature_extraction.FEATURE_NAMES plus `severity_label`
  where `severity_label` is one of: "Minor", "Moderate", "Severe".

Usage:
  python train_model.py --data data/crash_dataset.csv --out artifacts/severity_model.joblib
"""

from __future__ import annotations

import argparse
import csv
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from feature_extraction import FEATURE_NAMES

ALLOWED_LABELS = {"Minor", "Moderate", "Severe"}


def load_dataset(csv_path: Path):
    if not csv_path.exists():
        raise FileNotFoundError(
            f"Training dataset not found at {csv_path}. Supply a real labeled CSV dataset before training."
        )

    rows = []
    labels = []
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        missing = [col for col in [*FEATURE_NAMES, "severity_label"] if col not in (reader.fieldnames or [])]
        if missing:
            raise ValueError(f"CSV dataset missing required columns: {', '.join(missing)}")

        for row in reader:
            label = (row.get("severity_label") or "").strip()
            if label not in ALLOWED_LABELS:
                raise ValueError(f"Invalid severity_label '{label}'. Must be one of {sorted(ALLOWED_LABELS)}.")
            rows.append([float(row[col]) for col in FEATURE_NAMES])
            labels.append(label)

    if len(rows) < 30:
        raise ValueError(
            f"Dataset contains only {len(rows)} rows. Provide a larger labeled dataset before training."
        )

    return np.asarray(rows, dtype=np.float32), np.asarray(labels)


def main() -> None:
    parser = argparse.ArgumentParser(description="Train LIFE LINK crash severity ML model")
    parser.add_argument("--data", type=Path, required=True, help="Path to labeled CSV dataset")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("artifacts/severity_model.joblib"),
        help="Output path for trained scikit-learn pipeline",
    )
    args = parser.parse_args()

    X, y = load_dataset(args.data)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=200,
                    max_depth=12,
                    class_weight="balanced",
                    random_state=42,
                ),
            ),
        ]
    )
    pipeline.fit(X_train, y_train)
    preds = pipeline.predict(X_test)
    report = classification_report(y_test, preds, output_dict=False)
    print(report)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    bundle = {
        "pipeline": pipeline,
        "feature_names": FEATURE_NAMES,
        "classes": list(pipeline.classes_),
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "model_version": f"rf-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M')}",
    }
    joblib.dump(bundle, args.out)

    meta_path = args.out.with_suffix(".meta.json")
    meta_path.write_text(
        json.dumps(
            {
                "model_version": bundle["model_version"],
                "trained_at": bundle["trained_at"],
                "train_samples": int(len(X_train)),
                "test_samples": int(len(X_test)),
                "classes": bundle["classes"],
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Saved trained model artifact to {args.out}")


if __name__ == "__main__":
    main()
