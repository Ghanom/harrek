#!/usr/bin/env python3
"""Mix narration segments + music bed into a single WAV file."""
import wave
import struct
import sys
import json
import os


import subprocess

def ensure_wav(path, work_dir):
    """Convert non-WAV files to WAV using ffmpeg."""
    if path.lower().endswith('.wav'):
        return path
    out = os.path.join(work_dir, os.path.basename(path) + '.wav')
    if os.path.exists(out):
        return out
    subprocess.run(['ffmpeg', '-hide_banner', '-y', '-i', path, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', out],
                   capture_output=True, check=True)
    return out

def read_wav(path):
    with wave.open(path, "rb") as w:
        params = w.getparams()
        frames = w.readframes(w.getnframes())
        return params, frames


def pcm_to_samples(frames, sampwidth, nchannels):
    if sampwidth != 2:
        raise ValueError(f"Unsupported sample width: {sampwidth}")
    n_frames = len(frames) // (sampwidth * nchannels)
    samples = []
    for i in range(n_frames):
        off = i * sampwidth * nchannels
        vals = struct.unpack("<" + "h" * nchannels, frames[off:off + sampwidth * nchannels])
        samples.append(list(vals))
    return samples


def samples_to_pcm(samples, nchannels):
    out = bytearray()
    for s in samples:
        out += struct.pack("<" + "h" * nchannels, *s)
    return bytes(out)

def mix(segments, music_file, duration, out_path, sample_rate=48000, channels=2):
    total_samples = int(duration * sample_rate)
    mix_buf = [[0, 0] for _ in range(total_samples)]

    for seg in segments:
        audio = seg.get("audio")
        if not audio or not os.path.exists(audio):
            continue
        audio = ensure_wav(audio, os.path.dirname(out_path))
        params, frames = read_wav(audio)
        samples = pcm_to_samples(frames, params.sampwidth, params.nchannels)
        # Convert channels if needed
        if params.nchannels != channels:
            if params.nchannels == 1:
                samples = [[s[0], s[0]] for s in samples]
            else:
                samples = [s[:channels] for s in samples]
        # Resample if needed (simple nearest-neighbor)
        if params.framerate != sample_rate:
            ratio = params.framerate / sample_rate
            new_len = int(len(samples) / ratio)
            new_samples = []
            for i in range(new_len):
                src = int(i * ratio)
                if src < len(samples):
                    new_samples.append(samples[src])
            samples = new_samples
        # Apply tempo
        tempo = seg.get("tempo", 1.0)
        if tempo and tempo > 1.001:
            new_len = int(len(samples) / tempo)
            new_samples = []
            for i in range(new_len):
                src = int(i * tempo)
                if src < len(samples):
                    new_samples.append(samples[src])
            samples = new_samples
        # Apply delay
        delay_ms = int(seg.get("start", 0) * 1000)
        delay_samples = int(delay_ms * sample_rate / 1000)
        # Volume 1.0
        for i, s in enumerate(samples):
            idx = delay_samples + i
            if 0 <= idx < total_samples:
                mix_buf[idx][0] += s[0]
                mix_buf[idx][1] += s[1]

    # Music
    if music_file and os.path.exists(music_file):
        music_file = ensure_wav(music_file, os.path.dirname(out_path))
        params, frames = read_wav(music_file)
        samples = pcm_to_samples(frames, params.sampwidth, params.nchannels)
        if params.nchannels != channels:
            if params.nchannels == 1:
                samples = [[s[0], s[0]] for s in samples]
            else:
                samples = [s[:channels] for s in samples]
        if params.framerate != sample_rate:
            ratio = params.framerate / sample_rate
            new_len = int(len(samples) / ratio)
            new_samples = []
            for i in range(new_len):
                src = int(i * ratio)
                if src < len(samples):
                    new_samples.append(samples[src])
            samples = new_samples
        # Trim to duration
        max_music = int(duration * sample_rate)
        if len(samples) > max_music:
            samples = samples[:max_music]
        # Volume 0.20
        samples = [[int(s[0] * 0.20), int(s[1] * 0.20)] for s in samples]
        # Fade in (1s) and fade out (1.6s)
        fade_in = sample_rate
        fade_out_start = int((duration - 1.6) * sample_rate)
        for i in range(len(samples)):
            if i < fade_in:
                factor = i / fade_in
                samples[i] = [int(samples[i][0] * factor), int(samples[i][1] * factor)]
            if i >= fade_out_start:
                factor = max(0.0, 1.0 - (i - fade_out_start) / (1.6 * sample_rate))
                samples[i] = [int(samples[i][0] * factor), int(samples[i][1] * factor)]
        for i, s in enumerate(samples):
            if 0 <= i < total_samples:
                mix_buf[i][0] += s[0]
                mix_buf[i][1] += s[1]

    # Normalize to prevent clipping and keep headroom below -1.0 dBTP check threshold
    peak = max(max(abs(s[0]), abs(s[1])) for s in mix_buf) if mix_buf else 1
    target = int(32767 * 0.85)
    if peak > target:
        scale = target / peak
        mix_buf = [[int(s[0] * scale), int(s[1] * scale)] for s in mix_buf]

    # Write output
    with wave.open(out_path, "wb") as out:
        out.setnchannels(channels)
        out.setsampwidth(2)
        out.setframerate(sample_rate)
        out.writeframes(samples_to_pcm(mix_buf, channels))

    return True


if __name__ == "__main__":
    config = json.load(sys.stdin)
    segments = config["segments"]
    music_file = config.get("musicFile")
    duration = config["duration"]
    out_path = config["out"]
    sample_rate = config.get("sampleRate", 48000)

    try:
        mix(segments, music_file, duration, out_path, sample_rate)
        print(json.dumps({"ok": True}))
    except Exception as e:
        import traceback
        print(json.dumps({"ok": False, "error": str(e), "trace": traceback.format_exc()}))
        sys.exit(1)
