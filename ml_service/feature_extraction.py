"""Feature extraction utilities for LIFE LINK experimental crash severity estimation.

Combines:
- Motion sensor features (accelerometer magnitude, jerk, gyroscope angular velocity)
- Collision-related audio features (MFCCs, RMS energy, zero-crossing rate,
  spectral centroid, high-frequency ratio, spectral flatness)
"""

from __future__ import annotations

from typing import List, Optional, Tuple
import numpy as np

FEATURE_NAMES: List[str] = [
    "peak_accel_ms2",
    "avg_accel_ms2",
    "jerk_ms3",
    "peak_gyro_deg_per_sec",
    "angular_energy",
    "duration_ms",
    "has_audio",
    "audio_rms",
    "audio_peak_amplitude",
    "audio_zcr",
    "audio_spectral_centroid_hz",
    "audio_high_freq_ratio",
    "audio_spectral_flatness",
    *[f"mfcc_{i}" for i in range(1, 14)],
]


def extract_mfcc_from_waveform(
    samples: np.ndarray,
    sample_rate: int = 16000,
    n_mfcc: int = 13,
) -> List[float]:
    """Extract mean MFCC coefficients from a mono waveform using librosa when available."""
    if samples.size == 0:
        return [0.0] * n_mfcc

    try:
        import librosa  # type: ignore

        mfccs = librosa.feature.mfcc(
            y=samples.astype(np.float32),
            sr=sample_rate,
            n_mfcc=n_mfcc,
        )
        means = np.mean(mfccs, axis=1)
        return [float(round(v, 4)) for v in means]
    except ImportError as exc:
        raise RuntimeError(
            "librosa is required for waveform MFCC extraction. Install dependencies from requirements.txt."
        ) from exc


def build_feature_vector(
    peak_accel_ms2: float,
    avg_accel_ms2: float,
    jerk_ms3: float,
    peak_gyro_deg_per_sec: float,
    angular_energy: float,
    duration_ms: float,
    audio_rms: Optional[float] = None,
    audio_peak_amplitude: Optional[float] = None,
    audio_zcr: Optional[float] = None,
    audio_spectral_centroid_hz: Optional[float] = None,
    audio_high_freq_ratio: Optional[float] = None,
    audio_spectral_flatness: Optional[float] = None,
    mfcc: Optional[List[float]] = None,
) -> Tuple[np.ndarray, List[str]]:
    """Assemble the numeric model vector and conservative human-readable signal cues."""
    has_audio = audio_rms is not None
    padded_mfcc = list(mfcc[:13]) if mfcc else []
    while len(padded_mfcc) < 13:
        padded_mfcc.append(0.0)

    values = [
        float(peak_accel_ms2),
        float(avg_accel_ms2),
        float(jerk_ms3),
        float(peak_gyro_deg_per_sec),
        float(angular_energy),
        float(duration_ms),
        1.0 if has_audio else 0.0,
        float(audio_rms or 0.0),
        float(audio_peak_amplitude or 0.0),
        float(audio_zcr or 0.0),
        float(audio_spectral_centroid_hz or 0.0),
        float(audio_high_freq_ratio or 0.0),
        float(audio_spectral_flatness or 0.0),
        *[float(v) for v in padded_mfcc],
    ]

    detected_signals: List[str] = []
    if peak_accel_ms2 >= 25.0:
        detected_signals.append("high_acceleration_impact")
    if jerk_ms3 >= 60.0:
        detected_signals.append("sudden_acceleration_change")
    if peak_gyro_deg_per_sec >= 160.0:
        detected_signals.append("unusual_rotational_movement")
    if has_audio:
        # Conservative thresholds so ordinary loud sounds (speech, horns, music) are not labeled crashes
        is_broadband_impact = (
            (audio_peak_amplitude or 0.0) >= 0.45
            and (audio_rms or 0.0) >= 0.14
            and (audio_spectral_flatness or 0.0) >= 0.25
        )
        is_possible_glass_break = (
            (audio_high_freq_ratio or 0.0) >= 0.42
            and (audio_zcr or 0.0) >= 0.18
            and (audio_spectral_centroid_hz or 0.0) >= 2400.0
            and (audio_rms or 0.0) >= 0.18
        )
        if is_broadband_impact:
            detected_signals.append("possible_impact_sound")
        if is_possible_glass_break:
            detected_signals.append("possible_glass_break_sound")

    return np.asarray([values], dtype=np.float32), detected_signals
