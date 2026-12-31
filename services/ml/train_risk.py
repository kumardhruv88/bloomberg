"""Train and test the two models the trading desk may use. Offline only; the API never imports this.

  python -m venv .mlenv && .mlenv/Scripts/python -m pip install -r services/ml/requirements.txt
  .mlenv/Scripts/python services/ml/train_risk.py

Model 1, volatility: a HAR regression (Corsi 2009) of the next 21 sessions' log volatility on
past volatility over a day, week, month and quarter.
Model 2, ranking: ridge regression and a shallow LightGBM on the same factors the fixed rules use,
predicting each fund's 21-session return rank.

The design was fixed before any result was seen:
  - Trained on 46 US-listed funds. The 26 US stocks are today's giants, so they only cross-check.
  - Expanding window, refitted yearly (volatility) or every 21 sessions (ranking), with a 22-session
    gap so no training label overlaps the test period.
  - A model ships only if it beats the rule it would replace on data it never saw. Both results
    are written to report.json either way.
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import lightgbm as lgb
import numpy as np
from sklearn.linear_model import Ridge

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).parent / "report.json"
MODEL = ROOT / "services/api/src/kuber_api/trading/volatility_model.json"
H, GAP = 21, 22
WINDOWS = (1, 5, 22, 63)
FLOOR = 1e-7  # daily variance floor: a 0.5% annual volatility


def load(where: str) -> dict[str, np.ndarray]:
    db = sqlite3.connect(ROOT / "var/kuber.db")
    rows = db.execute(
        "select s.ticker, b.date, b.open, b.high, b.low, b.close from bars_1d b "
        f"join securities s using(security_id) where {where} order by 1, 2"
    ).fetchall()
    out: dict[str, list] = {}
    for t, d, o, h, low, c in rows:
        if min(o or 0, h or 0, low or 0, c or 0) > 0:
            out.setdefault(t, []).append((d, o, max(h, o, c), min(low, o, c), c))
    return {
        t: np.array(v, dtype=[("d", "U10"), ("o", float), ("h", float), ("l", float), ("c", float)])
        for t, v in out.items()
        if len(v) > 600
    }


def daily_variance(b: np.ndarray) -> np.ndarray:
    """Overnight gap squared plus the Garman-Klass range estimate, one value per session."""
    gap = np.log(b["o"][1:] / b["c"][:-1]) ** 2
    hl, co = np.log(b["h"] / b["l"])[1:], np.log(b["c"] / b["o"])[1:]
    return np.maximum(gap + 0.5 * hl**2 - (2 * np.log(2) - 1) * co**2, FLOOR)


def rolling(x: np.ndarray, n: int) -> np.ndarray:
    c = np.cumsum(np.insert(x, 0, 0.0))
    out = np.full(len(x), np.nan)
    out[n - 1 :] = (c[n:] - c[:-n]) / n
    return out


# ── 1. Volatility ────────────────────────────────────────────────────────────


def vol_rows(data: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    X, y, d, ewma, flat = [], [], [], [], []
    for b in data.values():
        v = daily_variance(b)
        r2 = np.log(b["c"][1:] / b["c"][:-1]) ** 2
        feats = np.column_stack([np.log(rolling(v, n)) for n in WINDOWS])
        # The target is close-to-close variance: what a holder actually lives through.
        ahead = np.full(len(v), np.nan)
        ahead[:-H] = rolling(r2, H)[H:]
        e = np.empty(len(r2))
        e[:20] = r2[:20].mean()
        for i in range(20, len(r2)):
            e[i] = 0.94 * e[i - 1] + 0.06 * r2[i]
        ok = ~np.isnan(feats).any(1) & ~np.isnan(ahead)
        X.append(feats[ok])
        y.append(np.maximum(ahead[ok], FLOOR))
        d.append(b["d"][1:][ok])
        ewma.append(np.maximum(e[ok], FLOOR))
        flat.append(np.exp(feats[ok][:, 3]))
    return {
        k: np.concatenate(v)
        for k, v in {"X": X, "y": y, "d": d, "ewma": ewma, "flat": flat}.items()
    }


def fit_har(X: np.ndarray, y: np.ndarray) -> np.ndarray:
    A = np.column_stack([np.ones(len(X)), X])
    beta, *_ = np.linalg.lstsq(A, np.log(y), rcond=None)
    # exp(mean of logs) underestimates a mean, so scale to match variance in the training data.
    beta[0] += np.log(np.mean(y / np.exp(A @ beta)))
    return beta


def har(beta: np.ndarray, X: np.ndarray) -> np.ndarray:
    return np.exp(beta[0] + X @ beta[1:])


def qlike(y: np.ndarray, f: np.ndarray) -> float:
    """Patton (2011): the loss that ranks forecasts correctly even when the target is noisy."""
    r = y / f
    return float(np.mean(r - np.log(r) - 1))


def score(s: dict[str, np.ndarray], pred: np.ndarray, m: np.ndarray) -> dict:
    out = {}
    for name, f in (("har", pred), ("ewma", s["ewma"]), ("last_quarter", s["flat"])):
        miss = np.abs(np.sqrt(s["y"][m]) - np.sqrt(f[m]))
        out[name] = {
            "qlike": round(qlike(s["y"][m], f[m]), 4),
            "vol_error": round(float(np.mean(miss) * 252**0.5), 4),
            "bias": round(float(np.mean(np.sqrt(f[m])) / np.mean(np.sqrt(s["y"][m])) - 1), 4),
        }
    return out


def volatility() -> dict:
    etf, us = (
        vol_rows(load("s.market='US' and s.asset_class='etf'")),
        vol_rows(load("s.market='US' and s.asset_class='equity'")),
    )
    days = np.unique(etf["d"])
    pred, pred_us = np.full(len(etf["y"]), np.nan), np.full(len(us["y"]), np.nan)
    by_year = {}
    for year in range(2011, 2027):
        first = days[days >= f"{year}-01-01"]
        if not len(first):
            continue
        last_train = days[max(0, np.searchsorted(days, first[0]) - GAP)]
        tr = etf["d"] < last_train
        beta = fit_har(etf["X"][tr], etf["y"][tr])
        for s, p in ((etf, pred), (us, pred_us)):
            te = np.char.startswith(s["d"], str(year))
            p[te] = har(beta, s["X"][te])
        te = np.char.startswith(etf["d"], str(year))
        q = score(etf, pred, te)
        by_year[year] = {k: v["qlike"] for k, v in q.items()}
    funds = score(etf, pred, ~np.isnan(pred))
    stocks = score(us, pred_us, ~np.isnan(pred_us))
    ships = all(
        r["har"]["qlike"] < min(r["ewma"]["qlike"], r["last_quarter"]["qlike"])
        for r in (funds, stocks)
    )
    final = fit_har(etf["X"], etf["y"])
    if ships:
        MODEL.write_text(
            json.dumps(
                {
                    "model": "HAR log-variance, pooled over US-listed funds",
                    "windows": WINDOWS,
                    "horizon": H,
                    "floor": FLOOR,
                    "intercept": round(float(final[0]), 6),
                    "coefficients": [round(float(b), 6) for b in final[1:]],
                    "trained_through": str(days[-1]),
                    "rows": len(etf["y"]),
                    "tested": {"from": 2011, "funds": funds, "stocks": stocks},
                },
                indent=1,
            )
            + "\n",
            encoding="utf-8",
        )
    return {"funds": funds, "stocks": stocks, "by_year": by_year, "ships": ships}


# ── 2. Ranking ───────────────────────────────────────────────────────────────


def ranks(x: np.ndarray) -> np.ndarray:
    """Cross-sectional ranks scaled to -0.5..0.5, one row per day."""
    return x.argsort(1).argsort(1) / (x.shape[1] - 1) - 0.5


def ranking() -> dict:
    data = load("s.market='US' and s.asset_class='etf'")
    begin = "2009-01-01"
    data = {t: b for t, b in data.items() if b["d"][0] <= "2012-06-30"}
    days = sorted(set.intersection(*({*b["d"][b["d"] >= begin]} for b in data.values())))
    where = np.array(days)
    C = np.column_stack([b["c"][np.isin(b["d"], where)] for b in data.values()])
    R = np.vstack([np.zeros(C.shape[1]), np.diff(np.log(C), axis=0)])
    n = len(C)

    def back(a: int, b: int) -> np.ndarray:
        out = np.full_like(C, np.nan)
        out[a:] = C[a - b : n - b] / C[: n - a] - 1
        return out

    vol = np.full_like(C, np.nan)
    high = np.full_like(C, np.nan)
    v63 = np.full_like(C, np.nan)
    for i in range(252, n):
        vol[i], v63[i] = R[i - 251 : i + 1].std(0), R[i - 62 : i + 1].std(0)
        high[i] = C[i] / C[i - 252 : i + 1].max(0)
    F = [
        back(252, 21) / vol,
        back(147, 21) / vol,
        -vol,
        high,
        -back(21, 0),
        back(63, 0),
        -v63 / vol,
        back(252, 0),
    ]
    X = np.stack([ranks(f) for f in F], axis=2)
    X[:252] = np.nan
    # Decide at close i, trade at close i+1, hold 21 sessions.
    y = np.full_like(C, np.nan)
    y[: n - H - 1] = C[H + 1 :] / C[1 : n - H] - 1
    fixed = 0.5 * (X[:, :, 0] + X[:, :, 1]) * 0.5 + 0.25 * X[:, :, 2] + 0.25 * X[:, :, 3]

    picks: dict[str, list[float]] = {k: [] for k in ("fixed", "ridge", "lightgbm")}
    ics: dict[str, list[float]] = {k: [] for k in picks}
    held: dict[str, set] = {k: set() for k in picks}
    turn = {k: 0.0 for k in picks}
    top = max(1, C.shape[1] // 5)
    start = 252 + 5 * 252
    for i in range(start, n - H - 1, H):
        tr = slice(252, i - GAP)
        Xt = X[tr].reshape(-1, X.shape[2])
        yt = ranks(y[tr]).reshape(-1)
        ridge = Ridge(alpha=1000.0).fit(Xt, yt)
        tree = lgb.LGBMRegressor(
            n_estimators=120,
            max_depth=3,
            num_leaves=7,
            learning_rate=0.03,
            subsample=0.7,
            subsample_freq=1,
            colsample_bytree=0.7,
            min_child_samples=500,
            reg_lambda=10,
            random_state=0,
            verbose=-1,
        ).fit(Xt, yt)
        for name, p in (
            ("fixed", fixed[i]),
            ("ridge", ridge.predict(X[i])),
            ("lightgbm", tree.predict(X[i])),
        ):
            order, result = p.argsort().argsort(), y[i].argsort().argsort()
            ics[name].append(float(np.corrcoef(order, result)[0, 1]))
            chosen = set(np.argsort(-p)[:top].tolist())
            changed = len(chosen - held[name]) / top
            held[name], turn[name] = chosen, turn[name] + changed
            # 0.10% for a round trip on each replaced holding.
            picks[name].append(float(y[i][list(chosen)].mean() - y[i].mean() - 0.001 * changed))
    k = len(ics["fixed"])
    out: dict = {"funds": C.shape[1], "first_test": days[start], "months": k, "features": len(F)}
    for name in picks:
        p, ic = np.array(picks[name]), np.array(ics[name])
        out[name] = {
            "rank_correlation": round(float(ic.mean()), 4),
            "rank_t": round(float(ic.mean() / ic.std(ddof=1) * k**0.5), 2),
            "excess_per_year": round(float(p.mean() * 12), 4),
            "excess_t": round(float(p.mean() / p.std(ddof=1) * k**0.5), 2),
            "turnover_per_month": round(turn[name] / k, 2),
        }
    for name in ("ridge", "lightgbm"):
        diff = np.array(picks[name]) - np.array(picks["fixed"])
        out[name]["t_against_fixed"] = round(float(diff.mean() / diff.std(ddof=1) * k**0.5), 2)
    # Two models were tried, so the bar is above the usual 2 (Harvey, Liu & Zhu suggest 3).
    out["ships"] = any(
        out[m]["t_against_fixed"] > 2.24 and out[m]["excess_t"] > 2.24
        for m in ("ridge", "lightgbm")
    )
    return out


if __name__ == "__main__":
    report = {"volatility": volatility(), "ranking": ranking()}
    OUT.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=1))
