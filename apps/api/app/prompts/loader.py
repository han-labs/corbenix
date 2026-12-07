"""Versioned YAML prompt registry (no prompt text lives in Python)."""

from dataclasses import dataclass
import hashlib
from pathlib import Path
import re
from typing import Any

import yaml

PROMPTS_DIR = Path(__file__).parent
_FIELD_RE = re.compile(r"\{([A-Za-z_][A-Za-z0-9_]*)\}")
_REQUIRED_KEYS = ("name", "version", "system", "user")


class PromptError(ValueError):
    """Invalid prompt file, unknown prompt, or bad render variables."""


def _fence_safe(value: Any) -> str:
    """Neutralize angle brackets so untrusted text cannot close/forge data fences."""
    return str(value).replace("<", "\u2039").replace(">", "\u203a")


@dataclass(frozen=True)
class PromptTemplate:
    name: str
    version: str
    description: str
    system: str
    user: str
    sha256: str

    @property
    def variables(self) -> frozenset[str]:
        return frozenset(_FIELD_RE.findall(self.user))

    def render(self, **variables: Any) -> tuple[str, str]:
        """Return `(system, user)`. Variables must match the template exactly."""
        expected = self.variables
        provided = set(variables)
        if provided != expected:
            missing, extra = sorted(expected - provided), sorted(provided - expected)
            raise PromptError(
                f"Prompt '{self.name}' variables mismatch: missing={missing} extra={extra}"
            )
        safe = {key: _fence_safe(val) for key, val in variables.items()}
        return self.system, _FIELD_RE.sub(lambda m: safe[m.group(1)], self.user)


class PromptRegistry:
    """Loads every `*.yaml` prompt in a directory; hash = SHA-256 of the raw file bytes."""

    def __init__(self, directory: Path | str | None = None):
        self._dir = Path(directory) if directory else PROMPTS_DIR
        self._prompts: dict[str, PromptTemplate] = {}
        for path in sorted(self._dir.glob("*.yaml")):
            template = self._load_file(path)
            if template.name in self._prompts:
                raise PromptError(f"Duplicate prompt name '{template.name}' in {path.name}")
            self._prompts[template.name] = template

    @staticmethod
    def _load_file(path: Path) -> PromptTemplate:
        raw = path.read_bytes()
        data = yaml.safe_load(raw)
        if not isinstance(data, dict):
            raise PromptError(f"{path.name}: top level must be a mapping")
        missing = [key for key in _REQUIRED_KEYS if not str(data.get(key, "")).strip()]
        if missing:
            raise PromptError(f"{path.name}: missing required keys {missing}")
        return PromptTemplate(
            name=str(data["name"]),
            version=str(data["version"]),
            description=str(data.get("description", "")),
            system=str(data["system"]).strip(),
            user=str(data["user"]).strip(),
            sha256=hashlib.sha256(raw).hexdigest(),
        )

    def get(self, name: str) -> PromptTemplate:
        try:
            return self._prompts[name]
        except KeyError:
            raise PromptError(f"Unknown prompt '{name}'") from None

    def names(self) -> list[str]:
        return sorted(self._prompts)
