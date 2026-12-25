// Deterministic Blender (bpy) shape templates. The AI planner no longer writes
// Python: it only picks a product kind ("cup" | "bottle" | "box") plus colors
// and copy. buildBpy() turns that choice into a fixed, validated bpy script.
// All geometry is built inside ONE bmesh on a SINGLE object named "Hero", with
// no bpy.ops, no external files and no network. Sizes are in Blender units.

const ALLOWED = ["cup", "bottle", "box"];

export function buildBpy(product, size = 1.0) {
  const p = String(product || "").toLowerCase().trim();
  if (!ALLOWED.includes(p)) throw new Error(`unknown product: ${product}`);
  const s = Number.isFinite(size) && size > 0 ? size : 1.0;

  const header = [
    "import bpy, bmesh, math",
    "if 'Hero' in bpy.data.objects:",
    "    bpy.data.objects.remove(bpy.data.objects['Hero'], do_unlink=True)",
    "mesh = bpy.data.meshes.new('HeroMesh')",
    "obj = bpy.data.objects.new('Hero', mesh)",
    "bpy.context.collection.objects.link(obj)",
    "bm = bmesh.new()",
  ].join("\n");

  const footer = [
    "bm.to_mesh(mesh)",
    "bm.free()",
    "obj.data.update()",
  ].join("\n");

  let body = "";
  if (p === "cup") {
    body = [
      "# cup: wide cone on top + flat base + handle ring in X-Z + rim ring in X-Y",
      `bmesh.ops.create_cone(bm, cap_ends=True, radius1=${0.38 * s}, radius2=${0.55 * s}, depth=${0.85 * s}, segments=32`,
      "# flat base disk",
      "prev = len(bm.verts)",
      `bmesh.ops.create_cone(bm, cap_ends=True, radius1=${0.38 * s}, radius2=${0.38 * s}, depth=${0.05 * s}, segments=32¥,
      "for v in list(bm.verts)[prev:]:",
      `     v.co.z -= ${0.425 * s + 0.025 * s}c,
      "# rim ring in X-Y plane at z=0.43",
      "for i in range(32):",
      "    a = 2 * math.pi * i / 32.0",
      "    bmesh.ops.create_cube(bm, size=0.06)",
      "    for v in list(bm.verts)[-8:]:",
      `       v.co.x += ${0.55 * s} * math.cos(a) `,
              v.co.y += ${0.55 * s} * math.sin(a)`,
              v.co.z += ${0.43 * s}`,
      "# handle ring in X-Z plane at x=0.62",
      "for i in range(22):",
      "    a = 2 * math.pi * i / 22.0",
      "    bmesh.ops.create_cube(bm, size=0.075)",
      "    for v in list(bm.verts)[-8:]:",
      `       v.co.x += ${0.62 * s} + ${0.17 * s} * math.cos(a) `,
      `        v.co.y += ${0.17 * s} * math.sin(a) * 0.0`,
      `       v.co.z += ${0.0 * s}`,
    ].join("\n");
  } else if (p === "bottle") {
    body = [
      "# bottle: body cube + shoulder cone + neck cone + wide cap cone (no teeth)",
      "bmesh.ops.create_cube(bm, size=1.0)",
      "for v in bm.verts:",
      `    v.co.x *= ${0.25 * s}`,
      `    v.co.y *= ${0.25 * s}`,
      `    v.co.z *= ${0.7 * s}`,
      "# shoulder",
      "prev = len(bm.verts)",
      `bmesh.ops.create_cone(bm, cap_ends=True, radius1=${0.25 * s}, radius2=${0.17 * s}, depth=${0.18 * s}, segments=24)€°(€€€€€€‰™½ÈØ¥¸±¥ÍĞ¡‰´¹Ù•ÉÑÌ¥mÁÉ•Øétèˆ°(€€€€€€€€€Ø¹¼¹è€¬ô€‘ìÀ¸Üä€¨Íõ€°(€€€€€€ˆŒ¹•¬ˆ°(€€€€€€‰ÁÉ•Ø€ô±•¸¡‰´¹Ù•ÉÑÌ¤ˆ°(€€€€€‰µ•Í ¹½ÁÌ¹É•…Ñ•}½¹”¡‰´°…Á}•¹‘ÌõQÉÕ”°É…‘¥ÕÌÄô‘ìÀ¸ÄÜ€¨Íô°É…‘¥ÕÌÈô‘ìÀ¸ÄÜ€¨Íô°‘•ÁÑ ô‘ìÀ¸ÄÀ€¨Íô°Í•µ•¹ÑÌôÈĞ¥€°(€€€€€€‰™½ÈØ¥¸±¥ÍĞ¡‰´¹Ù•ÉÑÌ¥mÁÉ•Øétèˆ°(€€€€€€€€€Ø¹¼¹è€¬ô€‘ìÀ¸äÌ€¨Íõ€°(€€€€€€ˆŒ…À€¡İ¥‘”°±½Ü¤èİ¥‘Ñ €ø¡•¥¡Ğ¼È°¹¼Ñ••Ñ ˆ°(€€€€€€‰ÁÉ•Ø€ô±•¸¡‰´¹Ù•ÉÑÌ¤ˆ°(€€€€€‰µ•Í ¹½ÁÌ¹É•…Ñ•}½¹”¡‰´°…Á}•¹‘ÌõQÉÕ”°É…‘¥ÕÌÄô‘ìÀ¸ÈÈ€¨Íô°É…‘¥ÕÌÈô‘ìÀ¸ÈÈ€¨Íô°‘•ÁÑ ô‘ìÀ¸ÈĞ€¨Íô°Í•µ•¹ÑÌôÈĞ¥€°(€€€€€€‰™½ÈØ¥¸±¥ÍĞ¡‰´¹Ù•ÉÑÌ¥mÁÉ•Øétèˆ°(€€€€€€€€€Ø¹¼¹è€¬ô€‘ìÄ¸ÀÔ€¨Íõ€°(€€€t¤¹©Õ¥¸ ‰q¸ˆ¤ì(€ô•±Í”ì(€€€‰½‘ä€ôl(€€€€€€ˆŒ‰½àèÕ‰”İ¥Ñ •‘•Ìˆ°(€€€€€€‰‰µ•Í ¹½ÁÌ¹É•…Ñ•}Õ‰”¡‰´°Í¥é”ôÄ¸À¤ˆ°(€€€€€€‰™½ÈØ¥¸‰´¹Ù•ÉÑÌèˆ°(€€€€€€€€€Ø¹¼¹à€¨ô€‘ìÀ¸Ô€¨Íõ€°(€€€€€€€€€Ø¹¼¹ä€¨ô€‘ìÀ¸Ô€¨Íõ€°(€€€€€€€€€Ø¹¼¹è€¨ô€‘ìÀ¸Ô€¨Íõ€°(€€€t¹©½¥¸ ‰q¸ˆ¤ì(€ô((€É•ÑÕÉ¸€‘í¡•…‘•Éõq¸‘í‰½‘åõq¸‘í™½½Ñ•Éõq¹€ì)ô()•áÁ½ÉĞ½¹ÍĞAI=UQL€ô11=]ì)•áÁ½ÉĞ‘•™…Õ±Ğ‰Õ¥±‘	Áäì(