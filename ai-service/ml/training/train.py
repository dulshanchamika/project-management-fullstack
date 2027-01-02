"""
Train and compare Task Delay Prediction models (Logistic Regression, Random Forest, XGBoost).

Prevents data leakage by fitting all imputers, scalers, and encoders strictly inside
scikit-learn Pipelines evaluated with Stratified K-Fold CV and a held-out test split.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_validate, train_test_split
from sklearn.pipeline import Pipeline

try:
    from xgboost import XGBClassifier

    HAS_XGBOOST = True
except ImportError:
    HAS_XGBOOST = False

AI_SERVICE_ROOT = Path(__file__).resolve().parent.parent.parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from ml.data.generate_synthetic import DATA_DIR, main as generate_synthetic_main
from ml.preprocessing.features import (
    ALL_FEATURES,
    CATEGORICAL_FEATURES,
    NUMERIC_FEATURES,
    TARGET_COLUMN,
    build_preprocessor,
)

ARTIFACTS_DIR = AI_SERVICE_ROOT / "ml" / "artifacts"


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray, y_prob: np.ndarray) -> Dict[str, Any]:
    cm = confusion_matrix(y_true, y_pred)
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, y_prob)), 4),
        "confusion_matrix": {
            "labels": ["On Time (0)", "Delayed (1)"],
            "matrix": cm.tolist(),
        },
    }


def extract_base_feature_importances(pipeline: Pipeline) -> Dict[str, float]:
    """Aggregate transformed feature importances/coefficients back to raw feature names."""
    preprocessor = pipeline.named_steps["preprocessor"]
    estimator = pipeline.named_steps["classifier"]

    raw_importances: np.ndarray
    if hasattr(estimator, "feature_importances_"):
        raw_importances = np.asarray(estimator.feature_importances_, dtype=float)
    elif hasattr(estimator, "coef_"):
        raw_importances = np.abs(np.asarray(estimator.coef_[0], dtype=float))
    else:
        return {f: round(1.0 / len(ALL_FEATURES), 4) for f in ALL_FEATURES}

    transformed_names = list(preprocessor.get_feature_names_out())
    grouped: Dict[str, float] = {f: 0.0 for f in ALL_FEATURES}

    for name, score in zip(transformed_names, raw_importances):
        if name.startswith("num__"):
            base = name.replace("num__", "", 1)
            if base in grouped:
                grouped[base] += float(score)
        elif name.startswith("cat__"):
            rest = name.replace("cat__", "", 1)
            for cat_col in CATEGORICAL_FEATURES:
                if rest.startswith(f"{cat_col}_"):
                    grouped[cat_col] += float(score)
                    break

    total = sum(grouped.values()) or 1.0
    normalized = {k: round(v / total, 4) for k, v in grouped.items()}
    return dict(sorted(normalized.items(), key=lambda item: item[1], reverse=True))


def build_candidates(random_state: int = 42, scale_pos_weight: float = 1.0) -> Dict[str, Any]:
    candidates: Dict[str, Any] = {
        "logistic_regression": LogisticRegression(
            max_iter=1000,
            class_weight="balanced",
            random_state=random_state,
        ),
        "random_forest": RandomForestClassifier(
            n_estimators=220,
            max_depth=8,
            min_samples_leaf=5,
            class_weight="balanced",
            random_state=random_state,
            n_jobs=-1,
        ),
    }

    if HAS_XGBOOST:
        candidates["xgboost"] = XGBClassifier(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.06,
            subsample=0.85,
            colsample_bytree=0.85,
            scale_pos_weight=scale_pos_weight,
            eval_metric="logloss",
            random_state=random_state,
            n_jobs=-1,
        )

    return candidates


def train_and_select(
    data_path: Path,
    version: str,
    is_synthetic: bool = True,
    random_state: int = 42,
) -> Tuple[Pipeline, Dict[str, Any]]:
    df = pd.read_csv(data_path)
    missing = set(ALL_FEATURES + [TARGET_COLUMN]) - set(df.columns)
    if missing:
        raise ValueError(f"Dataset missing required columns: {sorted(missing)}")

    X = df[ALL_FEATURES].copy()
    y = df[TARGET_COLUMN].astype(int).to_numpy()

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, stratify=y, random_state=random_state
    )

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=random_state)
    pos_count = int((y_train == 1).sum())
    neg_count = int((y_train == 0).sum())
    scale_pos_weight = round(neg_count / max(1, pos_count), 3)
    candidates = build_candidates(random_state=random_state, scale_pos_weight=scale_pos_weight)

    comparison: Dict[str, Any] = {}
    fitted_pipelines: Dict[str, Pipeline] = {}

    for model_name, estimator in candidates.items():
        pipe = Pipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                ("classifier", estimator),
            ]
        )

        cv_results = cross_validate(
            pipe,
            X_train,
            y_train,
            cv=cv,
            scoring=["roc_auc", "f1", "accuracy", "precision", "recall"],
            n_jobs=-1,
        )

        pipe.fit(X_train, y_train)
        y_pred = pipe.predict(X_test)
        y_prob = pipe.predict_proba(X_test)[:, 1]
        test_metrics = compute_metrics(y_test, y_pred, y_prob)

        comparison[model_name] = {
            "cv_roc_auc_mean": round(float(cv_results["test_roc_auc"].mean()), 4),
            "cv_roc_auc_std": round(float(cv_results["test_roc_auc"].std()), 4),
            "cv_f1_mean": round(float(cv_results["test_f1"].mean()), 4),
            "test_metrics": test_metrics,
        }
        fitted_pipelines[model_name] = pipe

    # Select model with highest CV ROC-AUC (tie-break by test F1)
    best_model_name = max(
        comparison.keys(),
        key=lambda name: (
            comparison[name]["cv_roc_auc_mean"],
            comparison[name]["test_metrics"]["f1_score"],
        ),
    )
    best_pipeline = fitted_pipelines[best_model_name]
    feature_importances = extract_base_feature_importances(best_pipeline)

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    versioned_path = ARTIFACTS_DIR / f"delay_model_{version}.joblib"
    latest_path = ARTIFACTS_DIR / "latest_model.joblib"
    meta_path = ARTIFACTS_DIR / "model_metadata.json"

    joblib.dump(best_pipeline, versioned_path)
    joblib.dump(best_pipeline, latest_path)

    metadata = {
        "model_name": best_model_name,
        "model_version": version,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "is_synthetic": is_synthetic,
        "dataset_path": str(data_path.name),
        "n_train_samples": int(len(X_train)),
        "n_test_samples": int(len(X_test)),
        "positive_rate": round(float(y.mean()), 4),
        "numeric_features": NUMERIC_FEATURES,
        "categorical_features": CATEGORICAL_FEATURES,
        "selected_metrics": comparison[best_model_name]["test_metrics"],
        "cv_roc_auc_mean": comparison[best_model_name]["cv_roc_auc_mean"],
        "model_comparison": comparison,
        "feature_importances": feature_importances,
        "disclaimer": (
            "Trained on synthetically generated data for initial development. "
            "Predictions indicate relative risk patterns and must not be treated "
            "as validated real-world delay probabilities until retrained on sufficient "
            "historical project data."
            if is_synthetic
            else "Trained on historical workspace task data."
        ),
    }
    meta_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    return best_pipeline, metadata


def main() -> None:
    parser = argparse.ArgumentParser(description="Train task delay prediction models.")
    parser.add_argument(
        "--data",
        type=str,
        default=str(DATA_DIR / "synthetic_tasks_v1.csv"),
        help="Path to training CSV dataset.",
    )
    parser.add_argument(
        "--version",
        type=str,
        default="v1.0.0",
        help="Model version tag saved in artifacts.",
    )
    parser.add_argument(
        "--real-data",
        action="store_true",
        help="Set if training on exported real historical data instead of synthetic data.",
    )
    args = parser.parse_args()

    data_path = Path(args.data)
    if not data_path.exists():
        print(f"Dataset not found at {data_path}; generating synthetic dataset...")
        generate_synthetic_main()
        data_path = DATA_DIR / "synthetic_tasks_v1.csv"

    _, metadata = train_and_select(
        data_path=data_path,
        version=args.version,
        is_synthetic=not args.real_data,
    )

    print(f"\nSelected best model: {metadata['model_name']} ({metadata['model_version']})")
    print(f"Synthetic dataset:   {metadata['is_synthetic']}")
    print(f"CV ROC-AUC (mean):   {metadata['cv_roc_auc_mean']}")
    print(f"Test metrics:        {json.dumps(metadata['selected_metrics'], indent=2)}")
    print(f"Artifacts saved to:  {ARTIFACTS_DIR}")


if __name__ == "__main__":
    main()
