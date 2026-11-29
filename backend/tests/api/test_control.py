import json
from typing import Any

from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncEngine

from firmloop.db import repo
from firmloop.events.models import DeviceTelemetryEvent
from firmloop.hardware.registry import Registry
from support.orchestration import Harness

from .conftest import build_app, client_for


def intent(kind: str, **fields: Any) -> str:
    base: dict[str, Any] = {"channel": None, "value": None, "duration_ms": None}
    return json.dumps({"kind": kind, **base, **fields})


def answer(h: Harness, *replies: str) -> None:
    h.provider._responses.extend(replies)  # pyright: ignore[reportPrivateUsage]


async def control(app: FastAPI, text: str) -> tuple[int, dict[str, Any]]:
    async with client_for(app) as client:
        response = await client.post("/api/control", json={"text": text})
    return response.status_code, response.json()


async def test_a_query_is_answered_from_the_latest_telemetry(
    engine: AsyncEngine, registry: Registry
) -> None:
    app, h, target = await build_app(engine, registry)
    answer(h, intent("query", channel="temp"))
    app.state.telemetry.apply(
        DeviceTelemetryEvent(mode="run", t=1000, s={"temp": 31.46}, a={"fan": 1}, d=[])
    )
    status, body = await control(app, "what's the temperature?")
    assert status == 200
    assert body == {
        "intent": {"kind": "query", "channel": "temp"},
        "reply": "temp is 31.5 °C.",
        "executed": False,
    }
    assert target.commands == []


async def test_a_query_without_telemetry_says_so(engine: AsyncEngine, registry: Registry) -> None:
    app, h, _t = await build_app(engine, registry)
    answer(h, intent("query", channel="fan"))
    status, body = await control(app, "is the fan on?")
    assert status == 200
    assert body["reply"] == "There is no reading from the board yet."


async def test_an_override_is_sent_to_the_board(engine: AsyncEngine, registry: Registry) -> None:
    app, h, target = await build_app(engine, registry)
    answer(
        h,
        intent("override", channel="fan", value=False, duration_ms=60000),
        intent("override_clear", channel="fan"),
    )
    status, body = await control(app, "turn the fan off for one minute")
    assert status == 200
    assert body == {
        "intent": {"kind": "override", "channel": "fan", "value": False, "duration_ms": 60000},
        "reply": "fan is off for 1 minute.",
        "executed": True,
    }
    status, body = await control(app, "let the program run the fan again")
    assert (status, body["executed"]) == (200, True)
    assert body["reply"] == "fan is back under the program's control."
    assert target.commands == [("override", "fan", False, 60000), ("override_clear", "fan")]


async def test_build_requests_and_unknown_text_only_reply(
    engine: AsyncEngine, registry: Registry
) -> None:
    app, h, target = await build_app(engine, registry)
    answer(h, intent("build_request"), intent("unknown"))
    _s, build = await control(app, "turn the fan on above 28")
    _s, unknown = await control(app, "sing a song")
    assert build["intent"] == {"kind": "build_request"}
    assert "Build mode" in build["reply"]
    assert unknown["intent"] == {"kind": "unknown"}
    assert build["executed"] is unknown["executed"] is False
    assert target.commands == []


async def test_an_override_waits_for_a_working_run_but_a_query_does_not(
    engine: AsyncEngine, registry: Registry
) -> None:
    app, h, target = await build_app(engine, registry)
    await repo.start_work(engine, repo.NewRun(session_id=h.session_id))
    answer(
        h,
        intent("override", channel="fan", value=True, duration_ms=1000),
        intent("query", channel="temp"),
    )
    busy_status, busy = await control(app, "fan on for a second")
    query_status, _q = await control(app, "what's the temperature?")
    assert (busy_status, busy["error"]["code"]) == (409, "RUN_ACTIVE")
    assert query_status == 200
    assert target.commands == []


async def test_real_mode_without_a_board(engine: AsyncEngine, registry: Registry) -> None:
    app, h, target = await build_app(engine, registry, device_mode="real")
    answer(h, intent("query", channel="temp"), intent("override", channel="fan", value=False))
    q_status, query = await control(app, "what's the temperature?")
    o_status, override = await control(app, "fan off")
    assert (q_status, query["error"]["code"]) == (503, "DEVICE_UNAVAILABLE")
    assert (o_status, override["error"]["code"]) == (503, "DEVICE_UNAVAILABLE")
    assert target.commands == []


async def test_text_must_not_be_blank(engine: AsyncEngine, registry: Registry) -> None:
    app, h, _t = await build_app(engine, registry)
    status, body = await control(app, "  ")
    assert body["error"]["code"] == "VALIDATION"
    assert status == 422
    assert h.provider.calls == []


async def test_a_model_without_answers_is_unavailable(
    engine: AsyncEngine, registry: Registry
) -> None:
    app, _h, _t = await build_app(engine, registry)
    status, body = await control(app, "what's the temperature?")
    assert (status, body["error"]["code"]) == (503, "LLM_UNAVAILABLE")
