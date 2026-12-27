"""Reproducible rural village speed-treatment experiment using Eclipse SUMO.

Audited and upgraded version:
- Exact speed conversions (km/h / 3.6).
- Continuous distance-to-crossing calculation for the early staged advisory
  using actual compiled SUMO lane lengths (fixes legacy offset jump / 45 m early stop).
- Monitors abrupt braking (< -3.0 m/s^2) across the entire approach (w_a/a_b/b_j and e_d/d_c/c_j).
- Separates TTC < 2.0 s (`ttc_under_2s_vehicles`) from true time headway < 2.0 s
  (`short_headway_under_2s_vehicles`), fixing the legacy mislabel.
- Uses linear-interpolation 85th percentile (R type 7 / NumPy default).
- Supports configurable speed, zone lengths, traffic volume, vehicle mix, and
  driver compliance (with optional compliance sensitivity sweep).
- Keeps all outputs explicitly labeled as synthetic simulation proxies.
"""
from __future__ import annotations

import argparse
import json
import math
import random
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean, stdev

import traci

ROOT = Path(__file__).resolve().parent
BUILD = Path(tempfile.gettempdir()) / "village_speed_lab_build"
SITE = ROOT / "docs"
TREATMENTS = ("baseline", "late_slowdown", "gradual_slowdown")
APPROACH_EDGES_EAST = ("w_a", "a_b", "b_j")
APPROACH_EDGES_WEST = ("e_d", "d_c", "c_j")
ALL_APPROACH_EDGES = APPROACH_EDGES_EAST + APPROACH_EDGES_WEST
HARD_BRAKE_THRESHOLD_MPS2 = -3.0
TTC_THRESHOLD_S = 2.0
HEADWAY_THRESHOLD_S = 2.0

METRIC_KEYS = (
    "upstream_speed_mean_kmh",
    "crossing_speed_mean_kmh",
    "crossing_speed_p85_kmh",
    "vehicles_measured",
    "hard_braking_vehicles",
    "hard_braking_motorcycles",
    "ttc_under_2s_vehicles",
    "short_headway_under_2s_vehicles",
    "pedestrians_generated",
    "pedestrians_observed_crossing",
    "pedestrian_encounter_pairs",
    "high_speed_pedestrian_pairs",
    "pedestrian_wait_mean_s",
)


def kmh_to_mps(speed_kmh: float) -> float:
    return speed_kmh / 3.6


def percentile(values: list[float], pct: float) -> float | None:
    """Linear-interpolation percentile (R type 7 / NumPy default)."""
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return float(ordered[0])
    p = max(0.0, min(100.0, pct))
    idx = (p / 100.0) * (len(ordered) - 1)
    lo = int(math.floor(idx))
    hi = int(math.ceil(idx))
    if lo == hi:
        return float(ordered[lo])
    frac = idx - lo
    return ordered[lo] * (1.0 - frac) + ordered[hi] * frac


def compute_advisory_target_mps(
    dist_to_crossing_m: float,
    approach_speed_mps: float,
    target_speed_mps: float,
    advisory_start_m: float,
    hold_dist_m: float,
) -> float:
    """Uniform-deceleration speed profile from advisory_start_m down to hold_dist_m."""
    if dist_to_crossing_m > advisory_start_m:
        return approach_speed_mps
    if dist_to_crossing_m <= hold_dist_m:
        return target_speed_mps
    span = max(1.0, advisory_start_m - hold_dist_m)
    frac = max(0.0, min(1.0, (dist_to_crossing_m - hold_dist_m) / span))
    return math.sqrt(
        target_speed_mps * target_speed_mps
        + (approach_speed_mps * approach_speed_mps - target_speed_mps * target_speed_mps) * frac
    )


def binary(name: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    if sys.platform == "win32":
        candidate = (
            Path.home()
            / "AppData"
            / "Roaming"
            / "Python"
            / f"Python{sys.version_info.major}{sys.version_info.minor}"
            / "Scripts"
            / f"{name}.exe"
        )
        if candidate.exists():
            return str(candidate)
    raise RuntimeError(f"{name} not found. Install SUMO and put its bin directory on PATH.")


def sumo_version() -> str:
    try:
        out = subprocess.run([binary("sumo"), "--version"], check=True, capture_output=True, text=True)
        first = out.stdout.splitlines()[0].strip() if out.stdout else "unknown"
        return first
    except Exception:
        return "unknown"


def build_network(
    treatment: str,
    approach_length_m: float,
    advisory_start_m: float,
    inner_zone_m: float,
    approach_speed_kmh: float,
    target_speed_kmh: float,
    work: Path,
) -> Path:
    v_app = kmh_to_mps(approach_speed_kmh)
    # Place node a/d at advisory_start_m (or at least inner_zone_m + 15)
    outer_split = max(inner_zone_m + 15.0, min(approach_length_m - 20.0, advisory_start_m))

    points = [
        ("w", -approach_length_m, 0),
        ("a", -outer_split, 0),
        ("b", -inner_zone_m, 0),
        ("j", 0, 0),
        ("c", inner_zone_m, 0),
        ("d", outer_split, 0),
        ("e", approach_length_m, 0),
        ("n", 0, 50),
        ("s", 0, -50),
    ]
    nod_path = work / f"{treatment}.nod.xml"
    nodes = "<nodes>\n" + "".join(
        f'<node id="{i}" x="{x}" y="{y}" type="priority"/>\n' for i, x, y in points
    ) + "</nodes>\n"
    nod_path.write_text(nodes, encoding="utf-8")

    # Keep road geometry identical across treatments and apply posted speed
    # compliance per vehicle via TraCI so 0% compliance truly equals baseline.
    # For 100% compliance late_slowdown, compliant drivers must match target speed
    # inside the inner zone (with a short 25 m late preview before node b/c).
    zone_speeds = {
        "outer": v_app,
        "middle": v_app,
        "inner": v_app,
    }
    spans = [
        ("w", "a", "outer"),
        ("a", "b", "middle"),
        ("b", "j", "inner"),
        ("j", "c", "inner"),
        ("c", "d", "middle"),
        ("d", "e", "outer"),
    ]
    edges = ["<edges>"]
    for start, end, zone in spans:
        for src, dst in [(start, end), (end, start)]:
            edges.append(
                f'<edge id="{src}_{dst}" from="{src}" to="{dst}" numLanes="1" '
                f'speed="{zone_speeds[zone]:.4f}" priority="2"/>'
            )
    for src, dst in [("n", "j"), ("j", "n"), ("s", "j"), ("j", "s")]:
        edges.append(
            f'<edge id="{src}_{dst}" from="{src}" to="{dst}" numLanes="1" '
            f'speed="1.5" priority="1" allow="pedestrian"/>'
        )
    edges.append("</edges>")
    edg_path = work / f"{treatment}.edg.xml"
    edg_path.write_text("\n".join(edges), encoding="utf-8")

    crossing_path = work / f"{treatment}.con.xml"
    crossing_path.write_text(
        '<connections>\n'
        '<crossing node="j" edges="b_j j_b" priority="false" width="4"/>\n'
        '<crossing node="j" edges="c_j j_c" priority="false" width="4"/>\n'
        '</connections>\n', encoding="utf-8"
    )

    net = work / f"{treatment}.net.xml"
    cmd = [
        binary("netconvert"),
        "--node-files", str(nod_path),
        "--edge-files", str(edg_path),
        "--connection-files", str(crossing_path),
        "--output-file", str(net),
        "--no-turnarounds", "true",
        "--crossings.guess", "true",
        "--sidewalks.guess", "true",
    ]
    subprocess.run(cmd, check=True, capture_output=True, text=True)
    return net


def generate_demand(
    seed: int,
    traffic_rate_vps: float,
    motorcycle_share: float,
    car_share: float,
    truck_share: float,
    departure_window_s: float = 210.0,
) -> list[dict]:
    """Generate identical seeded traffic demand (including compliance rolls) across treatments."""
    rng = random.Random(seed)
    vehicles = []
    t = 0.0
    index = 0
    weights = [motorcycle_share, car_share, truck_share]
    while t < departure_window_s:
        t += rng.expovariate(traffic_rate_vps)
        if t >= departure_window_s:
            break
        kind = rng.choices(["motorcycle", "car", "truck"], weights)[0]
        direction = rng.choice(["east", "west"])
        comply_roll = rng.random()
        vehicles.append(
            {
                "id": f"v{index}",
                "kind": kind,
                "direction": direction,
                "depart": round(t, 2),
                "comply_roll": comply_roll,
            }
        )
        index += 1
    return vehicles


def generate_pedestrian_demand(
    seed: int, pedestrian_rate_pps: float, departure_window_s: float = 210.0
) -> list[dict]:
    """Independent seeded pedestrian arrivals, identical across treatments."""
    if pedestrian_rate_pps <= 0:
        return []
    rng = random.Random(seed + 100_000)
    people = []
    t = 0.0
    while t < departure_window_s:
        t += rng.expovariate(pedestrian_rate_pps)
        if t >= departure_window_s:
            break
        people.append({
            "id": f"p{len(people)}",
            "depart": round(t, 2),
            "direction": rng.choice(("north", "south")),
            "speed_mps": round(max(0.8, min(1.7, rng.gauss(1.2, 0.15))), 2),
        })
    return people


def write_routes(seed: int, demand: list[dict], pedestrians: list[dict], work: Path) -> Path:
    lines = [
        "<routes>",
        '<vType id="motorcycle" vClass="motorcycle" length="2.1" width="0.8" accel="2.6" decel="4.5" sigma="0.35" speedFactor="1.08"/>',
        '<vType id="car" vClass="passenger" length="4.5" accel="2.3" decel="4.5" sigma="0.30" speedFactor="1.05"/>',
        '<vType id="truck" vClass="truck" length="9" accel="1.2" decel="3.5" sigma="0.25" speedFactor="0.95"/>',
        '<route id="east" edges="w_a a_b b_j j_c c_d d_e"/>',
        '<route id="west" edges="e_d d_c c_j j_b b_a a_w"/>',
    ]
    departures = [(v["depart"], "vehicle", v) for v in demand]
    departures.extend((p["depart"], "person", p) for p in pedestrians)
    for _, kind, item in sorted(departures, key=lambda row: (row[0], row[1], row[2]["id"])):
        if kind == "vehicle":
            lines.append(
                f'<vehicle id="{item["id"]}" type="{item["kind"]}" route="{item["direction"]}" '
                f'depart="{item["depart"]:.2f}" departSpeed="max"/>'
            )
        else:
            edges = "n_j j_s" if item["direction"] == "south" else "s_j j_n"
            lines.append(
                f'<person id="{item["id"]}" depart="{item["depart"]:.2f}">'
                f'<walk edges="{edges}" speed="{item["speed_mps"]:.2f}"/>'
                '</person>'
            )
    lines.append("</routes>")
    route = work / f"traffic_seed_{seed}.rou.xml"
    route.write_text("\n".join(lines), encoding="utf-8")
    return route


def summarize_rows(rows: list[dict]) -> tuple[dict, dict]:
    summary: dict[str, float | None] = {}
    stats: dict[str, dict[str, float | None]] = {}
    for key in METRIC_KEYS:
        vals = [float(r[key]) for r in rows if r.get(key) is not None]
        if not vals:
            summary[key] = None
            stats[key] = {"mean": None, "sd": None, "min": None, "max": None}
            continue
        summary[key] = round(mean(vals), 2)
        stats[key] = {
            "mean": round(mean(vals), 2),
            "sd": round(stdev(vals), 2) if len(vals) >= 2 else 0.0,
            "min": round(min(vals), 2),
            "max": round(max(vals), 2),
        }
    return summary, stats


def placement_failure_reasons(
    candidate: dict, baseline: dict, target_speed_kmh: float, required_decel_mps2: float
) -> list[str]:
    """Explain each failed prototype gate; not a road-design approval rule."""
    failures = []
    if candidate["crossing_speed_p85_kmh"] is None or candidate["crossing_speed_p85_kmh"] > target_speed_kmh + 5:
        failures.append("p85 exceeds target + 5 km/h")
    if candidate["hard_braking_vehicles"] > 2:
        failures.append("more than 2 abrupt-braking vehicles per run")
    if required_decel_mps2 > 2:
        failures.append("required deceleration exceeds 2 m/s²")
    if candidate["pedestrian_encounter_pairs"] > baseline["pedestrian_encounter_pairs"]:
        failures.append("pedestrian near-encounters exceed matched baseline")
    if candidate["high_speed_pedestrian_pairs"] > baseline["high_speed_pedestrian_pairs"]:
        failures.append("high-speed pedestrian near-encounters exceed matched baseline")
    return failures


def run_one(
    treatment: str,
    seed: int,
    net: Path,
    route: Path,
    demand: list[dict],
    approach_speed_kmh: float,
    target_speed_kmh: float,
    inner_zone_m: float,
    advisory_start_m: float,
    compliance: float,
    pedestrians: list[dict] | None = None,
) -> dict:
    v_app = kmh_to_mps(approach_speed_kmh)
    v_tgt = kmh_to_mps(target_speed_kmh)
    hold_dist_m = max(10.0, min(20.0, inner_zone_m * 0.45))
    comply_map = {v["id"]: (v["comply_roll"] < compliance) for v in demand}

    label = f"{treatment}_{seed}_{int(round(compliance * 100))}"
    traci.start(
        [
            binary("sumo"),
            "-n", str(net),
            "-r", str(route),
            "--seed", str(seed),
            "--step-length", "0.5",
            "--no-warnings", "true",
            "--no-step-log", "true",
            "--collision.action", "warn",
            "--time-to-teleport", "-1",
        ],
        label=label,
    )
    speeds: list[float] = []
    upstream_speeds: list[float] = []
    upstream_seen: set[str] = set()
    hard_brakes: set[tuple[str, str]] = set()
    ttc_events: set[str] = set()
    headway_events: set[str] = set()
    crossed: set[str] = set()
    released_speed: set[str] = set()
    veh_entry_speed: dict[str, float] = {}
    late_sight_m = 25.0
    pedestrian_ids = {person["id"] for person in (pedestrians or [])}
    pedestrians_crossing: set[str] = set()
    encounter_pairs: set[tuple[str, str]] = set()
    high_speed_pairs: set[tuple[str, str]] = set()
    pedestrian_wait_max: dict[str, float] = {}

    try:
        # Read actual compiled SUMO lane lengths so distance-to-crossing is exact
        edge_len = {
            e: traci.lane.getLength(f"{e}_0")
            for e in ("w_a", "a_b", "b_j", "e_d", "d_c", "c_j")
        }
        # Remaining distance from end of each edge to crossing node j
        offset_to_j = {
            "w_a": edge_len["a_b"] + edge_len["b_j"],
            "a_b": edge_len["b_j"],
            "b_j": 0.0,
            "e_d": edge_len["d_c"] + edge_len["c_j"],
            "d_c": edge_len["c_j"],
            "c_j": 0.0,
        }

        step = 0
        while traci.simulation.getMinExpectedNumber() > 0 and step < 1200:
            traci.simulationStep()
            step += 1
            people_in_crossing = []
            for pid in traci.person.getIDList():
                if pid not in pedestrian_ids:
                    continue
                pedestrian_wait_max[pid] = max(
                    pedestrian_wait_max.get(pid, 0.0), traci.person.getWaitingTime(pid)
                )
                # SUMO normalizes network coordinates; the explicit crossing
                # edge ID is more reliable than absolute x/y coordinates.
                if traci.person.getRoadID(pid).startswith(":j_c"):
                    pedestrians_crossing.add(pid)
                    people_in_crossing.append(pid)
            for vid in traci.vehicle.getIDList():
                edge = traci.vehicle.getRoadID(vid)
                kind = traci.vehicle.getTypeID(vid)
                speed = traci.vehicle.getSpeed(vid)
                position = traci.vehicle.getLanePosition(vid)

                if edge in offset_to_j:
                    dist_to_j = max(0.0, offset_to_j[edge] + (edge_len[edge] - position))
                    if speed > 0.5 and dist_to_j / speed <= 2.0:
                        for pid in people_in_crossing:
                            pair = (vid, pid)
                            encounter_pairs.add(pair)
                            if speed * 3.6 > 30.0:
                                high_speed_pairs.add(pair)

                    # Upstream measurement (~115 m before crossing)
                    if dist_to_j <= 115.0 and vid not in upstream_seen:
                        upstream_speeds.append(speed * 3.6)
                        upstream_seen.add(vid)

                    # Crossing-zone measurement (~25 m before crossing node j)
                    if edge in ("b_j", "c_j") and position >= max(5.0, edge_len[edge] - 25.0) and vid not in crossed:
                        speeds.append(speed * 3.6)
                        crossed.add(vid)

                    # Abrupt braking monitored across ALL approach edges
                    if traci.vehicle.getAcceleration(vid) < HARD_BRAKE_THRESHOLD_MPS2:
                        hard_brakes.add((vid, kind))

                    # Per-vehicle compliance control using continuous vehicle-matched entry speed
                    # (avoids artificial 0.5 s step-clamp braking when fast speedFactor vehicles enter)
                    if treatment == "gradual_slowdown" and comply_map.get(vid, True):
                        if dist_to_j <= advisory_start_m and vid not in veh_entry_speed:
                            veh_entry_speed[vid] = max(v_tgt, speed)
                        v_start = veh_entry_speed.get(vid, max(v_app, speed))
                        target = compute_advisory_target_mps(
                            dist_to_j, v_start, v_tgt, advisory_start_m, hold_dist_m
                        )
                        if dist_to_j <= advisory_start_m:
                            traci.vehicle.setSpeed(vid, target)
                    elif treatment == "late_slowdown" and comply_map.get(vid, True):
                        if dist_to_j <= inner_zone_m + late_sight_m:
                            if vid not in veh_entry_speed:
                                veh_entry_speed[vid] = max(v_tgt, speed)
                            target = compute_advisory_target_mps(
                                dist_to_j,
                                veh_entry_speed[vid],
                                v_tgt,
                                inner_zone_m + late_sight_m,
                                inner_zone_m,
                            )
                            traci.vehicle.setSpeed(vid, target)

                    # Proximity proxies measured cleanly on approach
                    leader = traci.vehicle.getLeader(vid, 50)
                    if leader:
                        lead_id, gap = leader
                        if gap > 0.0:
                            closing = speed - traci.vehicle.getSpeed(lead_id)
                            if closing > 0.1 and (gap / closing) < TTC_THRESHOLD_S:
                                ttc_events.add(vid)
                            if speed > 1.0 and (gap / speed) < HEADWAY_THRESHOLD_S:
                                headway_events.add(vid)
                elif edge in ("j_c", "c_d", "d_e", "j_b", "b_a", "a_w") and vid not in released_speed:
                    # Release TraCI speed override after clearing crossing
                    if treatment in ("gradual_slowdown", "late_slowdown"):
                        traci.vehicle.setSpeed(vid, -1)
                    released_speed.add(vid)

        return {
            "seed": seed,
            "compliance": compliance,
            "crossing_speed_mean_kmh": round(mean(speeds), 2) if speeds else None,
            "upstream_speed_mean_kmh": round(mean(upstream_speeds), 2) if upstream_speeds else None,
            "crossing_speed_p85_kmh": round(percentile(speeds, 85), 2) if speeds else None,
            "vehicles_measured": len(speeds),
            "hard_braking_vehicles": len(hard_brakes),
            "hard_braking_motorcycles": sum(kind == "motorcycle" for _, kind in hard_brakes),
            "ttc_under_2s_vehicles": len(ttc_events),
            "short_headway_under_2s_vehicles": len(headway_events),
            "pedestrians_generated": len(pedestrian_ids),
            "pedestrians_observed_crossing": len(pedestrians_crossing),
            "pedestrian_encounter_pairs": len(encounter_pairs),
            "high_speed_pedestrian_pairs": len(high_speed_pairs),
            "pedestrian_wait_mean_s": round(mean(pedestrian_wait_max.values()), 2)
            if pedestrian_wait_max else 0.0,
        }
    finally:
        traci.close()


def validate_config(
    seeds: int,
    approach_speed_kmh: float,
    target_speed_kmh: float,
    inner_zone_m: float,
    advisory_start_m: float,
    approach_length_m: float,
    traffic_rate_vps: float,
    motorcycle_share: float,
    car_share: float,
    truck_share: float,
    compliance: float,
    sweep_seeds: int,
    pedestrians_per_hour: float = 120.0,
    placement_seeds: int = 10,
) -> None:
    """Validate CLI parameters with explicit engineering bounds and clear errors."""
    if seeds < 1:
        raise ValueError(f"--seeds must be >= 1; got {seeds}.")
    if sweep_seeds < 1:
        raise ValueError(f"--sweep-seeds must be >= 1; got {sweep_seeds}.")
    if placement_seeds < 1:
        raise ValueError(f"--placement-seeds must be >= 1; got {placement_seeds}.")
    if not (0.0 <= pedestrians_per_hour <= 600.0):
        raise ValueError(f"--pedestrians-per-hour must be 0–600; got {pedestrians_per_hour}.")
    if not (20.0 <= approach_speed_kmh <= 140.0):
        raise ValueError(f"--approach-speed-kmh must be 20–140; got {approach_speed_kmh}.")
    if not (10.0 <= target_speed_kmh < approach_speed_kmh):
        raise ValueError(
            f"--target-speed-kmh ({target_speed_kmh}) must be >= 10 and < approach speed ({approach_speed_kmh})."
        )
    if inner_zone_m <= 10.0 or inner_zone_m >= approach_length_m - 40.0:
        raise ValueError(
            f"--inner-zone-m ({inner_zone_m}) must be between 10 and {approach_length_m - 40.0}."
        )
    if advisory_start_m <= inner_zone_m + 10.0 or advisory_start_m >= approach_length_m - 10.0:
        raise ValueError(
            f"--advisory-start-m ({advisory_start_m}) must be > inner_zone + 10 and < approach_length - 10."
        )
    if not (0.01 <= traffic_rate_vps <= 2.0):
        raise ValueError(f"--traffic-rate must be 0.01–2.0 veh/s; got {traffic_rate_vps}.")
    for label, share in (("motorcycle", motorcycle_share), ("car", car_share), ("truck", truck_share)):
        if not (0.0 <= share <= 1.0):
            raise ValueError(f"--{label}-share must be 0–1; got {share}.")
    share_sum = motorcycle_share + car_share + truck_share
    if not math.isclose(share_sum, 1.0, abs_tol=1e-2):
        raise ValueError(f"Vehicle shares must sum to 1.0 (±0.01); got {share_sum:.4f}.")
    if not (0.0 <= compliance <= 1.0):
        raise ValueError(f"--compliance must be 0–1; got {compliance}.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Village Speed Lab — Eclipse SUMO experiment")
    parser.add_argument("--seeds", type=int, default=10)
    parser.add_argument("--approach-speed-kmh", type=float, default=80.0)
    parser.add_argument("--target-speed-kmh", type=float, default=30.0)
    parser.add_argument("--inner-zone-m", type=float, default=45.0)
    parser.add_argument("--advisory-start-m", type=float, default=160.0)
    parser.add_argument("--approach-length-m", type=float, default=400.0)
    parser.add_argument("--traffic-rate", type=float, default=0.28, help="Arrival rate veh/s (two-way)")
    parser.add_argument("--motorcycle-share", type=float, default=0.42)
    parser.add_argument("--car-share", type=float, default=0.45)
    parser.add_argument("--truck-share", type=float, default=0.13)
    parser.add_argument("--compliance", type=float, default=0.5)
    parser.add_argument("--pedestrians-per-hour", type=float, default=120.0)
    parser.add_argument(
        "--compliance-sweep",
        type=str,
        default="0.25,0.5,0.75,1.0",
        help="Comma-separated compliance levels for sensitivity block (empty to skip)",
    )
    parser.add_argument("--sweep-seeds", type=int, default=5)
    parser.add_argument("--placement-seeds", type=int, default=10)
    parser.add_argument("--candidate-distances", type=str, default="100,160,260,320")
    parser.add_argument("--sign-cost-inr", type=float, default=5000.0)
    parser.add_argument("--survey-cost-per-100m-inr", type=float, default=1000.0)
    parser.add_argument("--output", type=Path, default=SITE / "results.json")
    args = parser.parse_args()

    validate_config(
        seeds=args.seeds,
        approach_speed_kmh=args.approach_speed_kmh,
        target_speed_kmh=args.target_speed_kmh,
        inner_zone_m=args.inner_zone_m,
        advisory_start_m=args.advisory_start_m,
        approach_length_m=args.approach_length_m,
        traffic_rate_vps=args.traffic_rate,
        motorcycle_share=args.motorcycle_share,
        car_share=args.car_share,
        truck_share=args.truck_share,
        compliance=args.compliance,
        sweep_seeds=args.sweep_seeds,
        pedestrians_per_hour=args.pedestrians_per_hour,
        placement_seeds=args.placement_seeds,
    )
    if args.sign_cost_inr < 0 or args.survey_cost_per_100m_inr < 0:
        raise ValueError("Cost allowances must be non-negative.")
    candidate_distances = sorted({float(x.strip()) for x in args.candidate_distances.split(",") if x.strip()})
    for distance in candidate_distances:
        if not args.inner_zone_m + 10 < distance < args.approach_length_m - 10:
            raise ValueError(f"Candidate distance {distance} m is outside the modelled approach.")
    sweep_levels = [float(x.strip()) for x in args.compliance_sweep.split(",") if x.strip()]
    for comp in sweep_levels:
        if not (0.0 <= comp <= 1.0):
            raise ValueError(f"--compliance-sweep value must be 0–1; got {comp}.")

    BUILD.mkdir(parents=True, exist_ok=True)
    nets = {
        name: build_network(
            name,
            args.approach_length_m,
            args.advisory_start_m,
            args.inner_zone_m,
            args.approach_speed_kmh,
            args.target_speed_kmh,
            BUILD,
        )
        for name in TREATMENTS
    }

    demands = {
        seed: generate_demand(
            seed,
            args.traffic_rate,
            args.motorcycle_share,
            args.car_share,
            args.truck_share,
        )
        for seed in range(1, args.seeds + 1)
    }
    pedestrians = {
        seed: generate_pedestrian_demand(seed, args.pedestrians_per_hour / 3600.0)
        for seed in range(1, args.seeds + 1)
    }
    routes = {seed: write_routes(seed, demands[seed], pedestrians[seed], BUILD) for seed in range(1, args.seeds + 1)}

    raw = {
        name: [
            run_one(
                name,
                seed,
                nets[name],
                routes[seed],
                demands[seed],
                args.approach_speed_kmh,
                args.target_speed_kmh,
                args.inner_zone_m,
                args.advisory_start_m,
                args.compliance,
                pedestrians[seed],
            )
            for seed in range(1, args.seeds + 1)
        ]
        for name in TREATMENTS
    }

    summary = {}
    stats = {}
    for name, rows in raw.items():
        summary[name], stats[name] = summarize_rows(rows)

    # Optional compliance sensitivity sweep (reuses baseline & matching compliance runs)
    compliance_sensitivity = {}
    n_sweep = min(args.sweep_seeds, args.seeds)
    for comp in sweep_levels:
        key = str(comp)
        if abs(comp - args.compliance) < 1e-6:
            c_runs = {name: raw[name][:n_sweep] for name in TREATMENTS}
        else:
            c_runs = {
                "baseline": raw["baseline"][:n_sweep],
                "late_slowdown": [
                    run_one(
                        "late_slowdown",
                        seed,
                        nets["late_slowdown"],
                        routes[seed],
                        demands[seed],
                        args.approach_speed_kmh,
                        args.target_speed_kmh,
                        args.inner_zone_m,
                        args.advisory_start_m,
                        comp,
                        pedestrians[seed],
                    )
                    for seed in range(1, n_sweep + 1)
                ],
                "gradual_slowdown": [
                    run_one(
                        "gradual_slowdown",
                        seed,
                        nets["gradual_slowdown"],
                        routes[seed],
                        demands[seed],
                        args.approach_speed_kmh,
                        args.target_speed_kmh,
                        args.inner_zone_m,
                        args.advisory_start_m,
                        comp,
                        pedestrians[seed],
                    )
                    for seed in range(1, n_sweep + 1)
                ],
            }
        c_summary = {}
        c_stats = {}
        for name, rows in c_runs.items():
            c_summary[name], c_stats[name] = summarize_rows(rows)
        compliance_sensitivity[key] = {
            "compliance": comp,
            "seeds": n_sweep,
            "summary": c_summary,
            "stats": c_stats,
            "runs": c_runs,
        }

    placement_rows = []
    n_placement = min(args.placement_seeds, args.seeds)
    baseline_for_placement, _ = summarize_rows(raw["baseline"][:n_placement])
    for distance in candidate_distances:
        if math.isclose(distance, args.advisory_start_m):
            candidate_runs = raw["gradual_slowdown"][:n_placement]
        else:
            candidate_net = build_network(
                f"advisory_{int(distance)}", args.approach_length_m, distance,
                args.inner_zone_m, args.approach_speed_kmh, args.target_speed_kmh, BUILD,
            )
            candidate_runs = [
                run_one(
                    "gradual_slowdown", seed, candidate_net, routes[seed], demands[seed],
                    args.approach_speed_kmh, args.target_speed_kmh,
                    args.inner_zone_m, distance, args.compliance, pedestrians[seed],
                )
                for seed in range(1, n_placement + 1)
            ]
        candidate_summary, candidate_stats = summarize_rows(candidate_runs)
        v_app = kmh_to_mps(args.approach_speed_kmh)
        v_tgt = kmh_to_mps(args.target_speed_kmh)
        hold_dist = max(10.0, min(20.0, args.inner_zone_m * 0.45))
        required_decel = round((v_app * v_app - v_tgt * v_tgt) / (2 * (distance - hold_dist)), 2)
        failures = placement_failure_reasons(
            candidate_summary, baseline_for_placement, args.target_speed_kmh, required_decel
        )
        passes = not failures
        placement_rows.append({
            "advisory_start_m": distance,
            "seeds": n_placement,
            "required_decel_mps2": required_decel,
            "scenario_cost_inr": round(args.sign_cost_inr + args.survey_cost_per_100m_inr * distance / 100),
            "passes_prototype_screen": passes,
            "failure_reasons": failures,
            "summary": candidate_summary,
            "stats": candidate_stats,
            "runs": candidate_runs,
        })
    passing = [row for row in placement_rows if row["passes_prototype_screen"]]
    chosen = min(passing, key=lambda row: row["scenario_cost_inr"]) if passing else None

    payload = {
        "metadata": {
            "engine": "eclipse_sumo",
            "sumo_version": sumo_version().replace("Eclipse SUMO sumo ", "").replace("Eclipse SUMO ", ""),
            "generated_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "disclaimer": "Synthetic scenario proxies only. Not measured crash reduction or real-world effectiveness.",
            "audit_fixes": [
                "Exact km/h to m/s conversion (speed / 3.6)",
                "Continuous distance-to-crossing from compiled SUMO lane lengths",
                "Vehicle-matched entry speed prevents artificial 0.5 s step-clamp braking",
                "Per-vehicle compliance applied via TraCI so 0% compliance equals baseline for both treatments",
                "Abrupt braking (< -3.0 m/s^2) monitored across entire approach including outer edges",
                "Separated TTC < 2.0 s from time headway < 2.0 s",
                "Linear-interpolation 85th percentile (R type 7)",
                "Identical seeded pedestrian trips across treatments and placement candidates",
                "Explicit pedestrian crossings at the village intersection",
            ],
            "parameters": {
                "approach_speed_kmh": args.approach_speed_kmh,
                "target_speed_kmh": args.target_speed_kmh,
                "inner_zone_m": args.inner_zone_m,
                "advisory_start_m": args.advisory_start_m,
                "approach_length_m": args.approach_length_m,
                "traffic_rate_vps": args.traffic_rate,
                "motorcycle_share": args.motorcycle_share,
                "car_share": args.car_share,
                "truck_share": args.truck_share,
                "compliance": args.compliance,
                "pedestrians_per_hour": args.pedestrians_per_hour,
            },
        },
        "seeds": args.seeds,
        "summary": summary,
        "stats": stats,
        "runs": raw,
        "compliance_sensitivity": compliance_sensitivity,
        "placement_sweep": {
            "compliance": args.compliance,
            "pedestrians_per_hour": args.pedestrians_per_hour,
            "baseline_summary": baseline_for_placement,
            "candidates": placement_rows,
            "screening_candidate_m": chosen["advisory_start_m"] if chosen else None,
            "cost_assumptions_inr": {
                "installed_sign": args.sign_cost_inr,
                "survey_per_100m": args.survey_cost_per_100m_inr,
            },
            "caveat": "Synthetic SUMO pedestrian crossing and near-encounter proxies; no injury model or site approval.",
        },
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
