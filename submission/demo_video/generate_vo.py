"""Generate removable placeholder guide voiceover (edge-tts) + editable SRT/VTT captions.

Uses timeline.json as the single source of truth so editing text/timestamps and
re-running updates voiceover_guide.mp3, captions.srt, and captions.vtt cleanly.
"""
from __future__ import annotations

import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts
import imageio_ffmpeg

DIR = Path(__file__).resolve().parent
TIMELINE = json.loads((DIR / "timeline.json").read_text(encoding="utf-8"))
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "en-IN-NeerjaNeural"  # Clear Indian English neural guide voice (removable!)
TMP = DIR / "assets" / "vo_segments"


def fmt_srt(sec: float) -> str:
    ms = int(round(max(0.0, sec) * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def fmt_vtt(sec: float) -> str:
    return fmt_srt(sec).replace(",", ".")


def write_captions() -> None:
    entries = []
    for scene in TIMELINE["scenes"]:
        for start, end, text in scene["captions"]:
            entries.append((start, end, text))

    srt_lines = []
    vtt_lines = ["WEBVTT", ""]
    for idx, (s, e, text) in enumerate(entries, start=1):
        srt_lines.append(f"{idx}\n{fmt_srt(s)} --> {fmt_srt(e)}\n{text}\n")
        vtt_lines.append(f"{fmt_vtt(s)} --> {fmt_vtt(e)}\n{text}\n")

    (DIR / "captions.srt").write_text("\n".join(srt_lines), encoding="utf-8")
    (DIR / "captions.vtt").write_text("\n".join(vtt_lines), encoding="utf-8")
    print(f"Wrote captions.srt & captions.vtt ({len(entries)} cues)")


async def synth_segments() -> list[tuple[float, Path]]:
    TMP.mkdir(parents=True, exist_ok=True)
    rates = {
        "hook": "+10%",
        "working_product": "+12%",
        "interactive_proof": "+5%",
        "engineer_workflow": "+10%",
        "evidence": "+18%",
        "close": "+4%",
    }
    out = []
    for scene in TIMELINE["scenes"]:
        seg_path = TMP / f"{scene['id']}.mp3"
        rate = rates.get(scene["id"], "+10%")
        comm = edge_tts.Communicate(scene["narration"], VOICE, rate=rate)
        await comm.save(str(seg_path))
        start_s = scene["start"] + 0.30
        out.append((start_s, seg_path))
        print(f"  synthesized {seg_path.name} ({rate}) @ {start_s:.2f}s")
    return out


def mix_full_track(segments: list[tuple[float, Path]]) -> Path:
    total_ms = int(TIMELINE["duration_s"] * 1000)
    inputs = ["-f", "lavfi", "-t", str(TIMELINE["duration_s"]), "-i", "anullsrc=r=44100:cl=stereo"]
    filters = []
    labels = ["[0:a]"]
    for i, (start_s, path) in enumerate(segments, start=1):
        inputs.extend(["-i", str(path)])
        delay_ms = int(round(start_s * 1000))
        filters.append(f"[{i}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay={delay_ms}|{delay_ms}[a{i}]")
        labels.append(f"[a{i}]")
    filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:duration=first:dropout_transition=0:normalize=0,volume=1.0[outa]")

    final_mp3 = DIR / "voiceover_guide.mp3"
    cmd = [
        FFMPEG, "-y", *inputs,
        "-filter_complex", ";".join(filters),
        "-map", "[outa]",
        "-c:a", "libmp3lame", "-b:a", "192k",
        "-t", str(TIMELINE["duration_s"]),
        str(final_mp3),
    ]
    subprocess.run(cmd, check=True, capture_output=True)
    print(f"Built {final_mp3.name} ({TIMELINE['duration_s']} s)")
    return final_mp3


def main() -> None:
    write_captions()
    words = sum(len(s["narration"].split()) for s in TIMELINE["scenes"])
    print(f"Script word count: {words} words")
    segments = asyncio.run(synth_segments())
    mix_full_track(segments)


if __name__ == "__main__":
    main()
