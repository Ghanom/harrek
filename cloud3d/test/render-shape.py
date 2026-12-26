import bpy
import sys
import os
import subprocess

shape = sys.argv[-3]
script_path = sys.argv[-2]
out_path = sys.argv[-1]

# Build the Hero mesh from the locked template's bpy script.
with open(script_path, "r", encoding="utf-8") as fh:
    exec(compile(fh.read(), script_path, "exec"))

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 4
scene.render.resolution_x = 320
scene.render.resolution_y = 568
scene.render.fps = 12
scene.frame_start = 1
scene.frame_end = 12

# Camera looking at the origin.
cam_data = bpy.data.cameras.new("Cam")
cam = bpy.data.objects.new("Cam", cam_data)
bpy.context.collection.objects.link(cam)
cam.location = (0.0, -3.0, 1.5)
target = bpy.data.objects.new("Target", None)
bpy.context.collection.objects.link(target)
target.location = (0.0, 0.0, 0.0)
con = cam.constraints.new(type="TRACK_TO")
con.target = target
con.track_axis = "TRACK_NEGATIVE_Z"
con.up_axis = "UP_Y"

# Light.
light = bpy.data.lights.new("Light", "POINT")
lo = bpy.data.objects.new("Light", light)
bpy.context.collection.objects.link(lo)
lo.location = (2.0, -2.0, 3.0)
light.energy = 1000.0

scene.camera = cam
frame_prefix = out_path.replace(".mp4", "_frame_")
scene.render.filepath = frame_prefix
scene.render.image_settings.file_format = "PNG"

bpy.ops.render.render(animation=True)
print("RENDER_OK", shape, frame_prefix, flush=True)

# Assemble frames into an MP4 with ffmpeg (Blender 5.0 no longer exposes FFMPEG file_format).
frames = frame_prefix + "%04d.png"
cmd = [
    "ffmpeg", "-y", "-framerate", "12",
    "-i", frames,
    "-c:v", "libx264", "-pix_fmt", "yuv420p",
    "-r", "12", out_path,
]
print("FFMPEG_CMD", " ".join(cmd), flush=True)
subprocess.run(cmd, check=True)
print("MP4_OK", shape, out_path, flush=True)
