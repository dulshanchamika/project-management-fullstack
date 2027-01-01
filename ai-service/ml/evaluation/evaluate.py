"""Standalone evaluation script for saved task delay prediction artifacts."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import joblib
import pandas as pd

AI_SERVICE_ROOT = Path(__file__).resolve().parent.parent.parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from ml.preprocessing.features import ALL_FEATURES, TARGET_COLUMN
from ml.training.train import ARTIFACTS_DIR, compute_metrics


def evaluate_artifact(model_path: Path, data_path: Path, output_path: Path | None = None) -> dict:
    if not model_path.exists():
        raise FileNotFoundError(f"Model artifact not found: {model_path}")
    if not data_path.exists():
        raise FileNotFoundError(f"Evaluation dataset not found: {data_path}")

    pipeline = joblib.load(model_path)
    df = pd.read_csv(data_path)

    X = df[ALL_FEATURES].copy()
    y_true = df[TARGET_COLUMN].astype(int).to_numpy()
    y_pred = pipeline.predict(X)
    y_prob = pipeline.predict_proba(X)[:, 1]

    metrics = compute_metrics(y_true, y_pred, y_prob)
    report = {
        "model_path": str(model_path),
        "dataset_path": str(data_path),
        "n_samples": int(len(df)),
        "metrics": metrics,
    }

    if output_path:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate a saved task delay model.")
    parser.add_argument(
        "--model",
        type=str,
        default=str(ARTIFACTS_DIR / "latest_model.joblib"),
    )
    parser.add_argument(
        "--data",
        type=str,
        default=str(AI_SERVICE_ROOT / "ml" / "data" / "synthetic_tasks_v1.csv"),
    )
    parser.add_argument("--output", type=str, default=None)
    args = parser.parse_args()

    report = evaluate_artifact(
        model_path=Path(args.model),
        data_path=Path(args.data),
        output_path=Path(args.output) if args.output else None,
    )
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
