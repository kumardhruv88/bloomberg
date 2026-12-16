"""KUBER Advisor: planner, parallel specialists, lead report, checks and the SSE stream.

No real model is called: a scripted client answers by role (planner, specialist, lead).
"""

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from kuber_api.advisor.orchestrator import (
    Card,
    Report,
    ReportCache,
    Slice,
    coerce_plan,
    heuristic_plan,
    normalise_allocation,
    parse_json,
    scrub,
)
from kuber_api.advisor.tools import future_value, model_allocation, monthly_needed
from kuber_api.ai.gateway import Gateway
from kuber_api.ask.llm import LlmUnavailable, Reply

LEAD_REPORT = {
    "headline": "A simple check comes to 42",
    "summary": "The calculation gives 42 [c1], which answers the question.",
    "stance": "neutral",
    "cards": [{"label": "Result", "value": "42", "note": "from the calculator", "cite": "c1"}],
    "sections": [{"title": "Why", "body": "Two times twenty-one is 42 [c1]."}],
    "allocation": [],
    "actions": ["Keep an emergency fund before investing"],
    "risks": ["Markets can fall"],
    "follow_ups": ["How much should I save each month?"],
}


class ScriptedModel:
    """Answers like the real team would, keyed on the system prompt."""

    def __init__(self, model: str, plan: Any = None, lead: Any = None) -> None:
        self.name = "Fake"
        self.model = model
        self.plan = plan
        self.lead = lead if lead is not None else LEAD_REPORT
        self.calls: list[str] = []

    async def complete(self, messages: list[dict[str, Any]], tools: Any, **_: Any) -> Reply:
        system = messages[0]["content"]
        if system.startswith("You plan research"):
            self.calls.append("planner")
            content = (
                self.plan
                if isinstance(self.plan, str)
                else json.dumps(
                    self.plan
                    or {
                        "intent": "education",
                        "specialists": [{"role": "market", "brief": "Compute 2*21"}],
                    }
                )
            )
            return Reply({"content": content}, "Fake", self.model)
        if "specialist on KUBER" in system:
            self.calls.append("specialist")
            if not any(m["role"] == "tool" for m in messages):
                call = {
                    "id": "t1",
                    "type": "function",
                    "function": {"name": "calculate", "arguments": '{"expression": "2*21"}'},
                }
                return Reply({"content": None, "tool_calls": [call]}, "Fake", self.model)
            return Reply({"content": "2*21 is 42 [c1]."}, "Fake", self.model)
        self.calls.append("lead")
        return Reply({"content": json.dumps(self.lead)}, "Fake", self.model)


def _events(text: str) -> list[tuple[str, dict[str, Any]]]:
    out = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines() if ": " in line)
        out.append((lines["event"], json.loads(lines["data"])))
    return out


def _use(client: TestClient, *models: ScriptedModel) -> None:
    client.app.state.ai_gateway = Gateway(list(models))  # type: ignore[attr-defined, arg-type]
    client.app.state.advisor_cache = None  # type: ignore[attr-defined]
    client.app.state.advisor_limiter = None  # type: ignore[attr-defined]


def test_full_run_streams_plan_agents_tools_and_a_checked_report(client: TestClient) -> None:
    model = ScriptedModel("m1")
    _use(client, model)
    res = client.post("/v1/advisor", json={"question": "What is two times twenty-one in money?"})
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/event-stream")
    events = _events(res.text)
    names = [e for e, _ in events]
    assert names[0] == "plan" and names[-2:] == ["trace", "done"]
    trace = next(d for e, d in events if e == "trace")
    assert trace["name"] == "advisor" and trace["status"] == "ok"
    steps = [(s["kind"], s["name"]) for s in trace["spans"]]
    assert ("step", "planner") in steps and ("step", "lead report") in steps
    assert ("agent", "market") in steps and ("tool", "calculate") in steps
    assert "input" not in trace
    assert ("agent", {"role": "market", "status": "running", "brief": "Compute 2*21"}) in events
    assert any(e == "tool" and d["tool"] == "calculate" for e, d in events)
    report = next(d for e, d in events if e == "report")
    assert report["report"]["headline"] == "A simple check comes to 42"
    assert [c["id"] for c in report["citations"]] == ["c1"]
    assert report["unsupported"] == []
    assert report["team"] == ["market"]
    assert model.calls == ["planner", "specialist", "specialist", "lead"]


def test_second_identical_question_is_served_from_the_report_cache(client: TestClient) -> None:
    model = ScriptedModel("m1")
    _use(client, model)
    q = {"question": "What is two times twenty-one in money?"}
    client.post("/v1/advisor", json=q)
    calls = len(model.calls)
    events = _events(client.post("/v1/advisor", json=q).text)
    assert events[0] == ("plan", {"intent": "cached", "specialists": [], "cached": True})
    assert len(model.calls) == calls


def test_abuse_is_refused_without_calling_a_model(client: TestClient) -> None:
    model = ScriptedModel("m1")
    _use(client, model)
    events = _events(client.post("/v1/advisor", json={"question": "you fucking idiot"}).text)
    report = next(d for e, d in events if e == "report")
    assert report["refused"] is True
    assert model.calls == []


def test_off_topic_plan_is_refused(client: TestClient) -> None:
    model = ScriptedModel("m1", plan={"intent": "off_topic", "specialists": []})
    _use(client, model)
    events = _events(client.post("/v1/advisor", json={"question": "Tell me about the moon"}).text)
    assert next(d for e, d in events if e == "report")["refused"] is True
    assert next(d for e, d in events if e == "trace")["status"] == "refused"
    assert "specialist" not in model.calls


def test_bad_planner_json_falls_back_to_heuristics(client: TestClient) -> None:
    model = ScriptedModel("m1", plan="not json at all")
    _use(client, model)
    events = _events(
        client.post("/v1/advisor", json={"question": "How much should I save for retirement?"}).text
    )
    plan = next(d for e, d in events if e == "plan")
    assert plan["source"] == "heuristic"
    assert "planner" in [s["role"] for s in plan["specialists"]]


def test_invented_figures_trigger_one_repair(client: TestClient) -> None:
    bad = {**LEAD_REPORT, "summary": "It is 42 [c1] and growth is 9.7%."}
    model = ScriptedModel("m1", lead=bad)
    _use(client, model)
    events = _events(client.post("/v1/advisor", json={"question": "Compute it for my money"}).text)
    report = next(d for e, d in events if e == "report")
    assert model.calls.count("lead") == 2
    assert report["unsupported"] == ["9.7"]


def test_failed_models_give_a_clear_error(client: TestClient) -> None:
    class Down(ScriptedModel):
        async def complete(self, *_: Any, **__: Any) -> Reply:
            raise LlmUnavailable("down", True, status=500)

    _use(client, Down("m1"))
    events = _events(client.post("/v1/advisor", json={"question": "How are markets doing?"}).text)
    assert ("error" in [e for e, _ in events]) and events[-1][0] == "done"
    assert next(d for e, d in events if e == "trace")["status"] == "error"


def test_validation_and_rate_limit(client: TestClient) -> None:
    _use(client, ScriptedModel("m1"))
    assert client.post("/v1/advisor", json={"question": "x"}).status_code == 422
    bad_profile = {"question": "Plan my retirement", "profile": {"risk": "yolo"}}
    assert client.post("/v1/advisor", json=bad_profile).status_code == 422
    codes = [
        client.post("/v1/advisor", json={"question": f"you idiot fuck {i}"}).status_code
        for i in range(5)
    ]
    assert codes[-1] == 429


# ── pure parts ────────────────────────────────────────────────────────────────


def test_parse_json_handles_fences() -> None:
    assert parse_json('```json\n{"a": 1}\n```') == {"a": 1}
    assert parse_json('Here you go: {"a": {"b": 2}} done') == {"a": {"b": 2}}
    with pytest.raises(ValueError):
        parse_json("nothing here")


def test_plan_coercion_drops_unknown_roles_and_portfolio_without_holdings() -> None:
    plan = coerce_plan(
        {
            "intent": "portfolio",
            "specialists": [
                {"role": "portfolio", "brief": "x"},
                {"role": "astrologer", "brief": "y"},
                {"role": "macro", "brief": "z"},
            ],
        },
        "q",
        has_holdings=False,
    )
    assert plan.specialists == [("macro", "z")]


def test_heuristic_plan_reads_the_question() -> None:
    roles = [r for r, _ in heuristic_plan("Is my portfolio too risky?", True).specialists]
    assert roles[0] == "portfolio"
    roles = [r for r, _ in heuristic_plan("How is India's inflation?", False).specialists]
    assert "macro" in roles


def test_scrub_removes_promises_and_caps_lists() -> None:
    report = scrub(
        Report(
            summary="This fund has guaranteed returns.",
            cards=[Card(label=str(i), value="1") for i in range(9)],
            allocation=[Slice(asset="Equity", weight=60), Slice(asset="Bonds", weight=40)],
            stance="bullish",
        )
    )
    assert "guaranteed" not in report.summary
    assert len(report.cards) == 4
    assert report.stance == "not_applicable"
    assert [s.weight for s in report.allocation] == [0.6, 0.4]


def test_allocation_drops_empty_slices() -> None:
    assert normalise_allocation([Slice(asset="", weight=1), Slice(asset="Cash", weight=0)]) == []


def test_report_cache_expires() -> None:
    cache = ReportCache(ttl=0)
    cache.put("k", {"a": 1})
    assert cache.get("k") is None


def test_planning_maths() -> None:
    assert future_value(0, 10, 0.1, initial=100) == pytest.approx(100 * (1 + 0.1 / 12) ** 120)
    need = monthly_needed(1_000_000, 10, 0.12)
    assert future_value(need, 10, 0.12) == pytest.approx(1_000_000, rel=1e-6)
    mix = model_allocation("growth", 20)
    assert sum(mix.values()) == pytest.approx(1.0)
