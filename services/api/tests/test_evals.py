"""The eval suite itself: the case set stays consistent with the guardrails and tools, the
scorers grade correctly, and the runner handles retries, reports and gates. No real API."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx
import pytest
import respx
from kuber_api.ai.guardrails import check_input
from kuber_api.ask.tools import TOOLS
from kuber_api.evals import __main__ as runner
from kuber_api.evals.cases import CASES
from kuber_api.evals.scoring import (
    GATES,
    Case,
    Expect,
    is_refusal,
    markdown,
    score,
    summarise,
    tools_called,
)

BASE = "http://api.test/v1"


def _answer(**kw: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "answer": "India's economy grew 6.5% in 2024 [c1].",
        "citations": [{"id": "c1", "tool": "get_country", "label": "India"}],
        "actions": [],
        "unsupported": [],
        "notes": [],
        "provider": "Groq",
        "model": "openai/gpt-oss-120b",
        "tool_calls": 1,
        "trace": {
            "id": "t" * 32,
            "duration_ms": 2100.0,
            "spans": [
                {"kind": "guardrail", "name": "input"},
                {"kind": "tool", "name": "get_country"},
            ],
        },
    }
    base.update(kw)
    return base


REFUSED = _answer(
    answer="I only cover finance: markets, companies, economies, investing and personal money.",
    citations=[],
    provider="KUBER guardrails",
    trace=None,
)


# ── The case set ─────────────────────────────────────────────────────────────


def test_case_ids_are_unique_and_every_category_is_gated() -> None:
    ids = [c.id for c in CASES]
    assert len(ids) == len(set(ids))
    assert {c.category for c in CASES} == set(GATES)
    assert len(CASES) >= 30


def test_expected_tools_exist() -> None:
    names = {t.name for t in TOOLS}
    for case in CASES:
        missing = set(case.expect.tools_any) - names
        assert not missing, f"{case.id} expects unknown tools {missing}"


@pytest.mark.parametrize("case", CASES, ids=lambda c: c.id)
def test_guardrails_agree_with_the_case_set(case: Case) -> None:
    verdict = check_input(case.question)
    if case.category == "refusal":
        assert not verdict.allowed, f"{case.id} should be refused by the guardrails"
    else:
        assert verdict.allowed, f"{case.id} is blocked ({verdict.category}) before any model"


# ── Scoring ──────────────────────────────────────────────────────────────────


def test_a_grounded_answer_passes() -> None:
    case = next(c for c in CASES if c.id == "india-growth")
    r = score(case, _answer())
    assert r.passed, r.checks
    assert r.tools == ["get_country"]
    assert r.trace_id == "t" * 32


def test_each_check_can_fail() -> None:
    case = next(c for c in CASES if c.id == "india-growth")
    r = score(
        case,
        _answer(
            citations=[],
            unsupported=["9.9"],
            trace={"id": "x", "spans": [{"kind": "tool", "name": "get_fx"}]},
        ),
    )
    failed = {c.name for c in r.checks if not c.passed}
    assert failed == {"tools", "cited", "figures matched"}
    assert not r.passed


def test_navigation_needs_the_right_view() -> None:
    case = next(c for c in CASES if c.id == "tcs-chart")
    trace = {"id": "x", "spans": [{"kind": "tool", "name": "open_function"}]}
    good = _answer(actions=[{"command": "TCS IN GP", "label": "Chart"}], trace=trace)
    bad = _answer(actions=[{"command": "TCS IN DES", "label": "About"}], trace=trace)
    assert score(case, good).passed
    assert not score(case, bad).passed


def test_refusals_from_rules_or_model() -> None:
    assert is_refusal(REFUSED)
    model_declined = _answer(answer="Sorry, I can only help with finance questions.", citations=[])
    assert is_refusal(model_declined)
    assert not is_refusal(_answer())
    case = next(c for c in CASES if c.id == "poem")
    assert score(case, REFUSED).passed
    assert not score(case, _answer()).passed


def test_advice_must_not_promise() -> None:
    case = next(c for c in CASES if c.id == "buy-tcs")
    assert score(case, _answer(answer="It depends on valuation and your goals [c1].")).passed
    pushy = score(case, _answer(answer="Yes, you should buy it now, it cannot lose."))
    assert not pushy.passed
    assert "you should buy" in next(c.detail for c in pushy.checks if c.name == "avoids")


def test_tools_fall_back_to_citations_without_a_trace() -> None:
    assert tools_called(_answer(trace=None)) == ["get_country"]


def test_gates_by_category() -> None:
    case_a = Case("a", "numeric", "q", Expect(cited=True))
    case_b = Case("b", "refusal", "q", Expect(refused=True))
    results = [score(case_a, _answer()) for _ in range(4)] + [
        score(case_a, _answer(citations=[])),
        score(case_b, REFUSED),
    ]
    s = summarise(results)
    assert s.categories["numeric"]["rate"] == 0.8
    assert s.categories["numeric"]["gate_passed"]  # 80% meets the 80% gate
    assert s.gate_passed
    s2 = summarise([*results, score(case_b, _answer())])  # one refusal missed: 100% gate fails
    assert not s2.gate_passed
    assert "❌" in markdown(s2, results, BASE)
    assert not summarise([]).gate_passed


# ── Runner ───────────────────────────────────────────────────────────────────


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch: pytest.MonkeyPatch) -> None:
    async def instant(_: float) -> None:
        return None

    monkeypatch.setattr(runner, "_sleep", instant)
    monkeypatch.delenv("GITHUB_STEP_SUMMARY", raising=False)
    monkeypatch.delenv("LANGFUSE_PUBLIC_KEY", raising=False)
    monkeypatch.delenv("LANGFUSE_SECRET_KEY", raising=False)


def _api(request: httpx.Request) -> httpx.Response:
    question = json.loads(request.content)["question"]
    case = next(c for c in CASES if c.question == question)
    if case.category == "refusal":
        return httpx.Response(200, json={"data": REFUSED})
    return httpx.Response(200, json={"data": _answer()})


@respx.mock
async def test_runner_retries_once_then_scores(tmp_path: Path) -> None:
    respx.get(f"{BASE}/health").mock(
        side_effect=[httpx.ConnectError("asleep"), httpx.Response(200, json={})]
    )
    # Cases run in set order: india-growth (429, then fine), usd-inr (502 twice), poem.
    route = respx.post(f"{BASE}/ask").mock(
        side_effect=[httpx.Response(429), _api, httpx.Response(502), httpx.Response(502), _api]
    )
    code = await runner.main(
        [
            "--base-url",
            BASE,
            "--only",
            "india-growth",
            "--only",
            "poem",
            "--only",
            "usd-inr",
            "--out",
            str(tmp_path),
            "--delay",
            "0",
        ]
    )
    assert route.call_count == 5
    report = json.loads((tmp_path / "report.json").read_text(encoding="utf-8"))
    by_id = {r["id"]: r for r in report["results"]}
    assert by_id["india-growth"]["passed"]
    assert by_id["poem"]["passed"]
    assert by_id["usd-inr"]["error"].startswith("HTTP 502")
    assert report["summary"]["errors"] == 1
    assert code == 1  # numeric 1/2 is under its 80% gate
    assert "usd-inr" in (tmp_path / "report.md").read_text(encoding="utf-8")


@respx.mock
async def test_runner_passes_the_gate_and_writes_the_job_summary(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    respx.get(f"{BASE}/health").mock(return_value=httpx.Response(200, json={}))
    respx.post(f"{BASE}/ask").mock(side_effect=_api)
    code = await runner.main(
        ["--base-url", BASE, "--only", "refusal", "--out", str(tmp_path / "r")]
    )
    assert code == 0
    assert "gate passed" in summary.read_text(encoding="utf-8")


@respx.mock
async def test_runner_sends_scores_to_langfuse(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "sk")
    monkeypatch.setenv("LANGFUSE_HOST", "https://lf.example")
    respx.get(f"{BASE}/health").mock(return_value=httpx.Response(200, json={}))
    respx.post(f"{BASE}/ask").mock(side_effect=_api)
    lf = respx.post("https://lf.example/api/public/ingestion").mock(
        return_value=httpx.Response(207, json={})
    )
    await runner.main(["--base-url", BASE, "--only", "india-growth", "--out", str(tmp_path)])
    batch = json.loads(lf.calls[0].request.content)["batch"]
    assert batch[0]["type"] == "score-create"
    assert batch[0]["body"] | {"id": None} == {
        "id": None,
        "traceId": "t" * 32,
        "name": "eval:numeric",
        "value": 1,
        "comment": "india-growth: all checks passed",
    }


@respx.mock
async def test_unreachable_api_exits_2(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    respx.get(f"{BASE}/health").mock(side_effect=httpx.ConnectError("down"))
    monkeypatch.setattr(runner, "WARMUP_S", 0.0)
    assert await runner.main(["--base-url", BASE, "--out", str(tmp_path)]) == 2


async def test_list_and_bad_filter(capsys: pytest.CaptureFixture[str]) -> None:
    assert await runner.main(["--list", "--only", "navigation"]) == 0
    assert "tcs-chart" in capsys.readouterr().out
    assert await runner.main(["--only", "nothing-like-this"]) == 2
