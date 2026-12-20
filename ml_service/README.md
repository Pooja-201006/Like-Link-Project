# LIFE LINK — Python ML Crash Severity Service

Experimental machine learning microservice for classifying possible crash severity into **Minor**, **Moderate**, or **Severe** using combined motion sensor features (accelerometer + gyroscope) and optional collision-related audio features (MFCCs, RMS energy, zero-crossing rate, spectral centroid, high-frequency ratio, spectral flatness).

> **Important:** This is an experimental crash severity estimation system, not a medical diagnosis or confirmed injury assessment. The service returns **HTTP 503 ("AI model not connected")** whenever no trained model artifact exists — it never fabricates predictions or confidence scores.

## 1. Install Dependencies

```bash
cd ml_service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## 2. Train With a Real Labeled Dataset

Supply a real, authorized CSV dataset with all columns from `FEATURE_NAMES` in `feature_extraction.py` plus `severity_label` (`Minor`, `Moderate`, or `Severe`):

```bash
python train_model.py --data data/crash_dataset.csv --out artifacts/severity_model.joblib
```

## 3. Run the FastAPI Service

```bash
export SEVERITY_MODEL_PATH=artifacts/severity_model.joblib
export ML_SERVICE_API_KEY="optional-shared-secret"
uvicorn app:app --host 127.0.0.1 --port 8000
```

## 4. Connect the LIFE LINK Backend

Set these server-side environment variables for the Node/Express app (`server.ts`):

```env
ML_SERVICE_URL=http://127.0.0.1:8000
ML_SERVICE_API_KEY=optional-shared-secret
```
