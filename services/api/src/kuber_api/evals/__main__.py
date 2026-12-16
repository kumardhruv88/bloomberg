"""Run the Ask KUBER golden set against a running API and grade it.

    python -m kuber_api.evals                                   # local API on :8000
    python -m kuber_api.evals --base-url https://kuber-api-eyk6.onrender.com/v1
    python -m kuber_api.evals --only refusal --only tcs-chart   # categories or case ids

It asks each question over HTTP exactly as the website does, scores the answer with
``kuber_api.evals.scoring`` (using the trace each answer carries), writes ``report.json`` and
``report.md`` to ``--out``, appends the Markdown to the GitHub job summary when there is one, and
exits non-zero when a category misses its gate. With LANGFUSE_* keys set, each case's pass/fail is
attached to its trace in Langfuse as a score.

Requests are spaced out (``--delay``) to stay under the API's per-client limit and the free
model quotas; a 429 waits out the minute and retries once.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

from kuber_api.evals.cases import CASES
from kuber_api.evals.scoring import Case, CaseResult, failed, markdown, score, summarise

USER_AGENT = "KUBER-evals/0.1"
WARMUP_S = 180.0
# Indirection so tests can skip the waits.
_sleep = asyncio.sleep


def select(cases: list[Case], only: list[str]) -> list[Case]:
    if not only:
        return cases
    wanted = set(only)
    return [c for c in cases if c.id in wanted or c.category in wanted]


async def wait_until_up(http: httpx.AsyncClient, base: str, budget: float | None = None) -> bool:
    """Free instances sleep; the first request wakes them. Poll /health until it answers."""
    deadline = time.monotonic() + (WARMUP_S if budget is None else budget)
    while time.monotonic() < deadline:
        try:
            res = await http.get(f"{base}/health", timeout=30.0)
            if res.status_code == 200:
                return True
        except httpx.HTTPError:
            pass
        await _sleep(10)
    return False


async def ask(http: httpx.AsyncClient, base: str, case: Case) -> dict[str, Any]:
    body: dict[str, Any] = {"question": case.question}
    if case.context:
        body["context"] = case.context
    for attempt in (1, 2):
        try:
            res = await http.post(f"{base}/ask", json=body)
        except httpx.HTTPError as exc:
            if attempt == 2:
                raise RuntimeError(f"no response: {type(exc).__name__}") from exc
            await _sleep(10)
            continue
        if res.status_code == 200:
            data: dict[str, Any] = res.json()["data"]
            return data
        if attempt == 2:
            raise RuntimeError(f"HTTP {res.status_code}: {res.text[:200]}")
        await _sleep(65 if res.status_code == 429 else 10)
    raise AssertionError("unreachable")  # pragma: no cover


async def run_cases(
    http: httpx.AsyncClient, base: str, cases: list[Case], delay: float
) -> list[CaseResult]:
    results: list[CaseResult] = []
    for i, case in enumerate(cases):
        if i:
            await _sleep(delay)
        try:
            result = score(case, await ask(http, base, case))
        except RuntimeError as exc:
            result = failed(case, str(exc))
        mark = "pass" if result.passed else "FAIL"
        print(f"[{i + 1}/{len(cases)}] {mark} {case.category}/{case.id}", flush=True)
        results.append(result)
    return results


def langfuse_scores(results: list[CaseResult]) -> list[dict[str, Any]]:
    now = datetime.now(UTC).isoformat()
    events = []
    for r in results:
        if not r.trace_id:
            continue
        misses = [f"{c.name}: {c.detail}" for c in r.checks if not c.passed]
        events.append(
            {
                "id": uuid.uuid4().hex,
                "timestamp": now,
                "type": "score-create",
                "body": {
                    "id": uuid.uuid4().hex,
                    "traceId": r.trace_id,
                    "name": f"eval:{r.category}",
                    "value": 1 if r.passed else 0,
                    "comment": f"{r.id}: " + ("; ".join(misses) or "all checks passed"),
                },
            }
        )
    return events


async def send_scores(http: httpx.AsyncClient, results: list[CaseResult]) -> None:
    public = os.environ.get("LANGFUSE_PUBLIC_KEY", "").strip()
    secret = os.environ.get("LANGFUSE_SECRET_KEY", "").strip()
    if not (public and secret):
        return
    host = os.environ.get("LANGFUSE_HOST", "https://cloud.langfuse.com").rstrip("/")
    events = langfuse_scores(results)
    if not events:
        return
    try:
        res = await http.post(
            f"{host}/api/public/ingestion",
            json={"batch": events},
            auth=httpx.BasicAuth(public, secret),
        )
        print(f"Langfuse: {len(events)} scores, HTTP {res.status_code}")
    except httpx.HTTPError as exc:
        print(f"Langfuse: scores not sent ({type(exc).__name__})")


def write_reports(
    out: Path, target: str, started: datetime, results: list[CaseResult]
) -> tuple[bool, str]:
    summary = summarise(results)
    text = markdown(summary, results, target)
    out.mkdir(parents=True, exist_ok=True)
    report = {
        "target": target,
        "started_at": started.isoformat(),
        "finished_at": datetime.now(UTC).isoformat(),
        "summary": summary.as_dict(),
        "results": [r.as_dict() for r in results],
    }
    (out / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (out / "report.md").write_text(text, encoding="utf-8")
    step_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if step_summary:
        with open(step_summary, "a", encoding="utf-8") as fh:
            fh.write(text)
    return summary.gate_passed, text


async def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="python -m kuber_api.evals", description=(__doc__ or "").split("\n")[0]
    )
    p.add_argument("--base-url", default="http://localhost:8000/v1", help="API root, ending /v1")
    p.add_argument("--only", action="append", default=[], help="category or case id; repeatable")
    p.add_argument("--delay", type=float, default=6.0, help="seconds between questions")
    p.add_argument("--timeout", type=float, default=120.0, help="seconds per question")
    p.add_argument("--out", type=Path, default=Path("var/evals"), help="report folder")
    p.add_argument("--no-gate", action="store_true", help="always exit 0 (report only)")
    p.add_argument("--list", action="store_true", help="list the cases and exit")
    args = p.parse_args(argv)
    # Windows consoles default to a legacy code page that cannot print the report's marks.
    reconfigure = getattr(sys.stdout, "reconfigure", None)
    if reconfigure:
        reconfigure(errors="replace")

    cases = select(CASES, args.only)
    if args.list:
        for c in cases:
            print(f"{c.category:<11} {c.id:<24} {c.question}")
        return 0
    if not cases:
        print("No cases match --only.", file=sys.stderr)
        return 2

    base = args.base_url.rstrip("/")
    started = datetime.now(UTC)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    async with httpx.AsyncClient(timeout=args.timeout, headers=headers) as http:
        if not await wait_until_up(http, base):
            print(f"{base}/health did not answer within {WARMUP_S:.0f}s.", file=sys.stderr)
            return 2
        results = await run_cases(http, base, cases, args.delay)
        await send_scores(http, results)

    ok, text = write_reports(args.out, base, started, results)
    print()
    print(text)
    return 0 if ok or args.no_gate else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
