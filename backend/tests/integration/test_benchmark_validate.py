"""Integration: the example benchmark task validates against the real runner (needs `runner` up)."""

from pathlib import Path

import pytest

from firmloop.benchmark.tasks import load_task
from firmloop.benchmark.validate import validate_task
from firmloop.clients.runner import RunnerClient
from firmloop.config import Settings
from firmloop.hardware.registry import Registry


@pytest.fixture(scope="module")
def tasks_dir() -> Path:
    configured = Settings(_env_file=None).benchmark_dir  # pyright: ignore[reportCallIssue]
    for candidate in (configured, Path(__file__).resolve().parents[3] / "benchmark"):
        if (candidate / "tasks").is_dir():
            return candidate / "tasks"
    pytest.fail("benchmark tasks dir not found")


async def test_example_task_validates(tasks_dir: Path, registry: Registry) -> None:
    settings = Settings(_env_file=None)  # pyright: ignore[reportCallIssue]
    task = load_task(tasks_dir, "t01_fan_threshold", registry)
    async with RunnerClient(base_url=settings.runner_url) as runner:
        report = await validate_task(task, registry, runner)

    assert report.problems == []
    assert report.ok
