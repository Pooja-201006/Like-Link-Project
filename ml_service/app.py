"""FastAPI inference service for experimental crash severity estimation.

Returns HTTP 503 ("AI model not connected") when no trained model artifact
is present — never fabricates severity predictions or confidence scores.
"""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Literal, Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from feature_extraction import build_feature_vector

MODEL_PATH = Path(os.environ.get("SEVERITY_MODEL_PATH", "artifacts/severity_model.joblib"))
API_KEY = os.environ.get("ML_SERVICE_API_KEY", "").strip()

app = FastAPI(
    title="LIFE LINK Crash Severity ML Service",
    version="1.0.0",
    description="Experimental crash severity estimation (not a medical diagnosis).",
)

_model_bundle = None


def load_model_if_present() -> None:
    global _model_bundle
    if not MODEL_PATH.exists():
        _model_bundle = None
        return
    try:
        import joblib  # type: ignore

        bundle = joblib.load(MODEL_PATH)
        if isinstance(bundle, dict) and "pipeline" in bundle:
            _model_bundle = bundle
    except Exception:
        _model_bundle = None


load_model_if_present()


def verify_api_key(x_api_key: Optional[str] = Header(default=None)) -> None:
    if API_KEY and x_api_key != API_KEY:
        raise HTTPException(status_code=401, detail="Invalid ML service API key.")


class AudioFeaturesPayload(BaseModel):
    rms: float = Field(..., ge=0.0, le=2.0)
    peakAmplitude: float = Field(..., ge=0.0, le=2.0)
    zcr: float = Field(..., ge=0.0, le=1.0)
    spectralCentroidHz: float = Field(..., ge=0.0, le=24000.0)
    highFreqRatio: float = Field(..., ge=0.0, le=1.0)
    spectralFlatness: float = Field(..., ge=0.0, le=1.0)
    mfcc: List[float] = Field(default_factory=list, max_length=13)


class SeverityRequest(BaseModel):
    peakAccelMs2: float = Field(..., ge=0.0, le=500.0)
    avgAccelMs2: float = Field(default=0.0, ge=0.0, le=500.0)
    jerkMs3: float = Field(default=0.0, ge=0.0, le=5000.0)
    peakGyroDegPerSec: float = Field(default=0.0, ge=0.0, le=2000.0)
    angularEnergy: float = Field(default=0.0, ge=0.0, le=5000.0)
    durationMs: float = Field(default=1000.0, ge=0.0, le=60000.0)
    signalsTriggered: List[str] = Field(default_factory=list, max_length=16)
    audio: Optional[AudioFeaturesPayload] = None


class SeverityResponse(BaseModel):
    severity: Literal["Minor", "Moderate", "Severe"]
    confidence: float = Field(..., ge=0.0, le=1.0)
    detected_signals: List[str]
    analyzed_at: str
    model_version: str
    experimental_notice: str


@app.get("/health")
def health():
    return {
        "service": "lifelink-crash-severity-ml",
        "model_loaded": _model_bundle is not None,
        "model_version": _model_bundle.get("model_version") if _model_bundle else None,
        "status": "ready" if _model_bundle is not None else "model_not_trained",
    }


@app.post("/predict", response_model=SeverityResponse, dependencies=[Depends(verify_api_key)])
def predict_severity(payload: SeverityRequest):
    if _model_bundle is None:
        raise HTTPException(
            status_code=503,
            detail="AI model not connected",
        )

    audio = payload.audio
    vector, computed_signals = build_feature_vector(
        peak_accel_ms2=payload.peakAccelMs2,
        avg_accel_ms2=payload.avgAccelMs2,
        jerk_ms3=payload.jerkMs3,
        peak_gyro_deg_per_sec=payload.peakGyroDegPerSec,
        angular_energy=payload.angularEnergy,
        duration_ms=payload.durationMs,
        audio_rms=audio.rms if audio else None,
        audio_peak_amplitude=audio.peakAmplitude if audio else None,
        audio_zcr=audio.zcr if audio else None,
        audio_spectral_centroid_hz=audio.spectralCentroidHz if audio else None,
        audio_high_freq_ratio=audio.highFreqRatio if audio else None,
        audio_spectral_flatness=audio.spectralFlatness if audio else None,
        mfcc=audio.mfcc if audio else None,
    )

    pipeline = _model_bundle["pipeline"]
    pred_label = str(pipeline.predict(vector)[0])
    if pred_label not in ("Minor", "Moderate", "Severe"):
        raise HTTPException(status_code=500, detail="Unexpected model class label.")

    probs = pipeline.predict_proba(vector)[0]
    confidence = float(max(probs))
    combined_signals = sorted(set([*payload.signalsTriggered, *computed_signals]))

    return SeverityResponse(
        severity=pred_label,  # type: ignore[arg-type]
        confidence=round(confidence, 4),
        detected_signals=combined_signals,
        analyzed_at=datetime.now(timezone.utc).isoformat(),
        model_version=str(_model_bundle.get("model_version", "unknown")),
        experimental_notice=(
            "Experimental crash severity estimation only — not a medical diagnosis or confirmed injury assessment."
        ),
    )
