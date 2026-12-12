// Local language model through Ollama's HTTP API (https://ollama.com), free and offline.

export const pingOllama = async (url) => {
  try {
    const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(5000) });
    return res.ok ? (await res.json()).models?.map((m) => m.name) || [] : null;
  } catch {
    return null;
  }
};

// Asks the model for JSON matching `schema` (Ollama structured outputs). Validates with
// `isValid` and retries once, since small models occasionally return a wrong shape.
export const chatJson = async ({ url, model, system, prompt, schema, isValid, signal }) => {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${url}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        format: schema,
        options: { temperature: 0.2, num_ctx: 8192 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
      signal,
    });
    if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = await res.json();
    try {
      const parsed = JSON.parse(body.message?.content || "");
      if (!isValid || isValid(parsed)) return parsed;
      lastError = new Error("Model returned JSON in the wrong shape");
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
};
