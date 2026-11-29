"""Tests for the Lovelace card helpers.

The card is a plain browser module with no build step. Rather than pulling a JS
test runner into the repository, ``tools/check_card.mjs`` stubs the two browser
globals it needs and asserts the encode/decode helpers; this test just runs it,
and is skipped when Node is not installed.
"""
from __future__ import annotations

from pathlib import Path
import shutil
import subprocess

import pytest

NODE = shutil.which("node")
ROOT = Path(__file__).resolve().parents[1]

pytestmark = pytest.mark.skipif(NODE is None, reason="node is not installed")


def test_card_profile_helpers() -> None:
    result = subprocess.run(  # noqa: S603 - fixed path, no shell
        [NODE, str(ROOT / "tools" / "check_card.mjs")],
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stderr or result.stdout
