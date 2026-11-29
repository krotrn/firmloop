"""Control mode: read a value or switch an output for a while, from one short command."""

from typing import Annotated, cast

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, StringConstraints

from firmloop.agent import control as c
from firmloop.api.deps import EngineDep, EnvDep, OrchestratorDep, RegistryDep, VirtualTargetDep
from firmloop.api.device import OverrideClearCommand, OverrideCommand, run_device_command
from firmloop.api.errors import ERROR_RESPONSES
from firmloop.errors import AppError, ErrorCode
from firmloop.mcp.server import LatestTelemetry

router = APIRouter(prefix="/api", tags=["control"], responses=ERROR_RESPONSES)

TEXT_MAX = 500


class ControlBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TEXT_MAX)
    ]


class ControlOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    intent: c.ControlIntent
    reply: str
    executed: bool


def _reading(telemetry: LatestTelemetry) -> c.Reading | None:
    latest = telemetry.latest
    if latest is None:
        return None
    return c.Reading(
        values={**latest.s, **latest.a}, display=latest.d, overridden=latest.mode == "override"
    )


@router.post("/control", response_model=ControlOut)
async def control(
    body: ControlBody,
    request: Request,
    engine: EngineDep,
    env: EnvDep,
    registry: RegistryDep,
    orchestrator: OrchestratorDep,
    target: VirtualTargetDep,
) -> ControlOut:
    caller = await orchestrator.control_caller()
    intent = await c.interpret(caller, registry, body.text)
    match intent:
        case c.QueryIntent():
            if not (await orchestrator.device_status()).connected:
                raise AppError(ErrorCode.DEVICE_UNAVAILABLE, "No board is connected.")
            telemetry = cast(LatestTelemetry, request.app.state.telemetry)
            reply = c.query_reply(registry.channels[intent.channel], _reading(telemetry))
            return ControlOut(intent=intent, reply=reply, executed=False)
        case c.OverrideIntent():
            command = OverrideCommand(
                action="override",
                channel=intent.channel,
                value=intent.value,
                ms=intent.duration_ms,
            )
            await run_device_command(command, engine, env, registry, orchestrator, target)
            return ControlOut(intent=intent, reply=c.override_reply(intent), executed=True)
        case c.OverrideClearIntent():
            clear = OverrideClearCommand(action="override_clear", channel=intent.channel)
            await run_device_command(clear, engine, env, registry, orchestrator, target)
            return ControlOut(intent=intent, reply=c.override_clear_reply(intent), executed=True)
        case c.BuildRequestIntent():
            return ControlOut(intent=intent, reply=c.BUILD_REQUEST_REPLY, executed=False)
        case c.UnknownIntent():
            return ControlOut(intent=intent, reply=c.UNKNOWN_REPLY, executed=False)
