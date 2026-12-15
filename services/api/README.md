# services/api

FastAPI REST API for KUBER (spec: `docs/10-api-spec.md`).

```bash
cd services/api
python -m venv .venv && source .venv/Scripts/activate   # Windows Git Bash; use .venv/bin/activate on macOS/Linux
pip install -e ../../py/kuber_core -e ".[dev]"
pytest
uvicorn kuber_api.main:app --reload --port 8000        # → http://localhost:8000/docs
```
