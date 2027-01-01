"""Singleton loader for the trained Task Delay Prediction model artifact."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

import joblib

from app.utils.config import get_settings

logger = logging.getLogger(__name__)


class DelayModelRegistry:
    def __init__(self, artifacts_dir: Optional[Path] = None) -> None:
        self.artifacts_dir = artifacts_dir or get_settings().artifacts_path
        self._pipeline = None
        self._metadata: Dict[str, Any] = {}

    @property
    def model_path(self) -> Path:
        return self.artifacts_dir / "latest_model.joblib"

    @property
    def metadata_path(self) -> Path:
        return self.artifacts_dir / "model_metadata.json"

    def ensure_loaded(self) -> Tuple[Any, Dict[str, Any]]:
        if self._pipeline is not None and self._metadata:
            return self._pipeline, self._metadata

        if not self.model_path.exists() or not self.metadata_path.exists():
            logger.warning(
                "Model artifact not found at %s. Running initial synthetic training...",
                self.artifacts_dir,
            )
            self._train_initial_synthetic()

        self._pipeline = joblib.load(self.model_path)
        self._metadata = json.loads(self.metadata_path.read_text(encoding="utf-8"))
        return self._pipeline, self._metadata

    def reload(self) -> Tuple[Any, Dict[str, Any]]:
        self._pipeline = None
        self._metadata = {}
        return self.ensure_loaded()

    def get_metadata(self) -> Dict[str, Any]:
        _, meta = self.ensure_loaded()
        return meta

    def _train_initial_synthetic(self) -> None:
        from ml.data.generate_synthetic import DATA_DIR, main as generate_synthetic_main
        from ml.training.train import train_and_select

        data_path = DATA_DIR / "synthetic_tasks_v1.csv"
        if not data_path.exists():
            generate_synthetic_main()
        train_and_select(data_path=data_path, version="v1.0.0", is_synthetic=True)


delay_model_registry = DelayModelRegistry()
