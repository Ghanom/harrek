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
