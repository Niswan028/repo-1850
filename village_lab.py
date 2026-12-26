"""Reproducible rural village speed-treatment experiment using Eclipse SUMO."""
from __future__ import annotations

import argparse
import json
import random
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from statistics import mean

import traci

ROOT = Path(__file__).resolve().parent
BUILD = Path(tempfile.gettempdir()) / "village_speed_lab_build"
SITE = ROOT / "docs"
TREATMENTS = {
    "baseline": {"outer": 22.22, "middle": 22.22, "inner": 22.22},
    "late_slowdown": {"outer": 22.22, "middle": 22.22, "inner": 8.33},
    "gradual_slowdown": {"outer": 22.22, "middle": 22.22, "inner": 8.33},
}
POINTS = [("w", -400, 0), ("a", -160, 0), ("b", -45, 0),
          ("j", 0, 0), ("c", 45, 0), ("d", 160, 0), ("e", 400, 0),
          ("n", 0, 50), ("s", 0, -50)]


def binary(name: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    if sys.platform == "win32":
        candidate = Path.home() / "AppData" / "Roaming" / "Python" / f"Python{sys.version_info.major}{sys.version_info.minor}" / "Scripts" / f"{name}.exe"
        if candidate.exists():
            return str(candidate)
    raise RuntimeError(f"{name} not found. Install SUMO and put its bin directory on PATH.")


def build_network(treatment: str) -> Path:
    work = BUILD
    nodes = '<nodes>\n' + ''.join(f'<node id="{i}" x="{x}" y="{y}" type="priority"/>\n' for i, x, y in POINTS) + '</nodes>\n'
    (work / f"{treatment}.nod.xml").write_text(nodes, encoding="utf-8")
    p = TREATMENTS[treatment]
    spans = [("w", "a", "outer"), ("a", "b", "middle"), ("b", "j", "inner"),
             ("j", "c", "inner"), ("c", "d", "middle"), ("d", "e", "outer")]
    edges = ['<edges>']
    for start, end, zone in spans:
        for src, dst in [(start, end), (end, start)]:
            edges.append(f'<edge id="{src}_{dst}" from="{src}" to="{dst}" numLanes="1" speed="{p[zone]}" priority="2"/>')
    for src, dst in [("n", "j"), ("j", "n"), ("s", "j"), ("j", "s")]:
        edges.append(f'<edge id="{src}_{dst}" from="{src}" to="{dst}" numLanes="1" speed="1.5" priority="1" allow="pedestrian"/>')
    edges.append('</edges>')
    (work / f"{treatment}.edg.xml").write_text('\n'.join(edges), encoding="utf-8")
    net = work / f"{treatment}.net.xml"
    cmd = [binary("netconvert"), "--node-files", str(work / f"{treatment}.nod.xml"),
           "--edge-files", str(work / f"{treatment}.edg.xml"), "--output-file", str(net),
           "--no-turnarounds", "true", "--crossings.guess", "true", "--sidewalks.guess", "true"]
    subprocess.run(cmd, check=True, capture_output=True, text=True)
    return net


def write_routes(seed: int, work: Path) -> Path:
    rng = random.Random(seed)
    vehicles = []
    time = 0.0
    index = 0
    while time < 210:
        time += rng.expovariate(0.28)
        kind = rng.choices(["motorcycle", "car", "truck"], [0.42, 0.45, 0.13])[0]
        direction = rng.choice(["east", "west"])
        vehicles.append((time, f"v{index}", kind, direction))
        index += 1
    lines = ['<routes>',
             '<vType id="motorcycle" vClass="motorcycle" length="2.1" width="0.8" accel="2.6" decel="4.5" sigma="0.35" speedFactor="1.08"/>',
             '<vType id="car" vClass="passenger" length="4.5" accel="2.3" decel="4.5" sigma="0.30" speedFactor="1.05"/>',
             '<vType id="truck" vClass="truck" length="9" accel="1.2" decel="3.5" sigma="0.25" speedFactor="0.95"/>',
             '<route id="east" edges="w_a a_b b_j j_c c_d d_e"/>',
             '<route id="west" edges="e_d d_c c_j j_b b_a a_w"/>']
    for depart, vid, kind, direction in vehicles:
        lines.append(f'<vehicle id="{vid}" type="{kind}" route="{direction}" depart="{depart:.2f}" departSpeed="max"/>')
    lines.append('</routes>')
    route = work / f"traffic_seed_{seed}.rou.xml"
    route.write_text('\n'.join(lines), encoding="utf-8")
    return route


def run_one(treatment: str, seed: int, net: Path) -> dict:
    route = write_routes(seed, BUILD)
    traci.start([binary("sumo"), "-n", str(net), "-r", str(route),
                 "--seed", str(seed), "--step-length", "0.5", "--no-warnings", "true", "--no-step-log", "true",
                 "--collision.action", "warn", "--time-to-teleport", "-1"], label=f"{treatment}_{seed}")
    speeds = []
    upstream_speeds = []
    upstream_seen = set()
    hard_brakes = set()
    close_calls = set()
    crossed = set()
    try:
        step = 0
        while traci.simulation.getMinExpectedNumber() > 0 and step < 1000:
            traci.simulationStep()
            step += 1
            for vid in traci.vehicle.getIDList():
                edge = traci.vehicle.getRoadID(vid)
                kind = traci.vehicle.getTypeID(vid)
                speed = traci.vehicle.getSpeed(vid)
                position = traci.vehicle.getLanePosition(vid)
                lane_length = traci.lane.getLength(traci.vehicle.getLaneID(vid))
                if edge in ("a_b", "d_c") and position >= 30 and vid not in upstream_seen:
                    upstream_speeds.append(speed * 3.6)
                    upstream_seen.add(vid)
                if edge in ("b_j", "c_j") and traci.vehicle.getLanePosition(vid) >= 15 and vid not in crossed:
                    speeds.append(speed * 3.6)
                    crossed.add(vid)
                if edge in ("a_b", "b_j", "d_c", "c_j") and traci.vehicle.getAcceleration(vid) < -3.0:
                    hard_brakes.add((vid, kind))
                if treatment == "gradual_slowdown":
                    offset = {"w_a": 115, "a_b": 0, "b_j": 0,
                              "e_d": 115, "d_c": 0, "c_j": 0}.get(edge)
                    if offset is not None:
                        distance = offset + lane_length - position
                        target = min(22.22, (8.33**2 + 2 * 1.3 * max(0, distance)) ** 0.5)
                        traci.vehicle.setSpeed(vid, target)
                leader = traci.vehicle.getLeader(vid, 50)
                if leader:
                    lead_id, gap = leader
                    closing = speed - traci.vehicle.getSpeed(lead_id)
                    if closing > 0.1 and gap / closing < 2.0:
                        close_calls.add(vid)
        return {"seed": seed, "crossing_speed_mean_kmh": round(mean(speeds), 2) if speeds else None,
                "upstream_speed_mean_kmh": round(mean(upstream_speeds), 2) if upstream_speeds else None,
                "crossing_speed_p85_kmh": round(sorted(speeds)[int(0.85 * (len(speeds)-1))], 2) if speeds else None,
                "vehicles_measured": len(speeds), "hard_braking_vehicles": len(hard_brakes),
                "hard_braking_motorcycles": sum(kind == "motorcycle" for _, kind in hard_brakes),
                "short_headway_vehicles": len(close_calls)}
    finally:
        traci.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seeds", type=int, default=10)
    parser.add_argument("--output", type=Path, default=SITE / "results.json")
    args = parser.parse_args()
    BUILD.mkdir(exist_ok=True)
    nets = {name: build_network(name) for name in TREATMENTS}
    raw = {name: [run_one(name, seed, nets[name]) for seed in range(1, args.seeds + 1)] for name in TREATMENTS}
    summary = {}
    for name, rows in raw.items():
        summary[name] = {key: round(mean([r[key] for r in rows if r[key] is not None]), 2)
                         for key in ("upstream_speed_mean_kmh", "crossing_speed_mean_kmh", "crossing_speed_p85_kmh", "vehicles_measured", "hard_braking_vehicles", "hard_braking_motorcycles", "short_headway_vehicles")}
    SITE.mkdir(exist_ok=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({"seeds": args.seeds, "summary": summary, "runs": raw}, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
