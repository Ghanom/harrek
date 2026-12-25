// Deterministic Blender (bpy) shape templates. The AI planner never writes
// Python: it only picks a product kind ("cup" | "bottle" | "box") plus colors
// and copy. buildBpy() turns that choice into a fixed, validated bpy script.
// All geometry is built inside ONE bmesh on a single object named "Hero", with
// no bpy.ops, no external files and no network. Sizes are in Blender units.

const ALIASES = {
  cup: "cup",
  mug: "cup",
  sup: "cup",
  coffee: "cup",
  bottle: "bottle",
  flacon: "bottle",
  perfume: "bottle",
  box: "box",
  package: "box",
  carton: "box",
};

const PRODUCTS = ["cup", "bottle", "box"];

export function normalizeProduct(product) {
  const p = String(product || "").toLowerCase().trim();
  if (ALIASES[p]) return ALIASES[p];
  return "box";
}

function header() {
  return [
    "import bpy, bmesh, math",
    "if 'Hero' in bpy.data.objects:",
    "    bpy.data.objects.remove(bpy.data.objects['Hero'], do_unlink=True)",
    "for _m in list(bpy.data.meshes):",
    "    if _m.users == 0:",
    "        bpy.data.meshes.remove(_m)",
    "mesh = bpy.data.meshes.new('HeroMesh')",
    "obj = bpy.data.objects.new('Hero', mesh)",
    "bpy.context.collection.objects.link(obj)",
    "bm = bmesh.new()",
    "SEGS = 48",
    "",
    "def lathe(profile, segs=SEGS):",
    "    rings = []",
    "    for (r, z) in profile:",
    "        ring = []",
    "        for i in range(segs):",
    "            a = 2.0 * math.pi * i / segs",
    "            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))",
    "        rings.append(ring)",
    "    for j in range(len(rings) - 1):",
    "        for i in range(segs):",
    "            i2 = (i + 1) % segs",
    "            bm.faces.new((rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]))",
    "    bm.faces.new(list(reversed(rings[0])))",
    "    bm.faces.new(list(rings[-1]))",
    "    return rings",
    "",
    "def tube_xz(center, radius, tube, segs=36, tsegs=14):",
    "    cx, cy, cz = center",
    "    grid = []",
    "    for i in range(segs):",
    "        a = 2.0 * math.pi * i / segs",
    "        row = []",
    "        for j in range(tsegs):",
    "            b = 2.0 * math.pi * j / tsegs",
    "            rr = radius + tube * math.cos(b)",
    "            row.append(bm.verts.new((cx + rr * math.cos(a), cy + tube * math.sin(b), cz + rr * math.sin(a))))",
    "        grid.append(row)",
    "    for i in range(segs):",
    "        i2 = (i + 1) % segs",
    "        for j in range(tsegs):",
    "            j2 = (j + 1) % tsegs",
    "            bm.faces.new((grid[i][j], grid[i2][j], grid[i2][j2], grid[i][j2]))",
    "",
  ].join("\n");
}

function footer() {
  return [
    "",
    "bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))",
    "bm.to_mesh(mesh)",
    "bm.free()",
    "mesh.update()",
    "xs = [v.co.x for v in mesh.vertices]",
    "ys = [v.co.y for v in mesh.vertices]",
    "zs = [v.co.z for v in mesh.vertices]",
    "cx = 0.5 * (min(xs) + max(xs))",
    "cy = 0.5 * (min(ys) + max(ys))",
    "z0 = min(zs)",
    "for v in mesh.vertices:",
    "    v.co.x -= cx",
    "    v.co.y -= cy",
    "    v.co.z -= z0",
    "mesh.update()",
    "obj.location = (0.0, 0.0, 0.0)",
    "obj.rotation_euler = (0.0, 0.0, 0.0)",
    "obj.scale = (1.0, 1.0, 1.0)",
    "bpy.context.view_layer.objects.active = obj",
    "obj.select_set(True)",
    "print('HERO_OK', obj.name, len(mesh.polygons), obj.dimensions.x, obj.dimensions.y, obj.dimensions.z)",
  ].join("\n");
}

function cupBody(s) {
  const P = (r, z) => `(${(r * s).toFixed(4)}, ${(z * s).toFixed(4)})`;
  return [
    "# cup: hollow wide cup built as one lathe profile + a real tube handle",
    "cup_profile = [",
    `    ${P(0.34, -0.5)},`,
    `    ${P(0.37, -0.47)},`,
    `    ${P(0.4, -0.02)},`,
    `    ${P(0.5, 0.36)},`,
    `    ${P(0.55, 0.5)},`,
    `    ${P(0.51, 0.5)},`,
    `    ${P(0.46, 0.36)},`,
    `    ${P(0.36, -0.02)},`,
    `    ${P(0.32, -0.4)},`,
    "]",
    "lathe(cup_profile)",
    "# handle: closed tube ring in the X-Z plane, no dots, no gaps",
    `tube_xz((${(0.6 * s).toFixed(4)}, 0.0, ${(0.1 * s).toFixed(4)}), ${(0.18 * s).toFixed(4)}, ${(0.045 * s).toFixed(4)})`,
  ].join("\n");
}

function bottleBody(s) {
  const P = (r, z) => `(${(r * s).toFixed(4)}, ${(z * s).toFixed(4)})`;
  return [
    "# bottle: body + shoulder + neck + wide cap, one continuous wall (no teeth)",
    "bottle_profile = [",
    `    ${P(0.3, -0.5)},`,
    `    ${P(0.35, -0.46)},`,
    `    ${P(0.37, -0.12)},`,
    `    ${P(0.34, 0.12)},`,
    `    ${P(0.24, 0.26)},`,
    `    ${P(0.17, 0.34)},`,
    `    ${P(0.17, 0.4)},`,
    `    ${P(0.23, 0.44)},`,
    `    ${P(0.23, 0.6)},`,
    "]",
    "lathe(bottle_profile)",
  ].join("\n");
}

function boxBody(s) {
  return [
    "# box: body slab + a wider lid slab (both cubes, one mesh)",
    "prev = len(bm.verts)",
    "bmesh.ops.create_cube(bm, size=1.0)",
    "for v in list(bm.verts)[prev:]:",
    `    v.co.x *= ${(0.62 * s).toFixed(4)}`,
    `    v.co.y *= ${(0.42 * s).toFixed(4)}`,
    `    v.co.z *= ${(0.62 * s).toFixed(4)}`,
    "prev = len(bm.verts)",
    "bmesh.ops.create_cube(bm, size=1.0)",
    "for v in list(bm.verts)[prev:]:",
    `    v.co.x *= ${(0.66 * s).toFixed(4)}`,
    `    v.co.y *= ${(0.46 * s).toFixed(4)}`,
    `    v.co.z *= ${(0.08 * s).toFixed(4)}`,
    `    v.co.z += ${(0.34 * s).toFixed(4)}`,
  ].join("\n");
}

export function buildBpy(product, size = 1.0) {
  const p = normalizeProduct(product);
  if (!PRODUCTS.includes(p)) throw new Error(`unknown product: ${product}`);
  const s = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 1.0;
  let body = "";
  if (p === "cup") body = cupBody(s);
  else if (p === "bottle") body = bottleBody(s);
  else body = boxBody(s);
  return [header(), body, footer()].join("\n");
}

export { PRODUCTS };
