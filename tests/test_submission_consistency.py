"""Catch stale submission claims when the checked-in simulation changes."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_submission_reflects_current_sumo_snapshot():
    data = json.loads((ROOT / "docs" / "results.json").read_text(encoding="utf-8"))
    params = data["metadata"]["parameters"]
    assert params["compliance"] == 0.5
    assert params["pedestrians_per_hour"] == 120.0
    for name in ("IDEA.md", "PITCH.md"):
        text = (ROOT / "submission" / name).read_text(encoding="utf-8")
        assert "50% compliance" in text or "50% driver compliance" in text
        assert "no pedestrian demand" not in text.lower()
        assert "88.25 km/h" in text
        assert "75.96 km/h" in text
        assert "none" in text.lower() and "pass" in text.lower()
