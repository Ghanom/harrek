#!/usr/bin/env node
import { buildBpy, normalizeProduct, PRODUCTS } from "../shapes.mjs";
import { spawnSync } from "node:child_process";

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.log(`  FAIL ${name}${extra ? ` -> ${extra}` : ""}`);
  }
}

function pySyntaxOk(src) {
  const r = spawnSync("python3", ["-c", "import sys;compile(sys.stdin.read(),'bpyScript','exec')"], { input: src, encoding: "utf8" });
  return r.status === 0;
}

function validLockedBpy(s) {
  if (typeof s !== "string" || s.length < 400) return false;
  if (!/Hero/.test(s)) return false;
  const bad = ["os.system", "subprocess", "__import__", "eval(", "exec(", "open(", "requests.", "urllib", "socket.", "shutil", "bpy.ops", "create_torus", "create_cylinder", "create_tube", "temp_override"];
  for (const b of bad) if (s.includes(b)) return false;
  if (!/bm\.to_mesh\(mesh\)/.test(s)) return false;
  if (!/bmesh\.new\(\)/.test(s)) return false;
  return true;
}

console.log("Locked Cloud3D templates (cup / bottle / box)");
for (const shape of ["cup", "bottle", "box"]) {
  const src = buildBpy(shape);
  check(`${shape}: buildBpy returns string`, typeof src === "string" && src.length > 400);
  check(`${shape}: validLockedBpy`, validLockedBpy(src));
  check(`${shape}: python syntax ok`, pySyntaxOk(src));
  check(`${shape}: contains Hero object`, /'Hero'/.test(src));
  check(`${shape}: contains bmesh.new()`, /bmesh\.new\(\)/.test(src));
  check(`${shape}: contains bm.to_mesh(mesh)`, /bm\.to_mesh\(mesh\)/.test(src));
  check(`${shape}: no bpy.ops`, !/bpy\.ops/.test(src));
}

console.log("\nNormalization");
check("normalizeProduct('cup') === 'cup'", normalizeProduct("cup") === "cup");
check("normalizeProduct('mug') === 'cup'", normalizeProduct("mug") === "cup");
check("normalizeProduct('bottle') === 'bottle'", normalizeProduct("bottle") === "bottle");
check("normalizeProduct('perfume') === 'bottle'", normalizeProduct("perfume") === "bottle");
check("normalizeProduct('box') === 'box'", normalizeProduct("box") === "box");
check("normalizeProduct('carton') === 'box'", normalizeProduct("carton") === "box");
check("normalizeProduct('unknown') === 'box' (disallowed shape -> box)", normalizeProduct("unknown") === "box");
check("buildBpy('unknown') === buildBpy('box') (disallowed shape normalizes)", buildBpy("unknown") === buildBpy("box"));

console.log("\nPRODUCTS list");
check("PRODUCTS === ['cup','bottle','box']", JSON.stringify(PRODUCTS) === JSON.stringify(["cup", "bottle", "box"]));

console.log(`\n==== ${passed} passed, ${failed} failed ====`);
if (failed > 0) {
  console.log("Failed: " + failures.join("; "));
  process.exit(1);
}
