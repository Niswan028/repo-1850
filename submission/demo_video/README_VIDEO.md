# Village Speed Lab — Editable 1080p Demo Video Project

**Runtime:** `1:55` (`115.0 s`, 1920×1080, 30 fps, 16:9)  
**Source site recorded live:** https://niswan028.github.io/repo-1850/

## Deliverables in this folder

| File | Description |
| --- | --- |
| `village_speed_lab_demo_FINAL_SUBTITLED_1080p.mp4` | **Final 1080p export with clean borderless subtitles (NO black box) + YOUR recorded voice** (`1:55.00`). |
| `village_speed_lab_demo_FINAL_USER_VOICE_1080p.mp4` | 1080p export with YOUR recorded voice (removable AAC track) + soft toggleable captions (`1:55.00`). |
| `captions_clean.ass` | Editable borderless ASS subtitle style (white text, `#0E241D` outline, soft shadow, zero background box). |
| `village_speed_lab_demo_clean_1080p.mp4` | **Clean 1080p export WITHOUT narration** — ready for re-editing or alternate voice tracks (`1:55.00`). |
| `village_speed_lab_demo_with_guide_vo_1080p.mp4` | Local preview copy with removable `edge-tts` guide narration track (`1:54.50`). |
| `user_voiceover_polished.mp3` | Standalone polished version of your uploaded narration (`48 kHz`, stereo, `192 kbps`). |
| `voiceover_guide.mp3` | Standalone guide narration track (`edge-tts`) timed to the edit sequence. |
| `VOICEOVER_SCRIPT.md` | Natural **240-word** script with exact shot timestamps. |
| `captions.srt` / `captions.vtt` | Editable captions synchronized to every scene. |
| `timeline.json` | Single source of truth for durations, titles, narration text, and captions. |
| `record_clips.py` | Re-records real 1920×1080 frames + bounding boxes directly from the live site (generates clearly labeled `SAMPLE_DATA_NOT_REAL_SURVEY.csv`). |
| `generate_vo.py` | Regenerates `voiceover_guide.mp3`, `captions.srt`, and `captions.vtt` from `timeline.json`. |
| `build_video.py` | Composes the clean 1080p MP4 and muxes the removable guide VO + captions. |

## Swap in your own voice recording (zero video quality loss)

```powershell
ffmpeg -i village_speed_lab_demo_clean_1080p.mp4 -i my_voiceover.wav -i captions.srt ^
  -map 0:v:0 -map 1:a:0 -map 2:s:0 -c:v copy -c:a aac -b:a 192k -c:s mov_text ^
  -movflags +faststart village_speed_lab_demo_final.mp4
```

To **remove** the guide audio track from `village_speed_lab_demo_with_guide_vo_1080p.mp4`:

```powershell
ffmpeg -i village_speed_lab_demo_with_guide_vo_1080p.mp4 -map 0:v:0 -c:v copy -an clean_no_audio.mp4
```

## Rebuild the whole video project from scratch

```powershell
python record_clips.py
python generate_vo.py
python build_video.py
```

## Honesty notes
- All live UI shots are real Playwright screen captures of `https://niswan028.github.io/repo-1850/` — no generic stock footage.
- The CSV uploaded in the **My Site Data** shot (`assets/SAMPLE_DATA_NOT_REAL_SURVEY.csv`) is synthetic demo data and is visibly labeled **SAMPLE DATA ONLY — NOT A REAL FIELD SURVEY** inside the video.
- No crash reduction, lives saved, or real-world advisory effectiveness is claimed. Eclipse SUMO is labeled **Simulation Benchmark**; the Chennai holdout is labeled **Untreated Traffic Baseline Check**.
