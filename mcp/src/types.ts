export interface Env {
  STATE: KVNamespace;
  GATEWAY_TOKEN?: string;
  MCP_TOKEN?: string;
  GITHUB_TOKEN?: string;
  GITHUB_OWNER?: string;
  GITHUB_REPO?: string;
  RUNPOD_API_KEY?: string;
  RUNPOD_MOCK?: string;
  RUNPOD_API_BASE?: string;
  CLOUD3D_IMAGE?: string;
  IDLE_POD_MINUTES?: string;
}

export type PodStatus =
  | "PROVISIONING"
  | "STARTING"
  | "RUNNING"
  | "EXITED"
  | "ERROR"
  | "TERMINATED"
  | (string & {});

export interface PodInfo {
  id: string;
  name: string;
  status: PodStatus;
  gpuId: string;
  costPerHrUsd: number;
  createdAt: string;
  startedAt: string | null;
  stopAt: string | null;
  proxyUrl: string;
  raw?: unknown;
}

export interface PodSpec {
  name: string;
  image: string;
  gpuId: string;
  ports: string[];
  env: Record<string, string>;
  stopAt: string;
  terminateOnExit: boolean;
  diskGb: number;
}

export interface Balance {
  balanceAmount: number;
  billingMode: string;
}

/** Stored in KV as `pod:<pod_id>`. */
export interface PodRecord {
  id: string;
  token: string;
  gpu: string;
  gpuId: string;
  image: string;
  createdAt: number;
  maxMinutes: number;
  expiresAt: number;
  budgetCapUsd?: number;
  approxHrUsd: number;
  lastJobAt?: number;
  lastJobId?: string;
  terminated?: boolean;
  terminatedAt?: number;
  status?: PodStatus;
}

/** Stored in KV as `job:<job_id>`. */
export interface JobRecord {
  jobId: string;
  podId: string;
  kind: "animation" | "still";
  prompt: string;
  script?: string;
  params: {
    resolution: string;
    seconds: number;
    samples: number;
    fps: number;
    frames: number;
  };
  status: "running" | "succeeded" | "failed";
  createdAt: number;
  finishedAt?: number;
  elapsedSeconds?: number;
  outputDir: string;
  files?: OutputFile[];
  error?: string;
  podResult?: unknown;
  stopMode?: "stop" | "terminate";
  podStopped?: boolean;
}

export interface OutputFile {
  name: string;
  path: string;
  size_bytes?: number;
  /** Pod MCP endpoint (real pod) or fake link (mock). */
  url?: string;
  /** Real pods: use the MCP tool `download_file` on this endpoint. */
  mcp_url?: string;
  download_tool?: string;
  session_id?: string;
}

export interface ToolErrorText {
  error: string;
}

export class GatewayError extends Error {
  constructor(message: string, public readonly code = "gateway_error") {
    super(message);
    this.name = "GatewayError";
  }
}
