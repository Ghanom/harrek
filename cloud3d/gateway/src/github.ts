export interface GhEnv {
  GITHUB_TOKEN?: string;
  GITHUB_OWNER?: string;
  GITHUB_REPO?: string;
}

export function ghOwner(env: GhEnv): string { return env.GITHUB_OWNER || "Ghanom"; }
export function ghRepo(env: GhEnv): string { return env.GITHUB_REPO || "harrek"; }

export async function ghFetch(env: GhEnv, path: string, init?: RequestInit): Promise<Response> {
  const token = env.GITHUB_TOKEN || "";
  return fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "harrek-mcp",
      ...(init?.headers || {}),
    },
  });
}

export async function ghDispatch(env: GhEnv, workflow: string, inputs: Record<string, unknown>): Promise<void> {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  const res = await ghFetch(env, `/repos/${owner}/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main", inputs }),
  });
  if (!res.ok) throw new Error(`dispatch ${workflow} failed: ${res.status} ${await res.text()}`);
}

export async function ghFindRun(env: GhEnv, workflow: string, jobId: string, afterMs: number): Promise<number | null> {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  const res = await ghFetch(env, `/repos/${owner}/${repo}/actions/workflows/${workflow}/runs?event=workflow_dispatch&per_page=30`);
  if (!res.ok) return null;
  const data = await res.json() as { workflow_runs?: Array<{ id: number; created_at: string; display_title?: string; name?: string }> };
  const runs = data.workflow_runs || [];
  // Prefer the run whose title contains the jobId we dispatched.
  for (const r of runs) {
    const title = String(r.display_title ?? r.name ?? "");
    if (jobId && title.includes(jobId)) return r.id;
  }
  // Fall back to the first run created after dispatch (never an older run).
  for (const r of runs) {
    if (new Date(r.created_at).getTime() >= afterMs - 5000) return r.id;
  }
  return null;
}

export async function ghLatestRun(env: GhEnv, workflow: string, afterMs: number): Promise<number | null> {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  const res = await ghFetch(env, `/repos/${owner}/${repo}/actions/workflows/${workflow}/runs?event=workflow_dispatch&per_page=10`);
  if (!res.ok) return null;
  const data = await res.json() as { workflow_runs?: Array<{ id: number; created_at: string }> };
  const runs = data.workflow_runs || [];
  for (const r of runs) {
    if (new Date(r.created_at).getTime() >= afterMs - 5000) return r.id;
  }
  return runs[0]?.id ?? null;
}

export async function ghRun(env: GhEnv, runId: number): Promise<{ status: string; conclusion: string | null; display_title: string | null }> {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  const res = await ghFetch(env, `/repos/${owner}/${repo}/actions/runs/${runId}`);
  if (!res.ok) throw new Error(`get run failed: ${res.status}`);
  const d = await res.json() as { status: string; conclusion: string | null; display_title?: string };
  return { status: d.status, conclusion: d.conclusion, display_title: d.display_title ?? null };
}

export async function ghReadFile(env: GhEnv, path: string): Promise<{ content: string; sha: string }> {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  const res = await ghFetch(env, `/repos/${owner}/${repo}/contents/${path}`);
  if (!res.ok) throw new Error(`read file failed: ${res.status} ${await res.text()}`);
  const d = await res.json() as { content: string; sha: string; encoding: string };
  const content = d.encoding === "base64" ? atob(d.content.replace(/\n/g, "")) : d.content;
  return { content, sha: d.sha };
}

export async function ghWriteFile(env: GhEnv, path: string, content: string, message: string): Promise<void> {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  let sha: string | undefined;
  try {
    const cur = await ghReadFile(env, path);
    sha = cur.sha;
  } catch {
    // file may not exist
  }
  const body: Record<string, unknown> = {
    message,
    content: btoa(unescape(encodeURIComponent(content))),
    branch: "main",
  };
  if (sha) body.sha = sha;
  const res = await ghFetch(env, `/repos/${owner}/${repo}/contents/${path}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`write file failed: ${res.status} ${await res.text()}`);
}

export async function ghDeleteFile(env: GhEnv, path: string, message: string): Promise<void> {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  const cur = await ghReadFile(env, path);
  const res = await ghFetch(env, `/repos/${owner}/${repo}/contents/${path}`, {
    method: "DELETE",
    body: JSON.stringify({ message, sha: cur.sha, branch: "main" }),
  });
  if (!res.ok) throw new Error(`delete file failed: ${res.status} ${await res.text()}`);
}

export async function ghListDir(env: GhEnv, path: string): Promise<Array<{ name: string; type: string }>> {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  const res = await ghFetch(env, `/repos/${owner}/${repo}/contents/${path}`);
  if (!res.ok) throw new Error(`list dir failed: ${res.status} ${await res.text()}`);
  const d = await res.json();
  if (!Array.isArray(d)) throw new Error("not a directory");
  return d.map((x: any) => ({ name: x.name, type: x.type }));
}

export function releaseAssetUrl(env: GhEnv, tag: string, asset: string): string {
  const owner = ghOwner(env);
  const repo = ghRepo(env);
  return `https://github.com/${owner}/${repo}/releases/download/${tag}/${asset}`;
}