"""Compose the polished 1080p 30fps Village Speed Lab demo video (115.0 s / 1:55).

Inputs:
  - assets/captures/*  (real 1920x1080 captures + DOM bounding boxes from record_clips.py)
  - timeline.json      (single source of truth for shot timings & labels)
  - voiceover_guide.mp3 & captions.srt (optional removable guide narration + captions)

Outputs:
  - village_speed_lab_demo_clean_1080p.mp4          (NO narration, H.264 yuv420p)
  - village_speed_lab_demo_with_guide_vo_1080p.mp4  (stream-copied video + removable guide VO + soft captions)
"""
from __future__ import annotations

import json
import math
import subprocess
import sys
from pathlib import Path

import cv2
import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

DIR = Path(__file__).resolve().parent
ASSETS = DIR / "assets" / "captures"
TIMELINE = json.loads((DIR / "timeline.json").read_text(encoding="utf-8"))
MANIFEST = json.loads((ASSETS / "manifest.json").read_text(encoding="utf-8"))
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

W, H = 1920, 1080
FPS = 30
DURATION = float(TIMELINE["duration_s"])  # 115.0 s
TOTAL_FRAMES = int(round(DURATION * FPS))

# Restrained road-safety palette (matches live site)
BG_DARK = (14, 36, 29)        # #0E241D
BG_DARK2 = (22, 48, 39)       # #163027
ASPHALT = (30, 44, 39)        # #1E2C27
EMERALD = (15, 122, 83)       # #0F7A53
EMERALD_HI = (38, 196, 133)   # #26C485
AMBER = (201, 106, 28)        # #C96A1C
AMBER_HI = (245, 158, 11)     # #F59E0B
RED_HI = (255, 75, 59)        # #FF4B3B
RED_DARK = (194, 54, 42)      # #C2362A
SUMO_BLUE = (39, 64, 96)      # #274060
PAPER = (243, 246, 242)       # #F3F6F2
WHITE = (255, 255, 255)
MUTED = (169, 200, 186)


def load_font(name: str, size: int) -> ImageFont.FreeTypeFont:
    candidates = {
        "regular": ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf"],
        "semibold": ["C:/Windows/Fonts/seguisb.ttf", "C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf"],
        "bold": ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf"],
        "mono": ["C:/Windows/Fonts/consolab.ttf", "C:/Windows/Fonts/consola.ttf"],
        "mono_reg": ["C:/Windows/Fonts/consola.ttf"],
    }
    for p in candidates.get(name, candidates["regular"]):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


F_EYEBROW = load_font("bold", 22)
F_TITLE_LG = load_font("bold", 68)
F_TITLE_MD = load_font("bold", 50)
F_SUB = load_font("regular", 30)
F_PILL = load_font("bold", 20)
F_BADGE = load_font("bold", 18)
F_LABEL = load_font("semibold", 22)
F_SMALL = load_font("regular", 19)
F_MONO_LG = load_font("mono", 28)
F_MONO_MD = load_font("mono", 22)


def ease_io(u: float) -> float:
    u = max(0.0, min(1.0, u))
    return 4 * u * u * u if u < 0.5 else 1 - pow(-2 * u + 2, 3) / 2


def ease_out(u: float) -> float:
    u = max(0.0, min(1.0, u))
    return 1 - (1 - u) ** 3


def lerp(a: float, b: float, u: float) -> float:
    return a + (b - a) * u


def load_rgb(rel_or_abs: str | Path) -> np.ndarray:
    p = Path(rel_or_abs)
    if not p.is_absolute():
        p = DIR / p
    bgr = cv2.imread(str(p), cv2.IMREAD_COLOR)
    if bgr is None:
        raise FileNotFoundError(f"Missing capture: {p}")
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)


def load_seq(key: str) -> list[np.ndarray]:
    paths = MANIFEST["shots"][key]
    return [load_rgb(p) for p in paths]


def crop_zoom(img: np.ndarray, cx: float, cy: float, zoom: float) -> np.ndarray:
    """High-quality bicubic crop & scale keeping 1920x1080 aspect ratio."""
    ih, iw = img.shape[:2]
    cw = iw / max(1.0, zoom)
    ch = cw * (H / W)
    if ch > ih:
        ch = ih / max(1.0, zoom)
        cw = ch * (W / H)
    x0 = max(0.0, min(iw - cw, cx - cw / 2.0))
    y0 = max(0.0, min(ih - ch, cy - ch / 2.0))
    x1, y1 = x0 + cw, y0 + ch
    crop = img[int(round(y0)):int(round(y1)), int(round(x0)):int(round(x1))]
    return cv2.resize(crop, (W, H), interpolation=cv2.INTER_CUBIC)


def fit_cover(img: np.ndarray, tw: int, th: int, bg=(14, 36, 29)) -> np.ndarray:
    """Fit full image inside (tw, th) preserving aspect ratio without cropping."""
    ih, iw = img.shape[:2]
    scale = min(tw / iw, th / ih)
    nw, nh = max(1, int(round(iw * scale))), max(1, int(round(ih * scale)))
    resized = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    canvas = np.full((th, tw, 3), bg, dtype=np.uint8)
    oy, ox = (th - nh) // 2, (tw - nw) // 2
    canvas[oy:oy + nh, ox:ox + nw] = resized
    return canvas


def draw_rounded_rect(draw: ImageDraw.ImageDraw, xy, r: int, fill=None, outline=None, width: int = 1):
    draw.rounded_rectangle(xy, radius=r, fill=fill, outline=outline, width=width)


def overlay_pill(frame: np.ndarray, text: str, x: int, y: int, dot_color=EMERALD_HI, bg=(14, 36, 29, 232),
                 font=None, alpha: float = 1.0, right_align: bool = False) -> np.ndarray:
    if alpha <= 0.01:
        return frame
    f = font or F_PILL
    base = Image.fromarray(frame).convert("RGBA")
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    bbox = d.textbbox((0, 0), text, font=f)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    pad_x, pad_y = 20, 10
    dot_r = 6
    pw = tw + pad_x * 2 + (dot_r * 2 + 12 if dot_color else 0)
    ph = th + pad_y * 2
    if right_align:
        x = W - x - pw
    x = max(12, min(W - pw - 12, x))
    bg_a = (bg[0], bg[1], bg[2], int(bg[3] * alpha))
    border_a = (255, 255, 255, int(52 * alpha))
    draw_rounded_rect(d, (x, y, x + pw, y + ph), r=ph // 2, fill=bg_a, outline=border_a, width=1)
    tx = x + pad_x
    if dot_color:
        cy = y + ph // 2
        d.ellipse((tx, cy - dot_r, tx + dot_r * 2, cy + dot_r), fill=(*dot_color, int(255 * alpha)))
        tx += dot_r * 2 + 12
    d.text((tx, y + pad_y - bbox[1]), text, font=f, fill=(255, 255, 255, int(255 * alpha)))
    return np.array(Image.alpha_composite(base, ov).convert("RGB"))


def overlay_callout_tag(frame: np.ndarray, text: str, x: int, y: int, color=AMBER_HI, alpha: float = 1.0) -> np.ndarray:
    return overlay_pill(frame, text, x, y, dot_color=color, bg=(14, 36, 29, 236), font=F_BADGE, alpha=alpha)


def draw_cursor(frame: np.ndarray, x: float, y: float, click_prog: float = -1.0) -> np.ndarray:
    """Crisp animated cursor arrow + optional expanding click ripple."""
    base = Image.fromarray(frame).convert("RGBA")
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    if 0.0 <= click_prog <= 1.0:
        r = 12 + 44 * ease_out(click_prog)
        a = int(210 * (1.0 - click_prog))
        d.ellipse((x - r, y - r, x + r, y + r), outline=(38, 196, 133, a), width=5)
        r2 = 6 + 22 * ease_out(click_prog)
        d.ellipse((x - r2, y - r2, x + r2, y + r2), fill=(38, 196, 133, int(90 * (1.0 - click_prog))))

    # Clean vector cursor pointer with subtle shadow
    pts = [(x, y), (x, y + 32), (x + 8, y + 24), (x + 14, y + 36), (x + 19, y + 33), (x + 13, y + 21), (x + 24, y + 21)]
    sh = [(px + 2, py + 3) for px, py in pts]
    d.polygon(sh, fill=(0, 0, 0, 110))
    d.polygon(pts, fill=(255, 255, 255, 255), outline=(14, 36, 29, 255))
    return np.array(Image.alpha_composite(base, ov).convert("RGB"))


def add_progress_bar(frame: np.ndarray, t: float) -> np.ndarray:
    frac = max(0.0, min(1.0, t / DURATION))
    out = frame.copy()
    bar_h = 5
    out[H - bar_h:H, :] = (22, 48, 39)
    fill_w = int(round(W * frac))
    if fill_w > 0:
        out[H - bar_h:H, :fill_w] = EMERALD_HI
    return out


def blend(a: np.ndarray, b: np.ndarray, u: float) -> np.ndarray:
    u = ease_io(u)
    return cv2.addWeighted(a, 1.0 - u, b, u, 0.0)


def soft_dark_bg(cx: int, cy: int, rx: int, ry: int, strength: int = 44) -> Image.Image:
    """Silky-smooth Gaussian-blurred ambient radial glow over #0E241D."""
    base = Image.new("RGBA", (W, H), (*BG_DARK, 255))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(18, 128, 86, strength))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=140))
    return Image.alpha_composite(base, glow)


HOOK_BG = soft_dark_bg(W // 2 + 180, 340, 620, 320, strength=95)
CLOSE_BG = soft_dark_bg(W // 2, H // 2 - 40, 640, 340, strength=90)


def render_hook_slide(t: float) -> np.ndarray:
    """0:00–0:12 — Clean editorial motion-graphic hook with rural approach diagram."""
    img = HOOK_BG.copy()
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    # Subtle top eyebrow
    a0 = ease_out(min(1.0, t / 0.8))
    d.text((130, 130), "ROAD SAFETY INNOVATION CHALLENGE 2027  ·  THEME 1: SAFER SPEEDS", font=F_EYEBROW, fill=(*EMERALD_HI, int(255 * a0)))

    # Main hook headline
    a1 = ease_out(min(1.0, max(0.0, (t - 0.35) / 0.9)))
    y_off = int((1.0 - a1) * 28)
    d.text((130, 185 + y_off), "Where should a village", font=F_TITLE_LG, fill=(*WHITE, int(255 * a1)))
    d.text((130, 265 + y_off), "slowdown begin?", font=F_TITLE_LG, fill=(*EMERALD_HI, int(255 * a1)))

    # Concise problem line
    a2 = ease_out(min(1.0, max(0.0, (t - 1.8) / 0.9)))
    d.text((130, 372), "When a fast rural highway meets a pedestrian crossing,", font=F_SUB, fill=(*MUTED, int(255 * a2)))
    d.text((130, 412), "placing a sign too late forces abrupt braking in mixed traffic.", font=F_SUB, fill=(*MUTED, int(255 * a2)))

    # Minimal animated rural road approach illustration (vector, zero stock footage)
    road_y, road_h = 560, 150
    d.rectangle((0, road_y, W, road_y + road_h), fill=(*ASPHALT, 255))
    d.line((0, road_y, W, road_y), fill=(86, 114, 102, 255), width=4)
    d.line((0, road_y + road_h, W, road_y + road_h), fill=(86, 114, 102, 255), width=4)
    for x in range(0, W, 68):
        d.rectangle((x, road_y + road_h // 2 - 3, x + 36, road_y + road_h // 2 + 3), fill=(215, 198, 138, 180))

    # Zebra crossing at x = 1480
    cross_x = 1480
    for sy in range(road_y + 12, road_y + road_h - 10, 24):
        d.rectangle((cross_x - 36, sy, cross_x + 36, sy + 13), fill=(238, 242, 232, 235))
    d.text((cross_x, road_y + road_h + 22), "VILLAGE CROSSING", font=F_BADGE, fill=(238, 242, 232, 220), anchor="mt")

    # Early advisory marker (sweeping emerald) vs late zone (amber)
    late_x = cross_x - 165
    d.rectangle((late_x, road_y + 4, cross_x - 38, road_y + road_h - 4), fill=(245, 158, 11, 45))
    d.line((late_x, road_y - 36, late_x, road_y + road_h + 4), fill=(*AMBER_HI, 230), width=4)
    d.text((late_x, road_y - 46), "Late 45 m sign", font=F_BADGE, fill=(*AMBER_HI, 245), anchor="mb")

    adv_x = cross_x - 620
    a_adv = ease_out(min(1.0, max(0.0, (t - 4.0) / 1.0)))
    if a_adv > 0.01:
        d.rectangle((adv_x, road_y + 4, late_x, road_y + road_h - 4), fill=(38, 196, 133, int(38 * a_adv)))
        d.line((adv_x, road_y - 36, adv_x, road_y + road_h + 4), fill=(*EMERALD_HI, int(240 * a_adv)), width=4)
        d.text((adv_x, road_y - 46), "Early staged advisory ?", font=F_BADGE, fill=(*EMERALD_HI, int(255 * a_adv)), anchor="mb")

    # Moving vehicle shapes approaching crossing + red braking flash inside late zone
    vehicles = [
        (0.0, 26, 13, (86, 196, 232), 0.72),   # motorcycle
        (-0.22, 48, 20, (240, 244, 241), 0.72), # car
        (-0.48, 86, 24, (230, 169, 71), 0.28),  # truck
        (-0.62, 26, 13, (86, 196, 232), 0.28),  # motorcycle
    ]
    for offset, vw, vh, col, lane_f in vehicles:
        prog = ((t * 0.13 + offset) % 1.0)
        vx = -120 + prog * (W + 240)
        vy = road_y + int(road_h * lane_f)
        in_late = late_x - 10 <= vx <= cross_x - 10
        if in_late:
            pulse = 0.55 + 0.45 * math.sin(t * 20)
            d.ellipse((vx - vw // 2 - 22, vy - 22, vx - vw // 2 + 22, vy + 22), fill=(255, 75, 59, int(130 * pulse)))
        draw_rounded_rect(d, (vx - vw // 2, vy - vh // 2, vx + vw // 2, vy + vh // 2), r=5, fill=(*col, 255))
        if in_late:
            d.rectangle((vx - vw // 2 - 6, vy - vh // 2, vx - vw // 2, vy + vh // 2), fill=(255, 45, 32, 255))

    # Title reveal badge (bottom left)
    a3 = ease_out(min(1.0, max(0.0, (t - 7.8) / 0.8)))
    if a3 > 0.01:
        draw_rounded_rect(d, (130, 825, 130 + 62, 825 + 62), r=14, fill=(*EMERALD, int(255 * a3)))
        d.text((161, 856), "VSL", font=load_font("bold", 24), fill=(*WHITE, int(255 * a3)), anchor="mm")
        d.text((212, 825), "Village Speed Lab", font=load_font("bold", 42), fill=(*WHITE, int(255 * a3)))
        d.text((214, 875), "Interactive engineering prototype  ·  Real browser simulation + Eclipse SUMO", font=F_SMALL, fill=(*MUTED, int(255 * a3)))

    return np.array(Image.alpha_composite(img, ov).convert("RGB"))


def render_close_slide(t_local: float) -> np.ndarray:
    """1:43–1:55 — Crisp restrained closing slide."""
    img = CLOSE_BG.copy()
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    a0 = ease_out(min(1.0, t_local / 0.7))
    draw_rounded_rect(d, (W // 2 - 42, 165, W // 2 + 42, 249), r=18, fill=(*EMERALD, int(255 * a0)))
    d.text((W // 2, 207), "VSL", font=load_font("bold", 30), fill=(*WHITE, int(255 * a0)), anchor="mm")

    a1 = ease_out(min(1.0, max(0.0, (t_local - 0.3) / 0.8)))
    y_off = int((1.0 - a1) * 20)
    d.text((W // 2, 315 + y_off), "Test placement before installation.", font=F_TITLE_LG, fill=(*WHITE, int(255 * a1)), anchor="mt")

    a2 = ease_out(min(1.0, max(0.0, (t_local - 1.2) / 0.8)))
    d.text((W // 2, 415), "Measure locally.  Review with an engineer.", font=F_TITLE_MD, fill=(*EMERALD_HI, int(255 * a2)), anchor="mt")

    # Live URL + GitHub cards
    a3 = ease_out(min(1.0, max(0.0, (t_local - 2.3) / 0.8)))
    if a3 > 0.01:
        # Card 1: Live Prototype
        c1 = (W // 2 - 590, 560, W // 2 - 20, 700)
        draw_rounded_rect(d, c1, r=18, fill=(22, 52, 42, int(245 * a3)), outline=(*EMERALD_HI, int(180 * a3)), width=2)
        d.text((c1[0] + 34, c1[1] + 28), "LIVE INTERACTIVE PROTOTYPE", font=F_BADGE, fill=(*EMERALD_HI, int(255 * a3)))
        d.text((c1[0] + 34, c1[1] + 68), "niswan028.github.io/repo-1850", font=F_MONO_LG, fill=(*WHITE, int(255 * a3)))

        # Card 2: GitHub Repo
        c2 = (W // 2 + 20, 560, W // 2 + 590, 700)
        draw_rounded_rect(d, c2, r=18, fill=(22, 46, 56, int(245 * a3)), outline=(160, 195, 225, int(140 * a3)), width=2)
        d.text((c2[0] + 34, c2[1] + 28), "SOURCE & REPRODUCIBLE SUMO CODE", font=F_BADGE, fill=(175, 206, 236, int(255 * a3)))
        d.text((c2[0] + 34, c2[1] + 68), "github.com/Niswan028/repo-1850", font=F_MONO_LG, fill=(*WHITE, int(255 * a3)))

    d.text((W // 2, 835), "Road Safety Innovation Challenge 2027  ·  Theme 1: Safer Speeds on Rural Roads and Highways", font=F_LABEL, fill=(*MUTED, int(225 * a3)), anchor="mt")
    d.text((W // 2, 882), "Built with Eclipse SUMO (EPL-2.0)  ·  Synthetic scenarios & separate baseline checks  ·  No crash-reduction claims", font=F_SMALL, fill=(134, 166, 152, int(210 * a3)), anchor="mt")

    return np.array(Image.alpha_composite(img, ov).convert("RGB"))


def make_split_screen(left_img: np.ndarray, right_img: np.ndarray, left_label: str, right_label: str,
                      left_crop: tuple[int, int, int, int], right_crop: tuple[int, int, int, int],
                      accent=EMERALD_HI) -> np.ndarray:
    """Clean side-by-side 1080p split screen from two real site captures."""
    canvas = np.full((H, W, 3), BG_DARK, dtype=np.uint8)
    pad = 36
    gap = 28
    header_h = 84
    panel_w = (W - pad * 2 - gap) // 2
    panel_h = H - header_h - 46

    lx0, ly0, lx1, ly1 = left_crop
    rx0, ry0, rx1, ry1 = right_crop
    l_sub = left_img[ly0:ly1, lx0:lx1]
    r_sub = right_img[ry0:ry1, rx0:rx1]

    l_fit = fit_cover(l_sub, panel_w, panel_h, bg=(248, 250, 247))
    r_fit = fit_cover(r_sub, panel_w, panel_h, bg=(248, 250, 247))

    py = header_h
    canvas[py:py + panel_h, pad:pad + panel_w] = l_fit
    canvas[py:py + panel_h, pad + panel_w + gap:pad + panel_w * 2 + gap] = r_fit

    # Crisp borders + header labels
    base = Image.fromarray(canvas).convert("RGBA")
    d = ImageDraw.Draw(base)
    d.rounded_rectangle((pad - 2, py - 2, pad + panel_w + 2, py + panel_h + 2), radius=10, outline=(*accent, 210), width=3)
    d.rounded_rectangle((pad + panel_w + gap - 2, py - 2, pad + panel_w * 2 + gap + 2, py + panel_h + 2), radius=10, outline=(255, 255, 255, 110), width=2)
    d.text((pad, 30), left_label, font=F_LABEL, fill=(*WHITE, 255))
    d.text((pad + panel_w + gap, 30), right_label, font=F_LABEL, fill=(*accent, 255))
    return np.array(base.convert("RGB"))


def main() -> None:
    print("Loading captured 1080p frames from live site...")
    seq_default = load_seq("live_default")
    seq_75m = load_seq("live_75m")
    seq_200m = load_seq("live_200m_50c")

    img_ctrl_comp100 = load_rgb(ASSETS / "ctrl_comp100.jpg")
    img_ctrl_75m = load_rgb(ASSETS / "ctrl_75m_before_run.jpg")
    img_wb_75m = load_rgb(ASSETS / "workbench_75m.jpg")
    img_an_75m = load_rgb(ASSETS / "analysis_75m.jpg")
    img_wb_200m = load_rgb(ASSETS / "workbench_200m_50c.jpg")
    img_an_200m = load_rgb(ASSETS / "analysis_200m_50c.jpg")
    img_sweep = load_rgb(ASSETS / "sweep_screening_only.jpg")
    img_withheld = load_rgb(ASSETS / "sweep_withheld.jpg")
    img_site = load_rgb(ASSETS / "site_data_sample.jpg")
    img_rep_top = load_rgb(ASSETS / "report_top.jpg")
    img_rep_bot = load_rgb(ASSETS / "report_bottom.jpg")
    img_sumo_100 = load_rgb(ASSETS / "sumo_100.jpg")
    img_sumo_50 = load_rgb(ASSETS / "sumo_50.jpg")
    img_chennai = load_rgb(ASSETS / "chennai_benchmark.jpg")

    boxes = MANIFEST["boxes"]
    cv_box = boxes["default_canvas"]
    kpi_box = boxes["default_kpis"]
    adv_box = boxes["advisory_slider"]
    comp_box = boxes["compliance_slider"]
    run_box = boxes["run_btn"]
    sumo50_box = boxes["sumo_tab_50"]
    use200_box = boxes["use_200_btn"]

    def shot_frame(t: float) -> np.ndarray:
        # ---------- 0:00–0:12 HOOK SLIDE ----------
        if t < 12.0:
            return render_hook_slide(t)

        # ---------- 0:12–0:38 WORKING PRODUCT (LIVE 3-TREATMENT ANIMATION) ----------
        if t < 38.0:
            lt = t - 12.0
            idx = int(lt * 10.0) % len(seq_default)
            src = seq_default[idx]

            if lt < 8.0:
                # Full crisp 1080p workbench view showing all 3 treatments running live
                fr = src.copy()
                cy = cv_box["y"]
                ch = cv_box["height"]
                a = ease_out(min(1.0, lt / 0.8))
                fr = overlay_pill(fr, "LIVE PROTOTYPE  ·  Browser Exploratory Model", 28, H - 62, dot_color=EMERALD_HI, alpha=a)
                if lt > 1.2:
                    a_tag = ease_out(min(1.0, (lt - 1.2) / 0.6))
                    rx = int(cv_box["x"] + cv_box["width"] - 290)
                    fr = overlay_callout_tag(fr, "1. No treatment (~79 km/h)", rx, int(cy + ch * 0.05), color=(148, 163, 158), alpha=a_tag)
                    fr = overlay_callout_tag(fr, "2. Late slowdown (45 m)", rx, int(cy + ch * 0.35), color=AMBER_HI, alpha=a_tag)
                    fr = overlay_callout_tag(fr, "3. Early staged advisory", rx, int(cy + ch * 0.65), color=EMERALD_HI, alpha=a_tag)
                return fr

            elif lt < 17.0:
                # Smooth zoom into road canvas & red abrupt-braking flashes
                u = ease_io(min(1.0, (lt - 8.0) / 1.4))
                tx = cv_box["x"] + cv_box["width"] * 0.57
                ty = cv_box["y"] + cv_box["height"] * 0.48
                zoom = lerp(1.0, 1.48, u)
                fr = crop_zoom(src, lerp(W / 2, tx, u), lerp(H / 2, ty, u), zoom)
                a = ease_out(min(1.0, (lt - 8.6) / 0.6))
                fr = overlay_pill(fr, "Red flashes = abrupt braking (< −3.0 m/s²)", 44, 42, dot_color=RED_HI, alpha=a)
                return fr

            else:
                # Smooth zoom into Side-by-Side Comparison KPI cards
                u = ease_io(min(1.0, (lt - 17.0) / 1.2))
                tx = kpi_box["x"] + kpi_box["width"] * 0.50
                ty = kpi_box["y"] + kpi_box["height"] * 0.48
                zoom = lerp(1.18, 1.42, u)
                fr = crop_zoom(src, tx, lerp(cv_box["y"] + cv_box["height"] * 0.7, ty, u), zoom)
                a = ease_out(min(1.0, (lt - 17.5) / 0.6))
                fr = overlay_pill(fr, "Identical traffic demand  ·  Crossing speed, p85 & motorcycle braking", 44, 42, dot_color=EMERALD_HI, alpha=a)
                return fr

        # ---------- 0:38–1:02 INTERACTIVE PROOF (CLICKS + SPLIT SCREEN) ----------
        if t < 62.0:
            lt = t - 38.0
            # 0–8s: Real clicks dragging Compliance -> 100%, Advisory -> 75 m, clicking Run Simulation
            if lt < 8.0:
                if lt < 2.2:
                    u = ease_io(lt / 1.8)
                    px = lerp(W * 0.6, comp_box["x"] + comp_box["width"] * 0.96, u)
                    py = lerp(H * 0.4, comp_box["y"] + comp_box["height"] * 0.5, u)
                    fr = seq_default[min(len(seq_default) - 1, int(lt * 8))].copy()
                    fr = draw_cursor(fr, px, py, click_prog=(lt - 1.7) / 0.45 if lt > 1.7 else -1.0)
                    fr = overlay_pill(fr, "Set Driver Compliance → 100%", 44, 72, dot_color=EMERALD_HI)
                elif lt < 5.0:
                    u = ease_io((lt - 2.2) / 1.9)
                    fr = img_ctrl_comp100.copy() if lt < 3.6 else img_ctrl_75m.copy()
                    start_x = adv_box["x"] + adv_box["width"] * 0.34
                    end_x = adv_box["x"] + adv_box["width"] * 0.08
                    px = lerp(start_x, end_x, u)
                    py = adv_box["y"] + adv_box["height"] * 0.5
                    fr = draw_cursor(fr, px, py, click_prog=(lt - 4.0) / 0.45 if lt > 4.0 else -1.0)
                    fr = overlay_pill(fr, "Move Advisory Start: 160 m → 75 m  (req. decel turns red!)", 44, 72, dot_color=RED_HI)
                else:
                    u = ease_io(min(1.0, (lt - 5.0) / 1.1))
                    click_p = (lt - 6.1) / 0.5 if lt >= 6.1 else -1.0
                    base_img = img_ctrl_75m if lt < 6.2 else seq_75m[int((lt - 6.2) * 10) % len(seq_75m)]
                    fr = base_img.copy()
                    px = lerp(adv_box["x"] + 20, run_box["x"] + run_box["width"] / 2, u)
                    py = lerp(adv_box["y"] + 10, run_box["y"] + run_box["height"] / 2, u)
                    fr = draw_cursor(fr, px, py, click_prog=click_p)
                    fr = overlay_pill(fr, "Click ▶ Run Simulation", 44, 72, dot_color=EMERALD_HI)
                return fr

            # 8–16s: Split screen — 75 m / 100% compliance (LEFT: controls+KPIs, RIGHT: Speed & Braking Curve)
            elif lt < 16.0:
                idx = int((lt - 8.0) * 8) % len(seq_75m)
                split = make_split_screen(
                    seq_75m[idx], img_an_75m,
                    "75 m Advisory  ·  100% Compliance  ·  LIVE RESULTS",
                    "Speed vs. Distance & Abrupt-Braking Spike",
                    left_crop=(295, 110, 1625, 950),
                    right_crop=(320, 238, 1600, 610),
                    accent=RED_HI,
                )
                return overlay_pill(split, "Required decel 3.86 m/s² → abrupt braking spikes at 75 m", 54, H - 72, dot_color=RED_HI)

            # 16–24s: Split screen — 200 m / 50% compliance (calm braking, elevated p85!)
            else:
                if lt < 17.0:
                    a = make_split_screen(
                        img_wb_75m, img_an_75m,
                        "75 m Advisory  ·  100% Compliance",
                        "Speed vs. Distance & Braking",
                        (295, 110, 1625, 950), (320, 238, 1600, 610), accent=RED_HI,
                    )
                    b = make_split_screen(
                        seq_200m[0], img_an_200m,
                        "200 m Advisory  ·  50% Compliance",
                        "Calmer Braking  ·  Elevated p85 Tail",
                        (295, 110, 1625, 950), (320, 238, 1600, 610), accent=AMBER_HI,
                    )
                    fr = blend(a, b, lt - 16.0)
                else:
                    idx = int((lt - 17.0) * 8) % len(seq_200m)
                    fr = make_split_screen(
                        seq_200m[idx], img_an_200m,
                        "200 m Advisory  ·  50% Compliance  ·  LIVE RESULTS",
                        "Calmer Braking  ·  Elevated p85 Tail",
                        (295, 110, 1625, 950), (320, 238, 1600, 610), accent=AMBER_HI,
                    )
                return overlay_pill(fr, "200 m calms braking  ·  50% compliance keeps fast-speed tail (p85) high", 54, H - 72, dot_color=AMBER_HI)

        # ---------- 1:02–1:25 ENGINEER WORKFLOW ----------
        if t < 85.0:
            lt = t - 62.0
            # 0–7s: Compare Candidates sweep charts
            if lt < 7.0:
                u = ease_io(min(1.0, lt / 3.5))
                fr = crop_zoom(img_sweep, W / 2, lerp(440, 640, u), lerp(1.02, 1.24, u))
                return overlay_pill(fr, "Compare Candidates  ·  Trade-off sweep across start distances", 44, 42, dot_color=EMERALD_HI)

            # 7–14s: Decision Panel (withheld / screening-only)
            elif lt < 14.0:
                base_src = img_withheld if lt < 10.6 else img_sweep
                u = ease_io(min(1.0, (lt - 7.0) / 1.0))
                dp = boxes["decision_panel"]
                fr = crop_zoom(base_src, dp["x"] + dp["width"] / 2, dp["y"] + dp["height"] / 2 + 12, lerp(1.18, 1.38, u))
                label = "Decision Panel: WITHHELD (no distance meets thresholds)" if lt < 10.6 else "Decision Panel: SCREENING ONLY until measured site data passes checks"
                col = RED_HI if lt < 10.6 else AMBER_HI
                return overlay_pill(fr, label, 44, 18, dot_color=col)

            # 14–19s: My Site Data with visibly labeled SAMPLE DATA banner
            elif lt < 19.0:
                u = ease_io(min(1.0, (lt - 14.0) / 1.1))
                fr = crop_zoom(img_site, W / 2, lerp(420, 490, u), lerp(1.0, 1.14, u))
                fr = overlay_pill(fr, "My Site Data  ·  Local CSV import & independent baseline check", 44, 24, dot_color=EMERALD_HI)
                fr = overlay_pill(fr, "SAMPLE DATA ONLY — NOT A REAL FIELD SURVEY", 44, 24, dot_color=AMBER_HI, bg=(110, 45, 10, 245), right_align=True)
                return fr

            # 19–23s: Real Printable Engineer Report popup
            else:
                src = img_rep_top if lt < 21.0 else img_rep_bot
                canvas = fit_cover(src, W - 120, H - 110, bg=BG_DARK)
                out = np.full((H, W, 3), BG_DARK, dtype=np.uint8)
                out[70:H - 40, 60:W - 60] = canvas
                lbl = "Printable Engineer Report  ·  Inputs, curves, trade-offs & caveats" if lt < 21.0 else "Printable Engineer Report  ·  Failure modes & field-validation checklist"
                return overlay_pill(out, lbl, 60, 18, dot_color=EMERALD_HI)

        # ---------- 1:25–1:43 EVIDENCE (SUMO + CHENNAI BASELINE CHECK) ----------
        if t < 103.0:
            lt = t - 85.0
            # 0–9s: Separate Eclipse SUMO 1.29.0 Simulation Benchmark
            if lt < 9.0:
                show_50 = lt >= 5.2
                src = img_sumo_50 if show_50 else img_sumo_100
                fr = src.copy()
                if 4.0 <= lt < 5.6 and sumo50_box:
                    u = ease_io(min(1.0, (lt - 4.0) / 1.0))
                    px = lerp(W * 0.55, sumo50_box["x"] + sumo50_box["width"] / 2, u)
                    py = lerp(H * 0.45, sumo50_box["y"] + sumo50_box["height"] / 2, u)
                    cp = (lt - 5.0) / 0.5 if lt >= 5.0 else -1.0
                    fr = draw_cursor(fr, px, py, click_prog=cp)
                else:
                    u = ease_io(min(1.0, (lt - 5.6) / 1.2)) if show_50 else ease_io(min(1.0, lt / 1.5))
                    fr = crop_zoom(src, W / 2, lerp(440, 390, u), lerp(1.0, 1.12, u))
                tag = "SIMULATION BENCHMARK  ·  Eclipse SUMO 1.29.0 (10 seeds, 100% compliance)" if not show_50 else "SIMULATION BENCHMARK  ·  SUMO 50% compliance (p85 stays 79.3 km/h)"
                return overlay_pill(fr, tag, 44, 18, dot_color=(115, 165, 224), bg=(20, 40, 66, 244))

            # 9–18s: Held-out Chennai Untreated Traffic Baseline Check
            else:
                u = ease_io(min(1.0, (lt - 9.0) / 1.5))
                fr = crop_zoom(img_chennai, W / 2, lerp(420, 380, u), lerp(1.0, 1.14, u))
                fr = overlay_pill(fr, "UNTREATED TRAFFIC BASELINE CHECK  ·  Chennai arterial (CC BY 4.0)", 44, 24, dot_color=EMERALD_HI, bg=(14, 36, 29, 242))
                return overlay_pill(fr, "Does NOT validate advisory treatment  ·  Untreated baseline only", 44, H - 72, dot_color=AMBER_HI, bg=(70, 36, 12, 240), right_align=True)

        # ---------- 1:43–1:55 CLOSE SLIDE ----------
        return render_close_slide(t - 103.0)

    # Smooth 0.4s cross-dissolves at major section boundaries
    boundaries = [12.0, 38.0, 62.0, 85.0, 103.0]
    trans_half = 0.22

    clean_mp4 = DIR / "village_speed_lab_demo_clean_1080p.mp4"
    cmd = [
        FFMPEG, "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
        "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "21",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        str(clean_mp4),
    ]
    print(f"Encoding {TOTAL_FRAMES} frames ({DURATION:.1f}s @ {FPS}fps, {W}x{H}) → {clean_mp4.name}")
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None

    for fi in range(TOTAL_FRAMES):
        t = fi / FPS
        frame = shot_frame(t)
        for b in boundaries:
            if b - trans_half <= t <= b + trans_half:
                u = (t - (b - trans_half)) / (2 * trans_half)
                f_prev = shot_frame(b - trans_half - 0.001)
                f_next = shot_frame(b + trans_half + 0.001)
                frame = blend(f_prev, f_next, u)
                break
        frame = add_progress_bar(frame, t)
        proc.stdin.write(frame.tobytes())
        if fi % 300 == 0:
            print(f"  progress: {fi}/{TOTAL_FRAMES} ({t:.1f}s / {DURATION:.1f}s)")

    proc.stdin.close()
    stderr_out = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
    ret = proc.wait()
    if ret != 0:
        print("FFMPEG ERROR:", stderr_out[-2000:], file=sys.stderr)
        raise SystemExit(ret)
    print(f"Created clean video: {clean_mp4} ({clean_mp4.stat().st_size / 1e6:.2f} MB)")

    # Mux removable guide narration + soft captions into a separate preview MP4 (zero video re-encode!)
    vo_mp3 = DIR / "voiceover_guide.mp3"
    srt = DIR / "captions.srt"
    if vo_mp3.exists() and srt.exists():
        narrated_mp4 = DIR / "village_speed_lab_demo_with_guide_vo_1080p.mp4"
        mux_cmd = [
            FFMPEG, "-y",
            "-i", str(clean_mp4),
            "-i", str(vo_mp3),
            "-i", str(srt),
            "-map", "0:v:0", "-map", "1:a:0", "-map", "2:s:0",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "192k",
            "-c:s", "mov_text",
            "-metadata:s:a:0", "language=eng",
            "-metadata:s:a:0", "title=Guide Voiceover (Removable)",
            "-metadata:s:s:0", "language=eng",
            "-metadata:s:s:0", "title=Editable Captions (SRT)",
            "-shortest", "-movflags", "+faststart",
            str(narrated_mp4),
        ]
        subprocess.run(mux_cmd, check=True, capture_output=True)
        print(f"Created preview with removable guide VO & captions: {narrated_mp4} ({narrated_mp4.stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
