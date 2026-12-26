"""Record real 1080p screen captures & telemetry from the live Village Speed Lab site.

Captures razor-sharp PNG/JPEG frames directly from https://niswan028.github.io/repo-1850/
along with exact DOM bounding boxes (controls, buttons, canvas, KPI cards, charts)
so build_video.py can apply smooth zooms, split-screen comparisons, and cursor clicks.

For the My Site Data demo shot, generates a visibly labeled SYNTHETIC sample CSV
(`SAMPLE_DATA_NOT_REAL_SURVEY.csv`) — never presented as a real field survey.
"""
from __future__ import annotations

import json
import math
import random
from pathlib import Path

from playwright.sync_api import sync_playwright

DIR = Path(__file__).resolve().parent
ASSETS = DIR / "assets" / "captures"
URL = "https://niswan028.github.io/repo-1850/"
VIEWPORT = {"width": 1920, "height": 1080}


def write_sample_csv(path: Path) -> Path:
    """Create a clearly synthetic sample CSV matching survey-template.csv format."""
    rng = random.Random(2027)
    rows = ["location,vehicle_class,speed_kmh"]
    # 120 approach + 120 crossing synthetic rows (for demoing the import workflow ONLY)
    for loc, base_m, base_c, base_t in [("approach", 64.0, 68.0, 56.0), ("crossing", 61.0, 65.0, 54.0)]:
        for _ in range(120):
            cls = rng.choices(["motorcycle", "car", "truck"], [0.55, 0.35, 0.10])[0]
            mu = base_m if cls == "motorcycle" else base_c if cls == "car" else base_t
            spd = max(25.0, min(105.0, rng.gauss(mu, 7.5)))
            rows.append(f"{loc},{cls},{spd:.1f}")
    path.write_text("\n".join(rows) + "\n", encoding="utf-8")
    return path


def box_of(page, selector: str) -> dict | None:
    el = page.locator(selector).first
    if el.count() == 0:
        return None
    bb = el.bounding_box()
    return {k: round(v, 1) for k, v in bb.items()} if bb else None


def capture_sequence(page, folder: Path, count: int, interval_ms: int = 120) -> list[str]:
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    for i in range(count):
        out = folder / f"f_{i:03d}.jpg"
        page.screenshot(path=str(out), type="jpeg", quality=93)
        paths.append(str(out.relative_to(DIR)))
        if i < count - 1:
            page.wait_for_timeout(interval_ms)
    return paths


def set_range(page, selector: str, value: str) -> None:
    page.evaluate(
        """([sel, val]) => {
            const el = document.querySelector(sel);
            el.value = String(val);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
        }""",
        [selector, value],
    )


def main() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    sample_csv = write_sample_csv(DIR / "assets" / "SAMPLE_DATA_NOT_REAL_SURVEY.csv")
    manifest: dict = {"url": URL, "viewport": VIEWPORT, "shots": {}, "boxes": {}}

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport=VIEWPORT, device_scale_factor=1)
        page = context.new_page()

        print("Loading live site:", URL)
        page.goto(URL, wait_until="networkidle", timeout=60_000)
        page.wait_for_timeout(1200)  # Let animation + fetch(results.json/chennai) settle

        # Hide sticky header margin jump visually when jumping cleanly
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(400)

        # ---- SHOT 1: Live 3-treatment product (default Sample Village: 80->30, 160m, 80% comp) ----
        print("Capturing Shot 1: live working product (animation frames)...")
        manifest["boxes"]["default_canvas"] = box_of(page, "#roadCanvas")
        manifest["boxes"]["default_kpis"] = box_of(page, ".kpi-compare")
        manifest["boxes"]["default_controls"] = box_of(page, ".controls-panel")
        manifest["boxes"]["advisory_slider"] = box_of(page, "#advisoryStart")
        manifest["boxes"]["compliance_slider"] = box_of(page, "#complianceRate")
        manifest["boxes"]["run_btn"] = box_of(page, "#runBtn")
        manifest["shots"]["live_default"] = capture_sequence(page, ASSETS / "live_default", count=42, interval_ms=110)

        # ---- SHOT 2: Interactive 75m + 100% compliance ----
        print("Capturing Shot 2: interactive 75 m / 100% compliance...")
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        # Pre-click state
        set_range(page, "#complianceRate", "100")
        page.wait_for_timeout(120)
        page.screenshot(path=str(ASSETS / "ctrl_comp100.jpg"), type="jpeg", quality=93)
        set_range(page, "#advisoryStart", "75")
        page.wait_for_timeout(150)
        manifest["boxes"]["decel_badge"] = box_of(page, "#decelBadge")
        page.screenshot(path=str(ASSETS / "ctrl_75m_before_run.jpg"), type="jpeg", quality=93)

        # Click Run Simulation live!
        page.click("#runBtn")
        page.wait_for_timeout(350)
        manifest["shots"]["live_75m"] = capture_sequence(page, ASSETS / "live_75m", count=26, interval_ms=110)
        page.screenshot(path=str(ASSETS / "workbench_75m.jpg"), type="jpeg", quality=93)

        # Capture #analysis charts for 75m
        page.evaluate("document.querySelector('#analysis').scrollIntoView({ behavior: 'instant', block: 'start' }); window.scrollBy(0, -64);")
        page.wait_for_timeout(250)
        manifest["boxes"]["analysis_charts_75m"] = box_of(page, "#analysis .charts-grid")
        page.screenshot(path=str(ASSETS / "analysis_75m.jpg"), type="jpeg", quality=93)

        # ---- SHOT 3: Interactive 200m + 50% compliance ----
        print("Capturing Shot 3: interactive 200 m / 50% compliance...")
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        set_range(page, "#advisoryStart", "200")
        set_range(page, "#complianceRate", "50")
        page.wait_for_timeout(150)
        page.click("#runBtn")
        page.wait_for_timeout(350)
        manifest["shots"]["live_200m_50c"] = capture_sequence(page, ASSETS / "live_200m_50c", count=24, interval_ms=110)
        page.screenshot(path=str(ASSETS / "workbench_200m_50c.jpg"), type="jpeg", quality=93)

        page.evaluate("document.querySelector('#analysis').scrollIntoView({ behavior: 'instant', block: 'start' }); window.scrollBy(0, -64);")
        page.wait_for_timeout(250)
        page.screenshot(path=str(ASSETS / "analysis_200m_50c.jpg"), type="jpeg", quality=93)

        # ---- SHOT 4: Compare Candidates + Decision Panel (withheld / screening_only) ----
        print("Capturing Shot 4: Compare Candidates + Decision Panel...")
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(150)
        set_range(page, "#advisoryStart", "200")
        set_range(page, "#complianceRate", "100")
        page.click("#runBtn")
        page.wait_for_timeout(250)
        page.evaluate("document.querySelector('#sweep').scrollIntoView({ behavior: 'instant', block: 'start' }); window.scrollBy(0, -64);")
        page.wait_for_timeout(300)
        manifest["boxes"]["decision_panel"] = box_of(page, "#decisionPanel")
        manifest["boxes"]["sweep_charts"] = box_of(page, "#sweep .charts-grid")
        manifest["boxes"]["use_200_btn"] = box_of(page, '.use-cand-btn[data-dist="200"]')
        page.screenshot(path=str(ASSETS / "sweep_screening_only.jpg"), type="jpeg", quality=93)

        # Also capture withheld state (50% compliance -> p85 exceeds target+5)
        set_range(page, "#complianceRate", "50")
        page.click("#runBtn")
        page.wait_for_timeout(250)
        page.evaluate("document.querySelector('#sweep').scrollIntoView({ behavior: 'instant', block: 'start' }); window.scrollBy(0, -64);")
        page.wait_for_timeout(250)
        page.screenshot(path=str(ASSETS / "sweep_withheld.jpg"), type="jpeg", quality=93)

        # ---- SHOT 5: My Site Data with clearly labeled SAMPLE CSV ----
        print("Capturing Shot 5: My Site Data (visibly labeled sample CSV)...")
        page.evaluate("document.querySelector('#site-data').scrollIntoView({ behavior: 'instant', block: 'start' }); window.scrollBy(0, -64);")
        page.wait_for_timeout(200)
        page.fill("#siteName", "SAMPLE DEMO ONLY — Synthetic Crossing")
        page.fill("#siteRoad", "Sample Data (NOT a real field survey)")
        page.fill("#siteDate", "2026-12-26")
        page.select_option("#siteMethod", "Radar gun")
        page.set_input_files("#siteCsv", str(sample_csv))
        page.wait_for_selector("#siteDataResults:not([hidden])", timeout=15_000)
        page.wait_for_timeout(400)
        page.evaluate("document.querySelector('#site-data').scrollIntoView({ behavior: 'instant', block: 'start' }); window.scrollBy(0, -64);")
        page.wait_for_timeout(250)
        page.screenshot(path=str(ASSETS / "site_data_sample.jpg"), type="jpeg", quality=93)

        # ---- SHOT 6: Printable Engineer Report popup ----
        print("Capturing Shot 6: Printable Engineer Report...")
        with page.expect_popup(timeout=10_000) as pop_info:
            page.evaluate("document.querySelector('#exportReportBtn').click()")
        rep = pop_info.value
        rep.wait_for_load_state("domcontentloaded")
        rep.set_viewport_size({"width": 1280, "height": 900})
        rep.wait_for_timeout(400)
        rep.screenshot(path=str(ASSETS / "report_top.jpg"), type="jpeg", quality=93)
        rep.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        rep.wait_for_timeout(250)
        rep.screenshot(path=str(ASSETS / "report_bottom.jpg"), type="jpeg", quality=93)
        rep.close()

        # ---- SHOT 7: Verified Eclipse SUMO Benchmark (100% + 50%) ----
        print("Capturing Shot 7: Verified Eclipse SUMO Benchmark...")
        page.evaluate("document.querySelector('#sumo').scrollIntoView({ behavior: 'instant', block: 'start' }); window.scrollBy(0, -64);")
        page.wait_for_timeout(350)
        manifest["boxes"]["sumo_tab_50"] = box_of(page, '.comp-tab[data-comp="0.5"]')
        page.screenshot(path=str(ASSETS / "sumo_100.jpg"), type="jpeg", quality=93)
        page.click('.comp-tab[data-comp="0.5"]')
        page.wait_for_timeout(250)
        page.screenshot(path=str(ASSETS / "sumo_50.jpg"), type="jpeg", quality=93)

        # ---- SHOT 8: Chennai Held-Out Baseline Check ----
        print("Capturing Shot 8: Chennai Held-Out Baseline Check...")
        page.evaluate("document.querySelector('#chennai-benchmark').scrollIntoView({ behavior: 'instant', block: 'start' }); window.scrollBy(0, -64);")
        page.wait_for_timeout(400)
        page.screenshot(path=str(ASSETS / "chennai_benchmark.jpg"), type="jpeg", quality=93)

        browser.close()

    manifest_path = ASSETS / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("Saved manifest:", manifest_path)


if __name__ == "__main__":
    main()
