"""Tests for the pure/DB-backed pieces of the T-002 backend domain core."""

import ast
from pathlib import Path

import pytest

APP_DIR = Path(__file__).resolve().parents[2] / "app"
MODULES_DIR = APP_DIR / "modules"
FORBIDDEN_LEAVES = {"models", "repository"}


def _module_names() -> list[str]:
    return sorted(p.name for p in MODULES_DIR.iterdir() if p.is_dir() and not p.name.startswith("_"))


def find_cross_module_violations(source: str, current_module: str, all_modules: list[str]) -> list[str]:
    """Return imports of another module's `models`/`repository` found in `source`."""
    violations: list[str] = []
    tree = ast.parse(source)
    for node in ast.walk(tree):
        targets: list[str] = []
        if isinstance(node, ast.Import):
            targets = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.module:
            targets = [node.module]
            targets += [f"{node.module}.{alias.name}" for alias in node.names]
        for target in targets:
            parts = target.split(".")
            if len(parts) >= 4 and parts[:2] == ["app", "modules"]:
                other, leaf = parts[2], parts[3]
                if other != current_module and other in all_modules and leaf in FORBIDDEN_LEAVES:
                    violations.append(target)
    return violations


def test_checker_detects_forbidden_imports() -> None:
    mods = ["inbox", "planning", "memory"]
    assert find_cross_module_violations("from app.modules.planning.models import Task", "inbox", mods)
    assert find_cross_module_violations("from app.modules.planning import repository", "inbox", mods)
    assert find_cross_module_violations("import app.modules.memory.repository", "planning", mods)


def test_checker_allows_services_and_own_module() -> None:
    mods = ["inbox", "planning", "memory"]
    assert not find_cross_module_violations("from app.modules.planning.service import X", "inbox", mods)
    assert not find_cross_module_violations("from app.modules.planning.models import Task", "planning", mods)
    assert not find_cross_module_violations("from app.core.db import Base", "inbox", mods)


def test_no_module_imports_another_modules_models_or_repository() -> None:
    mods = _module_names()
    offenders: dict[str, list[str]] = {}
    for module in mods:
        for path in (MODULES_DIR / module).rglob("*.py"):
            found = find_cross_module_violations(path.read_text(encoding="utf-8"), module, mods)
            if found:
                offenders[str(path.relative_to(APP_DIR))] = found
    assert offenders == {}, f"INV-5 violated: {offenders}"


def test_core_does_not_import_business_modules() -> None:
    for path in (APP_DIR / "core").rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            names = []
            if isinstance(node, ast.ImportFrom) and node.module:
                names = [node.module]
            elif isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            assert not any(n.startswith("app.modules") for n in names), f"{path.name} imports {names}"
