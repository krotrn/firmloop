"""Benchmark task folders: `task.yaml`, reference scenarios, reference logic and mutants."""

import logging
from pathlib import Path
from typing import Annotated, Any

import yaml
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from firmloop.hardware.registry import Registry
from firmloop.spec import models as m
from firmloop.spec.validate import validate_spec

logger = logging.getLogger(__name__)

TASK_FILE = "task.yaml"
SCENARIOS_FILE = "reference_scenarios.yaml"
LOGIC_FILE = "reference_logic.cpp"
MUTANTS_DIR = "mutants"


class BenchmarkError(Exception):
    """A task folder is missing a file or holds invalid content; the message names both."""


class _TaskFile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    tier: Annotated[int, Field(ge=1, le=4)]
    request: str = Field(min_length=1)
    followups: list[str] = Field(default_factory=list[str])


class Mutant(BaseModel):
    name: str  # file name without the .cpp suffix
    source: str


class BenchmarkTask(BaseModel):
    id: str
    tier: int
    request: str
    followups: list[str]
    reference_scenarios: list[m.Scenario]
    reference_logic: str
    mutants: list[Mutant]


_SCENARIO_LIST: TypeAdapter[list[m.Scenario]] = TypeAdapter(list[m.Scenario])


def _read(folder: Path, name: str) -> str:
    path = folder / name
    try:
        return path.read_text(encoding="utf-8")
    except OSError as exc:
        raise BenchmarkError(f"{folder.name}/{name}: cannot read the file ({exc})") from exc


def _yaml(folder: Path, name: str) -> Any:
    try:
        return yaml.safe_load(_read(folder, name))
    except yaml.YAMLError as exc:
        raise BenchmarkError(f"{folder.name}/{name}: invalid YAML ({exc})") from exc


def _describe(exc: ValidationError) -> str:
    return "; ".join(
        f"{'.'.join(str(p) for p in e['loc']) or '(root)'}: {e['msg']}" for e in exc.errors()
    )


def load_task(tasks_dir: Path, task_id: str, registry: Registry) -> BenchmarkTask:
    """Load one task and check its scenarios against the hardware registry."""
    folder = tasks_dir / task_id
    if not folder.is_dir():
        raise BenchmarkError(f"{task_id}: task folder not found in {tasks_dir}")

    try:
        meta = _TaskFile.model_validate(_yaml(folder, TASK_FILE))
    except ValidationError as exc:
        raise BenchmarkError(f"{task_id}/{TASK_FILE}: {_describe(exc)}") from exc
    if meta.id != task_id:
        raise BenchmarkError(
            f"{task_id}/{TASK_FILE}: id '{meta.id}' must equal the folder name '{task_id}'"
        )

    try:
        scenarios = _SCENARIO_LIST.validate_python(_yaml(folder, SCENARIOS_FILE))
    except ValidationError as exc:
        raise BenchmarkError(f"{task_id}/{SCENARIOS_FILE}: {_describe(exc)}") from exc
    spec = m.Spec(summary=meta.request, scenarios=scenarios)
    errors = validate_spec(spec, registry)
    if errors:
        raise BenchmarkError(f"{task_id}/{SCENARIOS_FILE}: " + "; ".join(str(e) for e in errors))

    logic = _read(folder, LOGIC_FILE)
    mutants = [
        Mutant(name=path.stem, source=_read(folder, f"{MUTANTS_DIR}/{path.name}"))
        for path in sorted((folder / MUTANTS_DIR).glob("*.cpp"))
    ]
    return BenchmarkTask(
        id=meta.id,
        tier=meta.tier,
        request=meta.request,
        followups=meta.followups,
        reference_scenarios=scenarios,
        reference_logic=logic,
        mutants=mutants,
    )


def load_all(tasks_dir: Path, registry: Registry) -> list[BenchmarkTask]:
    """Load every task folder, sorted by id."""
    if not tasks_dir.is_dir():
        raise BenchmarkError(f"benchmark tasks directory not found: {tasks_dir}")
    folders = sorted(p for p in tasks_dir.iterdir() if p.is_dir() and not p.name.startswith("."))
    return [load_task(tasks_dir, p.name, registry) for p in folders]
