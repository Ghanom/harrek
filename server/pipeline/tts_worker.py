#!/usr/bin/env python3
"""Arabic narration worker for Harrek (edge-tts).

Usage: tts_worker.py <out_dir> <voice> <rate> <text_file> [<text_file> ...]
For every text file N it writes:
  seg_N.mp3    narration audio
  seg_N.json   {"words": [{"text", "start", "end"}], "duration": seconds}
Word timings come from edge-tts WordBoundary events (100 ns units).
"""
import asyncio
import json
import os
import sys

import edge_tts


async def synth(text: str, voice: str, rate: str, mp3_path: str, json_path: str):
    communicate = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
    words = []
    last_end = 0.0
    with open(mp3_path, "wb") as audio:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                dur = chunk["duration"] / 1e7
                words.append(
                    {"text": chunk["text"], "start": round(start, 3), "end": round(start + dur, 3)}
                )
                last_end = max(last_end, start + dur)
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump({"words": words, "duration": round(last_end, 3)}, f, ensure_ascii=False)


async def main():
    out_dir, voice, rate = sys.argv[1], sys.argv[2], sys.argv[3]
    texts = sys.argv[4:]
    os.makedirs(out_dir, exist_ok=True)
    # Sequential: keeps word timings aligned with each scene and avoids throttling.
    for i, text_file in enumerate(texts, start=1):
        with open(text_file, encoding="utf-8") as f:
            text = f.read().strip()
        if not text:
            with open(os.path.join(out_dir, f"seg_{i}.json"), "w") as f:
                json.dump({"words": [], "duration": 0, "empty": True}, f)
            continue
        try:
            await synth(
                text,
                voice,
                rate,
                os.path.join(out_dir, f"seg_{i}.mp3"),
                os.path.join(out_dir, f"seg_{i}.json"),
            )
        except Exception as exc:  # keep going; the pipeline reports the missing voice
            with open(os.path.join(out_dir, f"seg_{i}.json"), "w") as f:
                json.dump({"words": [], "duration": 0, "error": str(exc)}, f, ensure_ascii=False)


if __name__ == "__main__":
    asyncio.run(main())
