"""Derive a small, auditable baseline benchmark from the CC BY 4.0 Chennai trajectories.

Usage: python scripts/build_chennai_observed.py part1.xlsx docs/chennai-observed.json
Source: https://zenodo.org/records/18341896 (Part 1, 2:45-3:00 PM).
The source workbook is deliberately not redistributed in this repository.
"""

import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

from openpyxl import load_workbook

SOURCE = "https://zenodo.org/records/18341896"
UPSTREAM_M = 60.0
DOWNSTREAM_M = 155.0
CLASSES = {1: "motorcycle", 2: "car", 4: "truck"}


def percentile(values, fraction):
    ordered = sorted(values)
    position = (len(ordered) - 1) * fraction
    low = math.floor(position)
    return ordered[low] + (ordered[min(low + 1, len(ordered) - 1)] - ordered[low]) * (position - low)


def metrics(values):
    return {"n": len(values), "meanKmh": round(sum(values) / len(values), 2),
            "p85Kmh": round(percentile(values, 0.85), 2)}


def speed_at(samples, target):
    for first, second in zip(samples, samples[1:], strict=False):
        t1, x1, v1, flag1 = first
        t2, x2, v2, flag2 = second
        if flag1 == flag2 == 0 and x1 <= target <= x2 and x2 > x1 and 0 < t2 - t1 <= 1:
            fraction = (target - x1) / (x2 - x1)
            return (v1 + fraction * (v2 - v1)) * 3.6
    return None


def main(source: Path, destination: Path) -> None:
    if not source.exists():
        raise FileNotFoundError(f"Chennai source workbook not found: {source}")
    sheet = load_workbook(source, read_only=True, data_only=True).active
    vehicles = defaultdict(list)
    types = {}
    source_rows = 0
    for row in sheet.iter_rows(min_row=2, values_only=True):
        vehicle_id, vehicle_type, time_s, _, _, x_m, speed_mps, _, _, _, _, flag = row
        if not isinstance(vehicle_id, int) or not all(isinstance(v, int | float) for v in (time_s, x_m, speed_mps)):
            continue
        source_rows += 1
        types[vehicle_id] = vehicle_type
        vehicles[vehicle_id].append((time_s, x_m, speed_mps, flag))

    paired = []
    excluded_classes = Counter()
    for vehicle_id, samples in vehicles.items():
        kind = CLASSES.get(types[vehicle_id])
        if kind is None:
            excluded_classes[str(types[vehicle_id])] += 1
            continue
        samples.sort()
        upstream = speed_at(samples, UPSTREAM_M)
        downstream = speed_at(samples, DOWNSTREAM_M)
        if upstream is not None and downstream is not None:
            paired.append((vehicle_id, kind, upstream, downstream))

    if len(paired) < 100:
        raise ValueError("Too few vehicles with two valid speed measurements")
    train = [r for r in paired if r[0] % 5 != 0]
    holdout = [r for r in paired if r[0] % 5 == 0]
    if len(holdout) < 30:
        raise ValueError("Too few holdout vehicles")

    output = {
        "source": SOURCE,
        "sourceFile": "Reconstructed Chennai Trajectory Data Part 1 2.45-3.00 PM (updated).xlsx",
        "sourceLicense": "CC BY 4.0",
        "credit": "Md Shafiul Azam, Reconstructed Chennai vehicle trajectory data, Zenodo DOI 10.5281/zenodo.18341896",
        "road": "Six-lane divided urban arterial, Chennai, India; not a village crossing",
        "period": "13 February 2014, 2:45-3:00 PM",
        "method": "One linearly interpolated speed per vehicle at 60 m and 155 m (95 m apart); only unadjusted Flag=0 endpoints, at most 1 s apart. Types 1 motorcycle, 2 car, 4 truck. Vehicle ID modulo 5 selects untouched holdout vehicles.",
        "sourceRows": source_rows,
        "sourceVehicles": len(vehicles),
        "pairedVehicles": len(paired),
        "excludedClassesVehicleCounts": dict(excluded_classes),
        "train": {
            "n": len(train),
            "classCounts": dict(Counter(r[1] for r in train)),
            "upstream": metrics([r[2] for r in train]),
        },
        "holdout": {
            "n": len(holdout),
            "classCounts": dict(Counter(r[1] for r in holdout)),
            "upstream": metrics([r[2] for r in holdout]),
            "downstream": metrics([r[3] for r in holdout]),
            "speedChangeMeanKmh": round(sum(r[3] - r[2] for r in holdout) / len(holdout), 2),
        },
    }
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {destination}: {len(train)} train and {len(holdout)} holdout vehicles")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Usage: python scripts/build_chennai_observed.py input.xlsx output.json")
    main(Path(sys.argv[1]), Path(sys.argv[2]))
