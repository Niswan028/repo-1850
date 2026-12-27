"""Unit and schema tests for village_lab.py and docs/results.json."""
from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

import village_lab as vl

ROOT = Path(__file__).resolve().parent.parent
RESULTS_PATH = ROOT / "docs" / "results.json"


def test_kmh_to_mps_exact():
    assert math.isclose(vl.kmh_to_mps(80.0), 80.0 / 3.6, rel_tol=1e-12)
    assert math.isclose(vl.kmh_to_mps(30.0), 30.0 / 3.6, rel_tol=1e-12)
    assert math.isclose(vl.kmh_to_mps(0.0), 0.0, abs_tol=1e-12)


def test_percentile_linear_interpolation():
    assert vl.percentile([], 85) is None
    assert vl.percentile([42.0], 85) == 42.0
    assert vl.percentile([10, 20, 30, 40, 50], 50) == 30.0
    assert math.isclose(vl.percentile([10, 20, 30, 40, 50], 85), 44.0, rel_tol=1e-12)
    assert vl.percentile([50, 10, 40, 20, 30], 0) == 10.0
    assert vl.percentile([50, 10, 40, 20, 30], 100) == 50.0


def test_advisory_target_profile_continuous_and_bounded():
    v_app = vl.kmh_to_mps(80.0)
    v_tgt = vl.kmh_to_mps(30.0)
    # Far upstream stays at approach speed
    assert math.isclose(vl.compute_advisory_target_mps(220, v_app, v_tgt, 160, 20), v_app)
    # Start of advisory equals approach speed
    assert math.isclose(vl.compute_advisory_target_mps(160, v_app, v_tgt, 160, 20), v_app)
    # Inside hold zone stays at target speed
    assert math.isclose(vl.compute_advisory_target_mps(20, v_app, v_tgt, 160, 20), v_tgt)
    assert math.isclose(vl.compute_advisory_target_mps(5, v_app, v_tgt, 160, 20), v_tgt)
    # Monotonically decreasing across ramp
    vals = [vl.compute_advisory_target_mps(d, v_app, v_tgt, 160, 20) for d in range(160, 19, -10)]
    for a, b in zip(vals, vals[1:], strict=False):
        assert a >= b


def test_demand_deterministic_per_seed():
    d1 = vl.generate_demand(5, 0.28, 0.42, 0.45, 0.13)
    d2 = vl.generate_demand(5, 0.28, 0.42, 0.45, 0.13)
    d3 = vl.generate_demand(6, 0.28, 0.42, 0.45, 0.13)
    assert d1 == d2
    assert d1 != d3
    assert len(d1) > 20
    assert all(0.0 <= v["comply_roll"] < 1.0 for v in d1)


def test_pedestrian_demand_and_route_are_reproducible(tmp_path):
    people = vl.generate_pedestrian_demand(5, 120 / 3600)
    assert people == vl.generate_pedestrian_demand(5, 120 / 3600)
    assert people != vl.generate_pedestrian_demand(6, 120 / 3600)
    assert vl.generate_pedestrian_demand(5, 0) == []
    vehicles = vl.generate_demand(5, 0.28, 0.42, 0.45, 0.13)
    route = vl.write_routes(5, vehicles, people, tmp_path)
    xml = route.read_text(encoding="utf-8")
    assert xml.count("<person ") == len(people)
    assert '<walk edges="n_j j_s"' in xml or '<walk edges="s_j j_n"' in xml


def test_placement_failures_are_explicit():
    baseline = {"pedestrian_encounter_pairs": 1.0, "high_speed_pedestrian_pairs": 1.0}
    candidate = {"crossing_speed_p85_kmh": 72.0, "hard_braking_vehicles": 3.0,
                 "pedestrian_encounter_pairs": 2.0, "high_speed_pedestrian_pairs": 2.0}
    reasons = vl.placement_failure_reasons(candidate, baseline, 30.0, 2.5)
    assert len(reasons) == 5
    assert "pedestrian near-encounters exceed matched baseline" in reasons


def test_summarize_rows_computes_mean_sd_min_max():
    rows = [
        {
            "upstream_speed_mean_kmh": 80.0,
            "crossing_speed_mean_kmh": 30.0,
            "crossing_speed_p85_kmh": 33.0,
            "vehicles_measured": 50,
            "hard_braking_vehicles": 2,
            "hard_braking_motorcycles": 1,
            "ttc_under_2s_vehicles": 0,
            "short_headway_under_2s_vehicles": 5,
        },
        {
            "upstream_speed_mean_kmh": 82.0,
            "crossing_speed_mean_kmh": 32.0,
            "crossing_speed_p85_kmh": 35.0,
            "vehicles_measured": 60,
            "hard_braking_vehicles": 4,
            "hard_braking_motorcycles": 1,
            "ttc_under_2s_vehicles": 1,
            "short_headway_under_2s_vehicles": 7,
        },
    ]
    summary, stats = vl.summarize_rows(rows)
    assert summary["crossing_speed_mean_kmh"] == 31.0
    assert stats["crossing_speed_mean_kmh"]["min"] == 30.0
    assert stats["crossing_speed_mean_kmh"]["max"] == 32.0
    assert stats["crossing_speed_mean_kmh"]["sd"] > 0.0
    assert stats["hard_braking_motorcycles"]["sd"] == 0.0


def test_results_json_schema_and_invariants():
    assert RESULTS_PATH.exists(), "docs/results.json must exist"
    data = json.loads(RESULTS_PATH.read_text(encoding="utf-8"))
    assert "seeds" in data and data["seeds"] >= 1
    assert data["metadata"]["parameters"]["pedestrians_per_hour"] > 0
    assert set(data["summary"].keys()) == set(vl.TREATMENTS)
    assert set(data["runs"].keys()) == set(vl.TREATMENTS)

    for tr in vl.TREATMENTS:
        rows = data["runs"][tr]
        assert len(rows) == data["seeds"]
        for r in rows:
            assert r["vehicles_measured"] > 0
            assert r["hard_braking_motorcycles"] <= r["hard_braking_vehicles"]
            assert r["crossing_speed_p85_kmh"] >= r["crossing_speed_mean_kmh"] - 1e-6
            assert r["pedestrians_observed_crossing"] <= r["pedestrians_generated"]
            assert r["high_speed_pedestrian_pairs"] <= r["pedestrian_encounter_pairs"]

    # Identical demand measured across treatments for each seed
    for i in range(data["seeds"]):
        n_base = data["runs"]["baseline"][i]["vehicles_measured"]
        assert data["runs"]["late_slowdown"][i]["vehicles_measured"] == n_base
        assert data["runs"]["gradual_slowdown"][i]["vehicles_measured"] == n_base

    # Summary values match means of per-seed runs
    for tr in vl.TREATMENTS:
        vals = [r["crossing_speed_mean_kmh"] for r in data["runs"][tr]]
        expected = round(sum(vals) / len(vals), 2)
        assert abs(data["summary"][tr]["crossing_speed_mean_kmh"] - expected) <= 0.02

    # Baseline stays fast; pedestrians may induce some braking at the crossing.
    assert data["summary"]["baseline"]["crossing_speed_mean_kmh"] > 75
    assert data["summary"]["late_slowdown"]["hard_braking_vehicles"] > data["summary"]["gradual_slowdown"]["hard_braking_vehicles"]

    # Compliance sensitivity invariants when present
    sweep = data.get("compliance_sensitivity", {})
    if "0.0" in sweep:
        z = sweep["0.0"]["summary"]
        assert z["late_slowdown"]["crossing_speed_mean_kmh"] == z["baseline"]["crossing_speed_mean_kmh"]
        assert z["gradual_slowdown"]["crossing_speed_mean_kmh"] == z["baseline"]["crossing_speed_mean_kmh"]
    if "0.5" in sweep and "1.0" in sweep:
        p50 = sweep["0.5"]["summary"]["gradual_slowdown"]["crossing_speed_mean_kmh"]
        p100 = sweep["1.0"]["summary"]["gradual_slowdown"]["crossing_speed_mean_kmh"]
        assert p50 > p100
    for key in ("0.25", "0.5", "0.75"):
        assert key in sweep
    placement = data["placement_sweep"]
    assert len(placement["candidates"]) >= 3
    assert all(row["summary"]["pedestrian_encounter_pairs"] is not None for row in placement["candidates"])
    assert all(row["passes_prototype_screen"] == (not row["failure_reasons"])
               for row in placement["candidates"])
    for row in placement["candidates"]:
        assert row["failure_reasons"] == vl.placement_failure_reasons(
            row["summary"], placement["baseline_summary"],
            data["metadata"]["parameters"]["target_speed_kmh"], row["required_decel_mps2"]
        )


def test_validate_config_accepts_defaults():
    vl.validate_config(
        seeds=10,
        approach_speed_kmh=80.0,
        target_speed_kmh=30.0,
        inner_zone_m=45.0,
        advisory_start_m=160.0,
        approach_length_m=400.0,
        traffic_rate_vps=0.28,
        motorcycle_share=0.42,
        car_share=0.45,
        truck_share=0.13,
        compliance=1.0,
        sweep_seeds=5,
        pedestrians_per_hour=120.0,
        placement_seeds=3,
    )


@pytest.mark.parametrize(
    "overrides",
    [
        {"seeds": 0},
        {"sweep_seeds": 0},
        {"approach_speed_kmh": 15.0},
        {"target_speed_kmh": 85.0},
        {"inner_zone_m": 5.0},
        {"advisory_start_m": 50.0},
        {"traffic_rate_vps": 0.0},
        {"motorcycle_share": 0.9, "car_share": 0.45, "truck_share": 0.13},
        {"compliance": 1.2},
        {"pedestrians_per_hour": -1.0},
        {"placement_seeds": 0},
    ],
)
def test_validate_config_rejects_invalid_inputs(overrides):
    cfg = {
        "seeds": 10,
        "approach_speed_kmh": 80.0,
        "target_speed_kmh": 30.0,
        "inner_zone_m": 45.0,
        "advisory_start_m": 160.0,
        "approach_length_m": 400.0,
        "traffic_rate_vps": 0.28,
        "motorcycle_share": 0.42,
        "car_share": 0.45,
        "truck_share": 0.13,
        "compliance": 1.0,
        "sweep_seeds": 5,
        "pedestrians_per_hour": 120.0,
        "placement_seeds": 3,
    }
    cfg.update(overrides)
    with pytest.raises(ValueError):
        vl.validate_config(**cfg)


