import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { saveJob, loadJob, listJobs, deleteJob, newJobId } from "../server/store.mjs";
import { loadBrand, saveBrand, loadReferences, saveReference } from "../server/pipeline/brandkit.mjs";
import { recordAudit } from "../server/audit.mjs";
import { validateFile } from "../server/fileValidation.mjs";

const TENANT_A = "tenant-a-test";
const TENANT_B = "tenant-b-test";

test("Tenant A and B jobs are isolated in storage", () => {
  const idA = newJobId();
  const idB = newJobId();
  saveJob({ id: idA, tenantId: TENANT_A, createdAt: new Date().toISOString(), status: "queued" });
  saveJob({ id: idB, tenantId: TENANT_B, createdAt: new Date().toISOString(), status: "queued" });

  const aJobs = listJobs(TENANT_A).map((j) => j.id);
  const bJobs = listJobs(TENANT_B).map((j) => j.id);
  assert.ok(aJobs.includes(idA));
  assert.ok(!aJobs.includes(idB));
  assert.ok(bJobs.includes(idB));
  assert.ok(!bJobs.includes(idA));

  assert.equal(loadJob(idB, TENANT_A), null);
  assert.equal(loadJob(idA, TENANT_B), null);
  assert.ok(loadJob(idA, TENANT_A));
  assert.ok(loadJob(idB, TENANT_B));

  deleteJob(idA, TENANT_A);
  deleteJob(idB, TENANT_B);
});

test("tenant_id cannot change after job creation", () => {
  const id = newJobId();
  saveJob({ id, tenantId: TENANT_A, createdAt: new Date().toISOString(), status: "queued" });
  assert.throws(() => saveJob({ id, tenantId: TENANT_B, createdAt: new Date().toISOString(), status: "queued" }), /tenant_id cannot change/);
  assert.equal(loadJob(id, TENANT_A).tenantId, TENANT_A);
  deleteJob(id, TENANT_A);
});

test("job without tenant_id is rejected", () => {
  assert.throws(() => saveJob({ id: newJobId(), createdAt: new Date().toISOString(), status: "queued" }), /tenant_id required/);
});

test("brand kits and references are isolated per tenant", () => {
  saveBrand({ name: "Brand A" }, TENANT_A);
  saveBrand({ name: "Brand B" }, TENANT_B);
  assert.equal(loadBrand(TENANT_A).name, "Brand A");
  assert.equal(loadBrand(TENANT_B).name, "Brand B");

  const refA = { id: "ref-a", description: "reference A" };
  const refB = { id: "ref-b", description: "reference B" };
  saveReference(refA, TENANT_A);
  saveReference(refB, TENANT_B);
  const aRefs = loadReferences(TENANT_A).map((r) => r.id);
  const bRefs = loadReferences(TENANT_B).map((r) => r.id);
  assert.ok(aRefs.includes("ref-a"));
  assert.ok(!aRefs.includes("ref-b"));
  assert.ok(bRefs.includes("ref-b"));
  assert.ok(!bRefs.includes("ref-a"));
});

test("audit logging writes derived fields and throws on failure", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 201, text: async () => "" };
  };
  const req = {
    principal: { userId: "user-a", role: "owner", tenantId: TENANT_A },
    tenantId: TENANT_A,
    headers: { "user-agent": "test-agent", "x-forwarded-for": "127.0.0.1" },
  };
  await recordAudit(req, { action: "job.created", resourceType: "job", resourceId: "job-1" }, {
    fetchImpl,
    supabaseUrl: "http://example.test",
    serviceKey: "service-key",
  });
  assert.equal(calls.length, 1);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.tenant_id, TENANT_A);
  assert.equal(body.actor_user_id, "user-a");
  assert.equal(body.action, "job.created");
  assert.equal(body.resource_id, "job-1");
  assert.notEqual(body.metadata, undefined);

  const failingFetch = async () => ({ ok: false, status: 500, text: async () => "boom" });
  await assert.rejects(() => recordAudit(req, { action: "job.deleted", resourceType: "job", resourceId: "job-2" }, {
    fetchImpl: failingFetch,
    supabaseUrl: "http://example.test",
    serviceKey: "service-key",
  }), /audit write failed/);
});

test("file validation checks magic bytes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "harrek-file-"));
  const pngPath = path.join(dir, "image.png");
  fs.writeFileSync(pngPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]));
  assert.equal(validateFile(pngPath, "image.png").ok, true);

  const svgPath = path.join(dir, "evil.svg");
  fs.writeFileSync(svgPath, "<svg xmlns='http://www.w3.org/2000/svg'></svg>");
  assert.equal(validateFile(svgPath, "evil.svg").ok, false);

  const txtPath = path.join(dir, "note.txt");
  fs.writeFileSync(txtPath, "hello world");
  assert.equal(validateFile(txtPath, "note.txt").ok, true);
});