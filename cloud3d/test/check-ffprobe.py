import json
import sys

path = sys.argv[1]
out = json.loads(__import__("subprocess").check_output(
    ["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", path],
    text=True,
))
v = next(s for s in out["streams"] if s["codec_type"] == "video")
print("codec", v["codec_name"], "dims", v["width"], "x", v["height"], "frames", v.get("nb_frames"), "dur", v.get("duration"))
assert v["codec_name"] == "h264", v["codec_name"]
assert v["width"] == 320 and v["height"] == 568, (v["width"], v["height"])
assert int(v.get("nb_frames", 0)) == 12, v.get("nb_frames")
dur = float(v.get("duration") or out["format"].get("duration") or 0)
assert 0.8 <= dur <= 1.2, dur
print("FFPROBE_OK", path)
