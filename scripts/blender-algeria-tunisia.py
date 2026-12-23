# Algeria + Tunisia 3D Earth motion graphics for Harrek.
# Data: Natural Earth (public domain) via nvkelso/natural-earth-vector on GitHub.
import bpy
import bmesh
import json
import math
import os
import random
import shutil
import subprocess
import urllib.request
from mathutils import Euler, Vector

JOB_ID = "algeria-tunisia-10s"
OUT_DIR = "/work/sessions/" + JOB_ID
FRAMES = 300
FPS = 30
CHUNK_START = 1
CHUNK_END = FRAMES
ENCODE_FINAL = False
WIDTH = 1080
HEIGHT = 1920
SAMPLES = 16

os.makedirs(OUT_DIR, exist_ok=True)

CACHE_DIR = "/tmp/harrek-ne-cache"
os.makedirs(CACHE_DIR, exist_ok=True)

LAND_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson"
COUNTRIES_URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson"

def download_json(filename, url):
    path = os.path.join(CACHE_DIR, filename)
    if not os.path.exists(path):
        urllib.request.urlretrieve(url, path)
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)

land_geo = download_json("ne_110m_land.geojson", LAND_URL)
countries_geo = download_json("ne_50m_admin_0_countries.geojson", COUNTRIES_URL)

def latlon_to_xyz(lat, lon, radius):
    phi = math.radians(90.0 - lat)
    theta = math.radians(lon)
    x = radius * math.sin(phi) * math.cos(theta)
    y = radius * math.sin(phi) * math.sin(theta)
    z = radius * math.cos(phi)
    return (x, y, z)

def dedup_ring(ring):
    pts = [(float(lon), float(lat)) for lon, lat in ring]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    return pts

def geometry_polygons(geom):
    if geom["type"] == "Polygon":
        yield geom["coordinates"]
    elif geom["type"] == "MultiPolygon":
        for poly in geom["coordinates"]:
            yield poly

def make_material(name, base, rough, emission, strength, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (base[0], base[1], base[2], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Emission Color"].default_value = (emission[0], emission[1], emission[2], 1.0)
    em_input = bsdf.inputs["Emission Strength"]
    em_input.default_value = strength
    return m, em_input

def point_in_ring(px, py, ring):
    """Ray-casting point-in-polygon test for one ring (lon,lat points)."""
    if not ring or len(ring) < 3:
        return False
    inside = False
    xj, yj = ring[-1]
    for xi, yi in ring:
        if ((yi > py) != (yj > py)):
            xint = (xj - xi) * (py - yi) / (yj - yi) + xi
            if px < xint:
                inside = not inside
        xj, yj = xi, yi
    return inside


def point_in_poly(px, py, poly):
    """poly = (outer_ring, [hole_rings...])."""
    outer, holes = poly
    if not point_in_ring(px, py, outer):
        return False
    for hole in holes:
        if point_in_ring(px, py, hole):
            return False
    return True


def terrain_noise(lon, lat):
    return (math.sin(lon * 1.7 + lat * 0.9) * 0.5 +
            math.sin(lon * 3.1 - lat * 2.3) * 0.25 +
            math.sin(lon * 0.4 + lat * 4.1) * 0.25)

def make_patch(name, features, allowed, radius, material, offset, step=0.5, terrain=False):
    """Build a SOLID filled patch.

    For every polygon we create a regular lon/lat grid over its bbox, keep
    only the grid nodes that are inside the polygon (holes are excluded), and
    emit two triangles for each grid cell whose four corners are all inside.
    Tiny polygons that cannot produce a grid fall back to a simple fan.
    """
    polys = []
    for feat in features:
        props = feat.get("properties", {})
        admin = props.get("ADMIN") or props.get("NAME") or props.get("NAME_EN")
        if allowed is not None and admin not in allowed:
            continue
        for poly in geometry_polygons(feat["geometry"]):
            outer = dedup_ring(poly[0])
            if len(outer) < 3:
                continue
            holes = []
            for r in poly[1:]:
                hr = dedup_ring(r)
                if len(hr) >= 3:
                    holes.append(hr)
            polys.append((outer, holes))

    if not polys:
        return None

    all_verts = []
    all_faces = []

    for outer, holes in polys:
        poly = (outer, holes)
        xs = [p[0] for p in outer]
        for h in holes:
            xs.extend(p[0] for p in h)
        ys = [p[1] for p in outer]
        for h in holes:
            ys.extend(p[1] for p in h)
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)

        # Fallback for tiny polygons: simple fan triangulation.
        if (max_x - min_x) < step or (max_y - min_y) < step:
            base = len(all_verts)
            for lon, lat in outer:
                r = radius + offset
                if terrain:
                    r += 0.004 * terrain_noise(lon, lat)
                all_verts.append(latlon_to_xyz(lat, lon, r))
            for i in range(1, len(outer) - 1):
                all_faces.append((base, base + i, base + i + 1))
            continue

        xs_grid = []
        x = min_x
        while x <= max_x + 1e-9:
            xs_grid.append(x)
            x += step
        if xs_grid and xs_grid[-1] < max_x:
            xs_grid.append(max_x)
        ys_grid = []
        y = min_y
        while y <= max_y + 1e-9:
            ys_grid.append(y)
            y += step
        if ys_grid and ys_grid[-1] < max_y:
            ys_grid.append(max_y)

        local_idx = {}
        local_verts = []
        for iy, lat in enumerate(ys_grid):
            for ix, lon in enumerate(xs_grid):
                if point_in_poly(lon, lat, poly):
                    local_idx[(ix, iy)] = len(local_verts)
                    r = radius + offset
                    if terrain:
                        r += 0.004 * terrain_noise(lon, lat)
                    local_verts.append(latlon_to_xyz(lat, lon, r))

        if not local_verts:
            continue

        base = len(all_verts)
        for v in local_verts:
            all_verts.append(v)
        for iy in range(len(ys_grid) - 1):
            for ix in range(len(xs_grid) - 1):
                a = local_idx.get((ix, iy))
                b = local_idx.get((ix + 1, iy))
                c = local_idx.get((ix, iy + 1))
                d = local_idx.get((ix + 1, iy + 1))
                if a is None or b is None or c is None or d is None:
                    continue
                all_faces.append((base + a, base + b, base + d))
                all_faces.append((base + a, base + d, base + c))

    if not all_verts or not all_faces:
        return None

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(all_verts, [], all_faces)
    mesh.update()
    try:
        mesh.calc_normals()
    except Exception:
        pass
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj

# ---------- scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in bpy.types.__dict__ else "BLENDER_EEVEE"
try:
    scene.eevee.taa_render_samples = 1
except Exception:
    pass
try:
    scene.eevee.use_shadows = False
except Exception:
    pass
try:
    scene.eevee.use_gtao = False
except Exception:
    pass
try:
    scene.eevee.use_bloom = False
except Exception:
    pass
try:
    scene.render.threads = os.cpu_count() or 4
except Exception:
    pass
try:
    scene.render.use_persistent_data = True
except Exception:
    pass
scene.render.resolution_x = WIDTH
scene.render.resolution_y = HEIGHT
scene.render.resolution_percentage = 100
scene.render.fps = FPS
scene.frame_start = CHUNK_START
scene.frame_end = CHUNK_END

world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.018, 0.014, 0.012, 1.0)
    bg.inputs[1].default_value = 1.0

# ocean sphere
bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=96, ring_count=48, location=(0, 0, 0))
earth = bpy.context.active_object
earth.name = "EarthOcean"
ocean_mat, _ = make_material("OceanMat", (0.030, 0.022, 0.016), 0.70, (0.04, 0.03, 0.02), 0.05)
earth.data.materials.append(ocean_mat)

land_mat, _ = make_material("LandMat", (0.42, 0.28, 0.15), 0.88, (0.18, 0.12, 0.06), 0.18)
green_mat, green_em = make_material("AlgeriaMat", (0.00, 0.35, 0.05), 0.16, (0.00, 1.00, 0.00), 24.0)
red_mat, red_em = make_material("TunisiaMat", (0.50, 0.03, 0.02), 0.16, (1.00, 0.00, 0.00), 24.0)

land_features = land_geo.get("features", [])
country_features = [f for f in countries_geo.get("features", [])
                   if (f.get("properties", {}).get("ADMIN") or f.get("properties", {}).get("NAME")) in ("Algeria", "Tunisia")]

land_obj = make_patch("Land", land_features, None, 1.0, land_mat, 0.001, 0.5, False)
algeria_obj = make_patch("Algeria", country_features, {"Algeria"}, 1.0, green_mat, 0.003, 0.25)
tunisia_obj = make_patch("Tunisia", country_features, {"Tunisia"}, 1.0, red_mat, 0.003, 0.25)

# rings
ring_mat, _ = make_material("RingMat", (0.85, 0.82, 0.70), 0.25, (0.95, 0.90, 0.75), 0.85)
def make_ring(name, major, rot):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=0.004, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_euler = rot
    obj.data.materials.append(ring_mat)
    return obj

rings = [
    make_ring("Ring1", 1.08, Euler((math.radians(62), 0.0, 0.0), "XYZ")),
    make_ring("Ring2", 1.13, Euler((0.0, math.radians(38), 0.0), "XYZ")),
    make_ring("Ring3", 1.18, Euler((math.radians(20), 0.0, math.radians(32)), "XYZ")),
]

for ring in rings:
    base = ring.rotation_euler.copy()
    ring.rotation_euler = base
    ring.keyframe_insert("rotation_euler", frame=1)
    ring.rotation_euler = Euler((base.x, base.y, base.z + math.radians(160)), "XYZ")
    ring.keyframe_insert("rotation_euler", frame=FRAMES)

# orbiting particles (lightweight)
orbit_mat, _ = make_material("OrbitMat", (0.95, 0.90, 0.75), 0.3, (1.0, 0.95, 0.82), 1.2)
orbs = []
for i in range(14):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.013, segments=10, ring_count=5, location=(0, 0, 0))
    orb = bpy.context.active_object
    orb.name = "Orb%d" % i
    orb.data.materials.append(orbit_mat)
    orbs.append((orb, i))

for orb, i in orbs:
    phase0 = (i / 14.0) * math.pi * 2.0
    radius = 1.24 + (i % 3) * 0.03
    for frame in (1, FRAMES):
        t = (frame - 1) / float(FRAMES - 1)
        ang = phase0 + t * math.radians(260)
        orb.location = (
            radius * math.cos(ang),
            radius * math.sin(ang),
            0.16 * math.sin(ang * 2.0 + i),
        )
        orb.keyframe_insert("location", frame=frame)

# lights
def add_light(kind, location, energy, color):
    data = bpy.data.lights.new("Light_" + kind, type=kind)
    data.energy = energy
    data.color = (color[0], color[1], color[2])
    obj = bpy.data.objects.new("Light_" + kind, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    return obj

add_light("AREA", (4.2, -3.4, 6.0), 55.0, (0.95, 0.95, 0.90))
add_light("POINT", (-3.2, 2.6, 4.0), 28.0, (0.90, 0.88, 0.82))
add_light("POINT", (0.0, -4.8, 2.2), 16.0, (0.85, 0.80, 0.72))

# camera
cam_data = bpy.data.cameras.new("Camera")
cam_data.lens = 38
cam = bpy.data.objects.new("Camera", cam_data)
bpy.context.collection.objects.link(cam)
scene.camera = cam

target = bpy.data.objects.new("CamTarget", None)
bpy.context.collection.objects.link(target)
target.location = (0, 0, 0)
con = cam.constraints.new("TRACK_TO")
con.target = target
con.track_axis = "TRACK_NEGATIVE_Z"
con.up_axis = "UP_Y"

def cam_pos(lat, lon, r):
    return latlon_to_xyz(lat, lon, r)

cam.location = cam_pos(14.0, -34.0, 7.2)
cam.keyframe_insert("location", frame=1)
cam.location = cam_pos(22.0, -12.0, 4.4)
cam.keyframe_insert("location", frame=90)
cam.location = cam_pos(28.0, 3.0, 3.1)
cam.keyframe_insert("location", frame=150)
cam.location = cam_pos(28.0, 5.0, 3.0)
cam.keyframe_insert("location", frame=FRAMES)

# pulse helpers
def pulse_emission(em_input, pulse_frame, low=10.0, high=24.0, hold=18.0):
    em_input.default_value = low
    em_input.keyframe_insert("default_value", frame=1)
    em_input.default_value = low
    em_input.keyframe_insert("default_value", frame=max(1, pulse_frame - 12))
    em_input.default_value = high
    em_input.keyframe_insert("default_value", frame=pulse_frame)
    em_input.default_value = hold + 0.35
    em_input.keyframe_insert("default_value", frame=pulse_frame + 10)
    em_input.default_value = hold
    em_input.keyframe_insert("default_value", frame=pulse_frame + 26)
    em_input.default_value = hold
    em_input.keyframe_insert("default_value", frame=FRAMES)

def pulse_scale(obj, pulse_frame):
    obj.scale = (1.0, 1.0, 1.0)
    obj.keyframe_insert("scale", frame=1)
    obj.scale = (1.0, 1.0, 1.0)
    obj.keyframe_insert("scale", frame=max(1, pulse_frame - 10))
    obj.scale = (1.07, 1.07, 1.07)
    obj.keyframe_insert("scale", frame=pulse_frame)
    obj.scale = (1.0, 1.0, 1.0)
    obj.keyframe_insert("scale", frame=pulse_frame + 14)
    obj.scale = (1.0, 1.0, 1.0)
    obj.keyframe_insert("scale", frame=FRAMES)

pulse_emission(green_em, 90)
pulse_emission(red_em, 180)
if algeria_obj is not None:
    pulse_scale(algeria_obj, 90)
if tunisia_obj is not None:
    pulse_scale(tunisia_obj, 180)

# ---------- render ----------
frames_dir = os.path.join(OUT_DIR, "frames")
os.makedirs(frames_dir, exist_ok=True)
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.filepath = os.path.join(frames_dir, "f_")

bpy.ops.render.render(animation=True)

if ENCODE_FINAL:
    out_mp4 = os.path.join(OUT_DIR, "final.mp4")
    ffmpeg = shutil.which("ffmpeg") or "/usr/bin/ffmpeg"
    subprocess.run(
        [ffmpeg, "-y", "-framerate", str(FPS), "-i", os.path.join(frames_dir, "f_%04d.png"),
         "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", out_mp4],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
    )
    result = {"ok": True, "files": [out_mp4], "kind": "animation", "frames": FRAMES, "fps": FPS}
else:
    result = {"ok": True, "files": [], "kind": "frames", "rendered": "%d-%d" % (CHUNK_START, CHUNK_END)}
