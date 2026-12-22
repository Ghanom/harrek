// OpenRouter client (OpenAI-compatible chat completions). The API key comes from env / .env only.
import { getConfig } from "../env.mjs";

export class OpenRouterError extends Error {
  constructor(message, meta = {}) {
    super(message);
    this.name = "OpenRouterError";
    this.meta = meta;
  }
}

function parseJsonLoose(text) {
  if (typeof text !== "string" || !text.trim()) throw new OpenRouterError("empty model response");
  let t = text.trim();
  // Strip code fences if the model ignored the JSON-only instruction.
  t = t.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf("{");
    const end = t.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch {
        /* fallthrough */
      }
    }
    throw new OpenRouterError("model response is not valid JSON");
  }
}

async function callModel(model, messages, { temperature = 0.55, maxTokens = 8000, timeoutMs = 120000, reasoningEffort } = {}) {
  const cfg = getConfig();
  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    response_format: { type: "json_object" },
  };
  // Free reasoning models otherwise burn a lot of tokens (and time) thinking before writing HTML.
  if (reasoningEffort === "off" || reasoningEffort === false) body.reasoning = { enabled: false };
  else if (reasoningEffort) body.reasoning = { effort: reasoningEffort };
  const send = async () => {
    try {
      return await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.openrouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "http://localhost:3001",
          "X-Title": "Harrek Motion Studio",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new OpenRouterError(`network error calling OpenRouter: ${err.message}`);
    }
  };
  let res = await send();
  let text = await res.text();
  // Some endpoints (e.g. z-ai/glm-5.3:free) require reasoning and reject enabled:false; retry with their default.
  if (!res.ok && res.status === 400 && body.reasoning && /reasoning is mandatory/i.test(text)) {
    delete body.reasoning;
    res = await send();
    text = await res.text();
  }
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      const j = JSON.parse(text);
      detail = j?.error?.message || detail;
    } catch {
      /* keep raw */
    }
    throw new OpenRouterError(`OpenRouter ${res.status} for ${model}: ${detail}`, { status: res.status, model });
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new OpenRouterError("OpenRouter returned a non-JSON envelope");
  }
  const content = json?.choices?.[0]?.message?.content;
  const data = parseJsonLoose(typeof content === "string" ? content : JSON.stringify(content));
  return { data, model: json.model || model, usage: json.usage || null, provider: "openrouter" };
}

async function callGemini(model, messages, { temperature = 0.55, maxTokens = 8000, timeoutMs = 120000 } = {}) {
  const cfg = getConfig();
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: typeof m.content === "string" ? m.content : JSON.stringify(m.content) }] }));
  const body = {
    contents,
    generationConfig: { temperature, maxOutputTokens: maxTokens, responseMimeType: "application/json" },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  let res;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": cfg.geminiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new OpenRouterError(`network error calling Gemini: ${err.message}`);
  }
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      const j = JSON.parse(text);
      detail = j?.error?.message || detail;
    } catch {
      /* keep raw */
    }
    throw new OpenRouterError(`Gemini ${res.status} for ${model}: ${detail}`, { status: res.status, model });
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new OpenRouterError("Gemini returned a non-JSON envelope");
  }
  const parts = json?.candidates?.[0]?.content?.parts || [];
  const content = parts.map((p) => p.text || "").join("");
  const data = parseJsonLoose(content);
  return { data, model: json.modelVersion || model, usage: json.usageMetadata || null, provider: "gemini" };
}

/** Calls the primary model, then the fallback models. Returns {data, model, usage}. */
export async function callOpenRouter(messages, opts = {}) {
  const cfg = getConfig();
  if (!cfg.hasLLMKey) throw new OpenRouterError("no LLM key set (OPENROUTER_API_KEY or GEMINI_API_KEY)");
  const geminiModels = cfg.hasGeminiKey ? [cfg.geminiModel, cfg.geminiFallbackModel].filter((m, i, a) => m && a.indexOf(m) === i) : [];
  const errors = [];
  for (const model of geminiModels) {
    try {
      return await callGemini(model, messages, opts);
    } catch (err) {
      errors.push(`${model}: ${err.message}`);
    }
  }
  if (!cfg.openrouterKey) throw new OpenRouterError(`all models failed — ${errors.join(" | ")}`);
  // Built-in last resort: free models that stayed available when the configured ones were degraded/rate-limited.
  const BUILTIN_EXTRA = [
    "nvidia/nemotron-3.5-lightning:free",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
    "nvidia/nemotron-3.5-super-vl:free",
    "prime-intellect/intellect-4:free",
    "~recursive/flint-latest:free",
  ];
  const models = [cfg.model, cfg.fallbackModel, ...(cfg.extraModels || []), ...BUILTIN_EXTRA].filter((m, i, a) => m && a.indexOf(m) === i);
  for (const model of models) {
    try {
      return await callModel(model, messages, opts);
    } catch (err) {
      errors.push(`${model}: ${err.message}`);
    }
  }
  throw new OpenRouterError(`all models failed — ${errors.join(" | ")}`);
}
