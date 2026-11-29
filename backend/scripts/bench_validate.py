"""Check the benchmark tasks: reference logic passes its scenarios, every mutant fails one.

Usage: python scripts/bench_validate.py [--tasks t01,t02]
Needs a reachable runner (RUNNER_URL). Exits 1 when any task fails or cannot be loaded.
"""

import argparse
import asyncio
import logging
import sys

from firmloop.benchmark.tasks import BenchmarkError, BenchmarkTask, load_all
from firmloop.benchmark.validate import validate_task
from firmloop.clients.runner import RunnerClient
from firmloop.config import Settings
from firmloop.errors import AppError
from firmloop.hardware.registry import Registry


def _select(tasks: list[BenchmarkTask], wanted: list[str]) -> list[BenchmarkTask]:
    if not wanted:
        return tasks
    known = {t.id for t in tasks}
    missing = [w for w in wanted if w not in known]
    if missing:
        raise BenchmarkError(f"unknown task(s): {', '.join(missing)}")
    return [t for t in tasks if t.id in wanted]


async def _main(wanted: list[str]) -> int:
    settings = Settings()
    registry = Registry.load(settings.hardware_dir)
    tasks = _select(load_all(settings.benchmark_dir / "tasks", registry), wanted)
    if not tasks:
        print("no benchmark tasks found")
        return 1
    failed = 0
    async with RunnerClient(base_url=settings.runner_url) as runner:
        for task in tasks:
            report = await validate_task(task, registry, runner)
            if report.ok:
                print(f"ok    {task.id} ({len(task.mutants)} mutants)")
                continue
            failed += 1
            print(f"FAIL  {task.id}")
            for problem in report.problems:
                print(f"        {problem}")
    print(f"{len(tasks) - failed}/{len(tasks)} tasks ok")
    return 1 if failed else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tasks", default="", help="comma-separated task ids (default: all)")
    args = parser.parse_args()
    logging.basicConfig(level=logging.WARNING)
    wanted = [t.strip() for t in args.tasks.split(",") if t.strip()]
    try:
        return asyncio.run(_main(wanted))
    except (BenchmarkError, AppError) as exc:
        print(f"error: {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
