"""Check a task's reference logic and mutants.

The reference must pass every reference scenario natively; each mutant must fail at least one.
All code goes through the safety checker first and nothing unsafe is sent to the runner.
"""

import logging

from pydantic import BaseModel, Field

from firmloop.agent.phases import NativeRunner, run_native_tests
from firmloop.benchmark.tasks import BenchmarkTask
from firmloop.hardware.registry import Registry
from firmloop.records import TestResult
from firmloop.safety.checker import check
from firmloop.spec import models as m
from firmloop.spec.evaluate import evaluate

logger = logging.getLogger(__name__)

MIN_MUTANTS = 2
MAX_MUTANTS = 3


class TaskReport(BaseModel):
    task_id: str
    problems: list[str] = Field(default_factory=list[str])

    @property
    def ok(self) -> bool:
        return not self.problems


def _tests(task: BenchmarkTask) -> list[m.TestCase]:
    return [
        m.TestCase(id=f"s:{s.id}", origin="scenario", origin_scenario_id=s.id, scenario=s)
        for s in task.reference_scenarios
    ]


def _first_failure(results: list[TestResult]) -> str | None:
    for result in results:
        if result.error is not None:
            return f"{result.test_id}: {result.error}"
        if not result.passed:
            return f"{result.test_id}: {result.failures[0].message}"
    return None


async def _run(
    code: str, tests: list[m.TestCase], registry: Registry, runner: NativeRunner
) -> tuple[list[TestResult] | None, str]:
    """Results per test (None when the code did not compile) and the compile log."""
    run = await run_native_tests(runner, registry, code, tests)
    if not run.compile_ok:
        return None, run.compile_log.strip()
    by_id = {case.id: case for case in run.cases}
    results = [
        evaluate(t, by_id[t.id], registry)
        if t.id in by_id
        else TestResult(test_id=t.id, passed=False, error="RUNTIME_ERROR: no result")
        for t in tests
    ]
    return results, ""


async def validate_task(
    task: BenchmarkTask, registry: Registry, runner: NativeRunner
) -> TaskReport:
    report = TaskReport(task_id=task.id)
    if not MIN_MUTANTS <= len(task.mutants) <= MAX_MUTANTS:
        report.problems.append(
            f"a task needs {MIN_MUTANTS} or {MAX_MUTANTS} mutants, found {len(task.mutants)}"
        )

    sources = [("reference", task.reference_logic)] + [
        (f"mutant {mut.name}", mut.source) for mut in task.mutants
    ]
    for label, source in sources:
        safety = check(source, registry)
        if not safety.ok:
            first = safety.violations[0]
            report.problems.append(
                f"{label}: failed the safety check (line {first.line}: {first.message})"
            )
    if any("safety check" in p for p in report.problems):
        return report

    tests = _tests(task)
    results, log = await _run(task.reference_logic, tests, registry, runner)
    if results is None:
        report.problems.append(f"reference: compile failed: {log}")
    elif (failure := _first_failure(results)) is not None:
        report.problems.append(f"reference: fails a reference scenario ({failure})")

    for mut in task.mutants:
        results, log = await _run(mut.source, tests, registry, runner)
        if results is None:
            report.problems.append(f"mutant {mut.name}: compile failed: {log}")
        elif _first_failure(results) is None:
            report.problems.append(f"mutant {mut.name}: passes every reference scenario")
    return report
