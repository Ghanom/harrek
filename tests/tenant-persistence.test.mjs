import { test } from "node:test";
import assert from "node:assert/strict";
import { createJobRecord } from "../server/pipeline/job.mjs";
import { saveJob, loadJob, deleteJob, newJobId } from "../server/store.mjs";

const TENANT = `tenant-persist-${Date.now()}`;

test("createJobRecord preserves tenantId", () => {
  const id = newJobId();
  const job = createJobRecord({ id, tenantId: TENANT, brief: "tenant persistence", duration: 4 });
  assert.equal(job.id, id);
  assert.equal(job.tenantId, TENANT);
});

test("saveJob accepts a job created by createJobRecord", () => {
  const id = newJobId();
  const job = createJobRecord({ id, tenantId: TENANT, brief: "tenant persistence", duration: 4 });
  saveJob(job);
  const loaded = loadJob(id, TENANT);
  assert.ok(loaded);
  assert.equal(loaded.tenantId, TENANT);
  deleteJob(id, TENANT);
});

test("missing tenant handling remains intentional", () => {
  const id = newJobId();
  const job = createJobRecord({ id, brief: "no tenant", duration: 4 });
  assert.equal(job.tenantId, null);
  assert.throws(() => saveJob(job), /tenant_id required/);
});

test("legacy callers can still create a record without a tenant", () => {
  const id = newJobId();
  const job = createJobRecord({ id, brief: "legacy caller", duration: 4 });
  assert.equal(job.id, id);
  assert.equal(job.status, "queued");
  assert.equal(job.tenantId, null);
});
