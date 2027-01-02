import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveMediaBackend } from "../scripts/media-backend.mjs";

test("runner: media backend resolves github/supabase", () => {
  assert.equal(resolveMediaBackend("github"), "github");
  assert.equal(resolveMediaBackend("supabase"), "supabase");
  assert.equal(resolveMediaBackend("  Supabase  "), "supabase");
});

test("runner: missing or invalid falls back to github", () => {
  assert.equal(resolveMediaBackend(undefined), "github");
  assert.equal(resolveMediaBackend(""), "github");
  assert.equal(resolveMediaBackend("bogus"), "github");
  assert.equal(resolveMediaBackend("aws"), "github");
});