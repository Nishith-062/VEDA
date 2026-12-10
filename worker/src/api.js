import fs from "node:fs";
import path from "node:path";

// Talks to the backend's /api/worker endpoints. Every call has a timeout so a sleeping
// free-tier backend or a dropped connection can't hang the worker.
export const createApi = ({ backendUrl, workerToken, workerId }) => {
  const base = `${backendUrl}/api/worker`;
  const headers = { "x-worker-token": workerToken };

  const call = async (p, { json, form, timeoutMs = 90_000 } = {}) => {
    const res = await fetch(base + p, {
      method: "POST",
      headers: json ? { ...headers, "content-type": "application/json" } : headers,
      body: json ? JSON.stringify(json) : form,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (res.status >= 400) {
      const err = new Error(`${p} → ${res.status}: ${data?.message || text}`);
      err.status = res.status;
      throw err;
    }
    return { status: res.status, data };
  };

  return {
    // { job, inputs } or null when there is nothing to do
    claim: async (types) => {
      const { status, data } = await call("/jobs/claim", { json: { workerId, types } });
      return status === 204 ? null : data;
    },
    heartbeat: (jobId) => call(`/jobs/${jobId}/heartbeat`, { json: { workerId } }),
    fail: (jobId, error, retryable = true) =>
      call(`/jobs/${jobId}/fail`, { json: { workerId, error: String(error).slice(0, 500), retryable } }),
    // result is sent as a JSON file (transcripts can be large); filePath is optional media
    complete: async (jobId, result, filePath) => {
      const form = new FormData();
      form.append("workerId", workerId);
      form.append("result", new Blob([JSON.stringify(result ?? {})], { type: "application/json" }), "result.json");
      if (filePath) form.append("file", await fs.openAsBlob(filePath), path.basename(filePath));
      return call(`/jobs/${jobId}/complete`, { form, timeoutMs: 10 * 60_000 });
    },
  };
};
