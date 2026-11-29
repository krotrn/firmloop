from pathlib import Path

import pytest
import yaml

from firmloop.benchmark.tasks import BenchmarkError, load_all, load_task
from firmloop.hardware.registry import Registry

SCENARIOS = [
    {
        "id": "s1",
        "title": "Fan off when cool",
        "given": {"temp": 20.0},
        "steps": [
            {"at_ms": 0, "expect": [{"channel": "fan", "op": "eq", "value": False}]},
        ],
    }
]
LOGIC = '#include "FirmLoop.h"\nvoid user_setup() {}\nvoid user_tick(uint32_t now_ms) {}\n'


def make_task(
    root: Path,
    task_id: str = "t01_x",
    *,
    meta: dict[str, object] | None = None,
    scenarios: object = None,
    mutants: dict[str, str] | None = None,
    logic: str | None = LOGIC,
) -> Path:
    folder = root / task_id
    (folder / "mutants").mkdir(parents=True)
    task = {"id": task_id, "tier": 1, "request": "Do it.", "followups": []}
    task.update(meta or {})
    (folder / "task.yaml").write_text(yaml.safe_dump(task))
    (folder / "reference_scenarios.yaml").write_text(
        yaml.safe_dump(SCENARIOS if scenarios is None else scenarios)
    )
    if logic is not None:
        (folder / "reference_logic.cpp").write_text(logic)
    for name, source in (mutants if mutants is not None else {"a": "// a", "b": "// b"}).items():
        (folder / "mutants" / f"{name}.cpp").write_text(source)
    return folder


def test_loads_a_task(tmp_path: Path, registry: Registry) -> None:
    make_task(tmp_path, mutants={"b_two": "// 2", "a_one": "// 1"})

    task = load_task(tmp_path, "t01_x", registry)

    assert task.id == "t01_x"
    assert task.tier == 1
    assert task.request == "Do it."
    assert task.followups == []
    assert [s.id for s in task.reference_scenarios] == ["s1"]
    assert task.reference_logic == LOGIC
    assert [(m.name, m.source) for m in task.mutants] == [("a_one", "// 1"), ("b_two", "// 2")]


def test_load_all_is_sorted_and_skips_hidden(tmp_path: Path, registry: Registry) -> None:
    make_task(tmp_path, "t02_b")
    make_task(tmp_path, "t01_a")
    (tmp_path / ".hidden").mkdir()
    (tmp_path / "README.md").write_text("not a task")

    assert [t.id for t in load_all(tmp_path, registry)] == ["t01_a", "t02_b"]


def test_load_all_missing_dir(tmp_path: Path, registry: Registry) -> None:
    with pytest.raises(BenchmarkError, match="not found"):
        load_all(tmp_path / "nope", registry)


def test_unknown_task(tmp_path: Path, registry: Registry) -> None:
    with pytest.raises(BenchmarkError, match="t09_none"):
        load_task(tmp_path, "t09_none", registry)


def test_id_must_match_folder(tmp_path: Path, registry: Registry) -> None:
    make_task(tmp_path, meta={"id": "t99_other"})

    with pytest.raises(BenchmarkError, match=r"t01_x.*task\.yaml.*t99_other"):
        load_task(tmp_path, "t01_x", registry)


@pytest.mark.parametrize("tier", [0, 5, "high"])
def test_bad_tier(tmp_path: Path, registry: Registry, tier: object) -> None:
    make_task(tmp_path, meta={"tier": tier})

    with pytest.raises(BenchmarkError, match=r"t01_x.*task\.yaml.*tier"):
        load_task(tmp_path, "t01_x", registry)


def test_extra_task_key_is_rejected(tmp_path: Path, registry: Registry) -> None:
    make_task(tmp_path, meta={"surprise": 1})

    with pytest.raises(BenchmarkError, match=r"task\.yaml"):
        load_task(tmp_path, "t01_x", registry)


def test_malformed_yaml(tmp_path: Path, registry: Registry) -> None:
    folder = make_task(tmp_path)
    (folder / "task.yaml").write_text("id: [unclosed")

    with pytest.raises(BenchmarkError, match=r"t01_x.*task\.yaml"):
        load_task(tmp_path, "t01_x", registry)


def test_missing_reference_logic(tmp_path: Path, registry: Registry) -> None:
    make_task(tmp_path, logic=None)

    with pytest.raises(BenchmarkError, match=r"t01_x.*reference_logic\.cpp"):
        load_task(tmp_path, "t01_x", registry)


def test_scenarios_must_be_a_list(tmp_path: Path, registry: Registry) -> None:
    make_task(tmp_path, scenarios={"id": "s1"})

    with pytest.raises(BenchmarkError, match=r"t01_x.*reference_scenarios\.yaml"):
        load_task(tmp_path, "t01_x", registry)


def test_scenario_with_unknown_channel(tmp_path: Path, registry: Registry) -> None:
    bad = [
        {
            "id": "s1",
            "title": "x",
            "steps": [{"at_ms": 0, "expect": [{"channel": "nope", "op": "eq", "value": True}]}],
        }
    ]
    make_task(tmp_path, scenarios=bad)

    with pytest.raises(BenchmarkError, match=r"t01_x.*reference_scenarios\.yaml.*nope"):
        load_task(tmp_path, "t01_x", registry)


def test_scenario_value_out_of_range(tmp_path: Path, registry: Registry) -> None:
    bad = [{"id": "s1", "title": "x", "given": {"temp": 500.0}, "steps": [{"at_ms": 0}]}]
    make_task(tmp_path, scenarios=bad)

    with pytest.raises(BenchmarkError, match=r"reference_scenarios\.yaml.*temp"):
        load_task(tmp_path, "t01_x", registry)


def test_no_mutants_folder_gives_empty_list(tmp_path: Path, registry: Registry) -> None:
    make_task(tmp_path, mutants={})

    assert load_task(tmp_path, "t01_x", registry).mutants == []
