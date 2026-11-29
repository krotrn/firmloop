"""Control mode: turn a short spoken or typed command into one intent, and word the reply.

The model only picks the intent. Every reply is written here from the intent and the latest
telemetry, so a spoken value always comes from the board and never from the model.
"""

from collections.abc import Mapping, Sequence
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from firmloop.agent.templates import build_control_prompts
from firmloop.hardware.manifest import Channel
from firmloop.hardware.registry import Registry
from firmloop.llm.base import Message
from firmloop.llm.structured import CallContext, SchemaFeedback, StructuredCaller

TEMPERATURE = 0.0
MAX_TOKENS = 300
MAX_OVERRIDE_MS = 600_000
DEFAULT_OVERRIDE_MS = 60_000

_UNITS = {"C": "°C"}


class QueryIntent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["query"] = "query"
    channel: str


class OverrideIntent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["override"] = "override"
    channel: str
    value: bool
    duration_ms: int = Field(ge=1, le=MAX_OVERRIDE_MS)


class OverrideClearIntent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["override_clear"] = "override_clear"
    channel: str


class BuildRequestIntent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["build_request"] = "build_request"


class UnknownIntent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Literal["unknown"] = "unknown"


ControlIntent = Annotated[
    QueryIntent | OverrideIntent | OverrideClearIntent | BuildRequestIntent | UnknownIntent,
    Field(discriminator="kind"),
]


class WireControlIntent(BaseModel):
    """What the model returns: one flat object, since providers handle unions poorly."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["query", "override", "override_clear", "build_request", "unknown"]
    channel: str | None
    value: bool | None
    duration_ms: int | None


def _is_switch(channel: Channel) -> bool:
    return channel.kind == "actuator" and channel.type == "bool"


def _known(registry: Registry, channel_id: str | None) -> Channel:
    if channel_id is None:
        raise SchemaFeedback(["channel: set it to one of the channel ids"])
    channel = registry.channels.get(channel_id)
    if channel is None:
        raise SchemaFeedback(
            [f"channel: '{channel_id}' is not a channel; use one from the table or kind unknown"]
        )
    return channel


def _switch(registry: Registry, channel_id: str | None) -> Channel:
    channel = _known(registry, channel_id)
    if not _is_switch(channel):
        raise SchemaFeedback([f"channel: '{channel.id}' is not an on/off output"])
    return channel


def intent_from_wire(wire: WireControlIntent, registry: Registry) -> ControlIntent:
    """The intent the model meant, checked against the registry (``SchemaFeedback`` if not)."""
    match wire.kind:
        case "query":
            return QueryIntent(channel=_known(registry, wire.channel).id)
        case "override":
            channel = _switch(registry, wire.channel)
            if wire.value is None:
                raise SchemaFeedback(["value: set true (on) or false (off) for an override"])
            ms = DEFAULT_OVERRIDE_MS if wire.duration_ms is None else wire.duration_ms
            if not 1 <= ms <= MAX_OVERRIDE_MS:
                raise SchemaFeedback([f"duration_ms: must be from 1 to {MAX_OVERRIDE_MS}"])
            return OverrideIntent(channel=channel.id, value=wire.value, duration_ms=ms)
        case "override_clear":
            return OverrideClearIntent(channel=_switch(registry, wire.channel).id)
        case "build_request":
            return BuildRequestIntent()
        case "unknown":
            return UnknownIntent()


def control_prompts(registry: Registry, text: str) -> tuple[str, str]:
    return build_control_prompts(
        registry, text, max_override_ms=MAX_OVERRIDE_MS, default_override_ms=DEFAULT_OVERRIDE_MS
    )


async def interpret(caller: StructuredCaller, registry: Registry, text: str) -> ControlIntent:
    system, user = control_prompts(registry, text)
    messages = [Message(role="system", content=system), Message(role="user", content=user)]
    return await caller.call(
        messages,
        WireControlIntent,
        lambda wire: intent_from_wire(wire, registry),
        ctx=CallContext(purpose="control"),
        temperature=TEMPERATURE,
        max_tokens=MAX_TOKENS,
    )


# replies ------------------------------------------------------------------------------------


class Reading(BaseModel):
    """The latest telemetry: channel values (sensors and actuators), display rows, and whether
    an override is active."""

    values: Mapping[str, float | int]
    display: Sequence[str]
    overridden: bool


def _plural(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


def duration_text(ms: int) -> str:
    seconds = max(1, round(ms / 1000))
    minutes, rest = divmod(seconds, 60)
    parts = [_plural(minutes, "minute")] if minutes else []
    if rest:
        parts.append(_plural(rest, "second"))
    return " ".join(parts)


def _on_off(value: bool | float) -> str:
    return "on" if value else "off"


def _number(channel: Channel, value: float) -> str:
    if channel.type == "int":
        text = str(round(value))
    else:
        resolution = channel.resolution or 0.01
        decimals = max(0, len(f"{resolution:g}".partition(".")[2]))
        text = f"{value:.{decimals}f}"
    unit = _UNITS.get(channel.unit or "", channel.unit)
    return f"{text} {unit}" if unit else text


def query_reply(channel: Channel, reading: Reading | None) -> str:
    if reading is None:
        return "There is no reading from the board yet."
    if channel.kind == "display":
        rows = [row.strip() for row in reading.display if row.strip()]
        if not rows:
            return "The display is blank."
        return "The display shows: " + " ".join(f"{row.rstrip('.')}." for row in rows)
    value = reading.values.get(channel.id)
    if value is None:
        return f"There is no {channel.id} reading yet."
    text = _on_off(value) if channel.type == "bool" else _number(channel, value)
    suffix = " (override active)" if reading.overridden and channel.kind == "actuator" else ""
    return f"{channel.id} is {text}{suffix}."


def override_reply(intent: OverrideIntent) -> str:
    return f"{intent.channel} is {_on_off(intent.value)} for {duration_text(intent.duration_ms)}."


def override_clear_reply(intent: OverrideClearIntent) -> str:
    return f"{intent.channel} is back under the program's control."


BUILD_REQUEST_REPLY = (
    "That changes what the program does. Switch to Build mode and send it as a request."
)
UNKNOWN_REPLY = (
    "I can read a value, or switch an output on or off for a while. "
    "Try 'what's the temperature?' or 'turn the fan off for one minute'."
)
