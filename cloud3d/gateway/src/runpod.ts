/**
 * RunPod REST API v2 client.
 *
 * Two implementations with the exact same `RunpodClient` interface:
 *  - RealRunpodClient: https://api.runpod.io/v2 with `Authorization: Bearer $RUNPOD_API_KEY`
 *  - MockRunpodClient: RUNPOD_MOCK=1, no network, pod state kept in KV under `mock:pod:<id>`
 *
 * Flip with the RUNPOD_MOCK env var; nothing else changes.
 */
import type { Balance, Env, PodInfo, PodSpec, PodStatus } from "./types";
import { GatewayError } from "./types";

export const POD_PORT = 21849;
export const MOCK_POD_PREFIX = "mock:pod:";

export interface RunpodClient {
  readonly mock: boolean;
  createPod(spec: PodSpec): Promise<PodInfo>;
  getPod(id: string): Promise<PodInfo | null>;
  listPods(): Promise<PodInfo[]>;
  startPod(id: string, stopAt?: string): Promise<PodInfo>;
  stopPod(id: string): Promise<PodInfo>;
  terminatePod(id: string): Promise<void>;
  getBalance(): Promise<Balance | null>;
  podBaseUrl(podId: string): string;
}

export function isMock(env: Env): boolean {
  return String(env.RUNPOD_MOCK ?? "0") === "1" || String(env.RUNPOD_MOCK ?? "").toLowerCase() === "true";
}

export function podProxyUrl(podId: string): string {
  return `https://${podId}-${POD_PORT}.proxy.runpod.net`;
}

export function createRunpodClient(env: Env): RunpodClient {
  return isMock(env) ? new MockRunpodClient(env) : new RealRunpodClient(env);
}

function randomId(prefix: string, len = 10): string {
  const bytes = new Uint8Array(Math.ceil(len / 2));
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}${hex.slice(0, len)}`;
}

// ---------------------------------------------------------------- real client
interface RawPod {
  id?: string;
  name?: string;
  status?: string;
  cost?: number;
  createdAt?: string;
  startedAt?: string | null;
  stopAt?: string | null;
  gpu?: { id?: string; count?: number };
}

export class RealRunpodClient implements RunpodClient {
  readonly mock = false;
  private readonly base: string;
  private readonly apiKey: string;

  constructor(private readonly env: Env) {
    this.base = (env.RUNPOD_API_BASE ?? "https://api.runpod.io").replace(/\/$/, "");
    this.apiKey = env.RUNPOD_API_KEY ?? "";
  }

  private async request(method: string, path: string, body?: unknown): Promise<Response> {
    if (!this.apiKey) {
      throw new GatewayError("RUNPOD_API_KEY is not configured on the gateway", "runpod_not_configured");
    }
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return res;
  }

  private async errorFrom(res: Response, what: string): Promise<GatewayError> {
    let detail = "";
    try {
      const text = await res.text();
      detail = text.slice(0, 400);
    } catch {
      // ignore
    }
    return new GatewayError(`RunPod ${what} failed: HTTP ${res.status}${detail ? ` ${detail}` : ""}`, "runpod_api_error");
  }

  private toPod(raw: RawPod, fallbackGpuId = ""): PodInfo {
    const id = String(raw.id ?? "");
    return {
      id,
      name: String(raw.name ?? "cloud3d"),
      status: String(raw.status ?? "PROVISIONING") as PodStatus,
      gpuId: String(raw.gpu?.id ?? fallbackGpuId),
      costPerHrUsd: typeof raw.cost === "number" ? raw.cost : 0,
      createdAt: String(raw.createdAt ?? new Date().toISOString()),
      startedAt: raw.startedAt ?? null,
      stopAt: raw.stopAt ?? null,
      proxyUrl: podProxyUrl(id),
      raw,
    };
  }

  async createPod(spec: PodSpec): Promise<PodInfo> {
    const res = await this.request("POST", "/v2/pods", {
      name: spec.name,
      image: spec.image,
      gpu: { id: spec.gpuId, count: 1 },
      ports: spec.ports,
      env: spec.env,
      disk: spec.diskGb,
      stopAt: spec.stopAt,
      terminateOnExit: spec.terminateOnExit,
    });
    if (res.status !== 201 && res.status !== 200) throw await this.errorFrom(res, "create pod");
    const raw = (await res.json()) as RawPod;
    return this.toPod(raw, spec.gpuId);
  }

  async getPod(id: string): Promise<PodInfo | null> {
    const res = await this.request("GET", `/v2/pods/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw await this.errorFrom(res, "get pod");
    return this.toPod((await res.json()) as RawPod);
  }

  async listPods(): Promise<PodInfo[]> {
    const res = await this.request("GET", "/v2/pods");
    if (!res.ok) throw await this.errorFrom(res, "list pods");
    const body = (await res.json()) as unknown;
    const list = Array.isArray(body)
      ? (body as RawPod[])
      : Array.isArray((body as { pods?: RawPod[] }).pods)
        ? ((body as { pods: RawPod[] }).pods)
        : Array.isArray((body as { items?: RawPod[] }).items)
          ? ((body as { items: RawPod[] }).items)
          : [];
    return list.map((p) => this.toPod(p));
  }

  async startPod(id: string, stopAt?: string): Promise<PodInfo> {
    const payload: Record<string, unknown> = { action: "start" };
    if (stopAt) payload.stopAt = stopAt;
    const res = await this.request("POST", `/v2/pods/${encodeURIComponent(id)}/action`, payload);
    if (!res.ok) throw await this.errorFrom(res, "start pod");
    const raw = (await res.json()) as RawPod;
    if (raw && typeof raw === "object" && "id" in raw) return this.toPod(raw);
    return (await this.getPod(id))!;
  }

  async stopPod(id: string): Promise<PodInfo> {
    const res = await this.request("POST", `/v2/pods/${encodeURIComponent(id)}/action`, { action: "stop" });
    if (!res.ok) throw await this.errorFrom(res, "stop pod");
    const raw = (await res.json()) as RawPod;
    if (raw && typeof raw === "object" && "id" in raw) return this.toPod(raw);
    return (await this.getPod(id)) ?? {
      id,
      name: "cloud3d",
      status: "EXITED",
      gpuId: "",
      costPerHrUsd: 0,
      createdAt: new Date().toISOString(),
      startedAt: null,
      stopAt: null,
      proxyUrl: podProxyUrl(id),
    };
  }

  async terminatePod(id: string): Promise<void> {
    const res = await this.request("DELETE", `/v2/pods/${encodeURIComponent(id)}`);
    if (res.status === 204 || res.status === 200 || res.status === 404) return;
    throw await this.errorFrom(res, "terminate pod");
  }

  async getBalance(): Promise<Balance | null> {
    // Balance needs the `billing:read` scope; if the key lacks it, just report null.
    try {
      const res = await this.request("GET", "/v2/billing/balance");
      if (!res.ok) return null;
      const body = (await res.json()) as Partial<Balance>;
      if (typeof body.balanceAmount !== "number") return null;
      return { balanceAmount: body.balanceAmount, billingMode: String(body.billingMode ?? "UNKNOWN") };
    } catch {
      return null;
    }
  }

  podBaseUrl(podId: string): string {
    return podProxyUrl(podId);
  }
}

// ---------------------------------------------------------------- mock client
export class MockRunpodClient implements RunpodClient {
  readonly mock = true;

  constructor(private readonly env: Env) {}

  private key(id: string): string {
    return `${MOCK_POD_PREFIX}${id}`;
  }

  private async save(pod: PodInfo): Promise<void> {
    await this.env.STATE.put(this.key(pod.id), JSON.stringify(pod));
  }

  async createPod(spec: PodSpec): Promise<PodInfo> {
    const now = new Date().toISOString();
    const id = randomId("pod_mock_");
    const pod: PodInfo = {
      id,
      name: spec.name,
      status: "RUNNING",
      gpuId: spec.gpuId,
      costPerHrUsd: mockHourlyPrice(spec.gpuId),
      createdAt: now,
      startedAt: now,
      stopAt: spec.stopAt,
      proxyUrl: podProxyUrl(id),
      raw: { mock: true },
    };
    await this.save(pod);
    return pod;
  }

  async getPod(id: string): Promise<PodInfo | null> {
    return (await this.env.STATE.get(this.key(id), "json")) as PodInfo | null;
  }

  async listPods(): Promise<PodInfo[]> {
    const list = await this.env.STATE.list({ prefix: MOCK_POD_PREFIX });
    const pods: PodInfo[] = [];
    for (const k of list.keys) {
      const pod = (await this.env.STATE.get(k.name, "json")) as PodInfo | null;
      if (pod) pods.push(pod);
    }
    return pods;
  }

  async startPod(id: string, stopAt?: string): Promise<PodInfo> {
    const pod = await this.getPod(id);
    if (!pod) throw new GatewayError(`mock pod ${id} not found`, "pod_not_found");
    pod.status = "RUNNING";
    pod.startedAt = new Date().toISOString();
    if (stopAt) pod.stopAt = stopAt;
    await this.save(pod);
    return pod;
  }

  async stopPod(id: string): Promise<PodInfo> {
    const pod = await this.getPod(id);
    if (!pod) throw new GatewayError(`mock pod ${id} not found`, "pod_not_found");
    pod.status = "EXITED";
    await this.save(pod);
    return pod;
  }

  async terminatePod(id: string): Promise<void> {
    await this.env.STATE.delete(this.key(id));
  }

  async getBalance(): Promise<Balance | null> {
    return { balanceAmount: 42.18, billingMode: "MOCK" };
  }

  podBaseUrl(podId: string): string {
    return podProxyUrl(podId);
  }
}

function mockHourlyPrice(gpuId: string): number {
  const s = gpuId.toLowerCase();
  if (s.includes("4090")) return 0.69;
  if (s.includes("3090")) return 0.46;
  if (s.includes("a5000")) return 0.49;
  if (s.includes("a6000")) return 0.79;
  return 0.69;
}
