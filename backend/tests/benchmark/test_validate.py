import pytest

from firmloop.benchmark.tasks import BenchmarkTask, Mutant
from firmloop.benchmark.validate import validate_task
from firmloop.clients.runner import CaseIn, CaseResult, NativeTestResult
from firmloop.hardware.registry import Registry
from firmloop.spec.models import Scenario

GOOD = '#include "FirmLoop.h"\nvoid user_setup() {}\nvoid user_tick(uint32_t now_ms) {}\n'
UNSAFE = "#include <stdio.h>\nvoid user_setup() {}\nvoid user_tick(uint32_t now_ms) {}\n"
GOOD_MUTANT_A = GOOD + "// a\n"
GOOD_MUTANT_B = GOOD + "// b\n"

SCENARIO = Scenario.model_validate(
    {
        "id": "s1",
        "title": "Fan off",
        "steps": [{"at_ms": 0, "expect": [{"channel": "fan", "op": "eq", "value": False}]}],
    }
)


def make(reference: str = GOOD, mutants: list[str] | None = None) -> BenchmarkTask:
    sources = [GOOD_MUTANT_A, GOOD_MUTANT_B] if mutants is None else mutants
    return BenchmarkTask(
        id="t01_x",
        tier=1,
        request="r",
        followups=[],
        reference_scenarios=[SCENARIO],
        reference_logic=reference,
        mutants=[Mutant(name=f"m{i}", source=s) for i, s in enumerate(sources)],
    )


class FakeRunner:
    """Answers every case with a fan value chosen by the logic's marker comment."""

    def __init__(self, fan_by_marker: dict[str, int], compile_ok: bool = True) -> None:
        self.fan_by_marker = fan_by_marker
        self.compile_ok = compile_ok
        self.sources: list[str] = []

    async def native_test(
        self, files: dict[str, str], cases: list[CaseIn], timeout_ms: int | None = None
    ) -> NativeTestResult:
        source = files["user_logic.cpp"]
        self.sources.append(source)
        fan = 0
        for marker, value in self.fan_by_marker.items():
            if marker in source:
                fan = value
        snaps = [
            {"t": t, "s": {}, "a": {"fan": fan}, "d": [], "err": []} for t in range(0, 300, 50)
        ]
        return NativeTestResult(
            compile_ok=self.compile_ok,
            compile_log="" if self.compile_ok else "boom",
            cases=[
                CaseResult(
                    id=c.id, status="ok", exit_code=0, signal=None, snapshots=snaps, stderr=""
                )
                for c in cases
            ],
            duration_ms=1,
        )


async def test_ok_when_reference_passes_and_mutants_fail(registry: Registry) -> None:
    runner = FakeRunner({"// a": 1, "// b": 1})

    report = await validate_task(make(), registry, runner)

    assert report.ok, report.problems
    assert report.problems == []
    assert len(runner.sources) == 3


async def test_reference_failing_a_scenario(registry: Registry) -> None:
    runner = FakeRunner({GOOD: 1})

    report = await validate_task(make(), registry, runner)

    assert not report.ok
    assert any("reference" in p and "s1" in p for p in report.problems)


async def test_surviving_mutant(registry: Registry) -> None:
    runner = FakeRunner({"// a": 1})

    report = await validate_task(make(), registry, runner)

    assert not report.ok
    assert any("m1" in p and "passes every" in p for p in report.problems)
    assert not any("m0" in p for p in report.problems)


@pytest.mark.parametrize("count", [0, 1, 4])
async def test_mutant_count(registry: Registry, count: int) -> None:
    runner = FakeRunner({"// m": 1})
    mutants = [GOOD + f"// m{i}\n" for i in range(count)]

    report = await validate_task(make(mutants=mutants), registry, runner)

    assert not report.ok
    assert any("2 or 3 mutants" in p for p in report.problems)


async def test_unsafe_code_never_reaches_the_runner(registry: Registry) -> None:
    runner = FakeRunner({})

    report = await validate_task(make(mutants=[UNSAFE, GOOD_MUTANT_B]), registry, runner)

    assert not report.ok
    assert any("m0" in p and "safety" in p for p in report.problems)
    assert runner.sources == []


async def test_unsafe_reference_never_reaches_the_runner(registry: Registry) -> None:
    runner = FakeRunner({})

    report = await validate_task(make(reference=UNSAFE), registry, runner)

    assert not report.ok
    assert any("reference" in p and "safety" in p for p in report.problems)
    assert runner.sources == []


async def test_compile_failure_is_reported(registry: Registry) -> None:
    runner = FakeRunner({}, compile_ok=False)

    report = await validate_task(make(), registry, runner)

    assert not report.ok
    assert any("reference" in p and "compile" in p and "boom" in p for p in report.problems)
