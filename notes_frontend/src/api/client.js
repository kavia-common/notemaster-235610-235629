/**
 * Notes API client.
 * Uses fetch with JSON and provides convenience methods matching the backend REST API.
 */

const DEFAULT_TIMEOUT_MS = 15000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    (async () => {
      await sleep(timeoutMs);
      throw new Error("Request timed out");
    })(),
  ]);
}

// PUBLIC_INTERFACE
export function getApiBaseUrl() {
  /** Returns the base URL for the backend API (no trailing slash). */
  // CRA exposes env vars prefixed with REACT_APP_
  const fromEnv = process.env.REACT_APP_API_BASE_URL;
  if (fromEnv && typeof fromEnv === "string") return fromEnv.replace(/\/$/, "");
  // Default for local dev (frontend on 3000, backend typically on 3001)
  return "http://localhost:3001";
}

async function request(path, { method = "GET", query, body, signal } = {}) {
  const baseUrl = getApiBaseUrl();
  const url = new URL(`${baseUrl}${path}`);

  if (query && typeof query === "object") {
    Object.entries(query).forEach(([k, v]) => {
      if (v === undefined || v === null || v === "") return;
      if (Array.isArray(v)) {
        v.forEach((item) => url.searchParams.append(k, String(item)));
      } else {
        url.searchParams.set(k, String(v));
      }
    });
  }

  const headers = { Accept: "application/json" };
  const init = { method, headers, signal };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const res = await withTimeout(fetch(url.toString(), init), DEFAULT_TIMEOUT_MS);

  const contentType = res.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await res.json().catch(() => null) : await res.text().catch(() => "");

  if (!res.ok) {
    const msg =
      (payload && payload.detail && (typeof payload.detail === "string" ? payload.detail : JSON.stringify(payload.detail))) ||
      (typeof payload === "string" && payload) ||
      `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.payload = payload;
    throw err;
  }

  return payload;
}

/**
 * NOTE:
 * Backend OpenAPI served at /openapi.json currently only exposes "/" in this environment snapshot.
 * The client below implements the expected notes API shape for this app:
 * - GET    /notes              (list; supports q, tag)
 * - POST   /notes              (create)
 * - GET    /notes/:id          (get)
 * - PUT    /notes/:id          (update)
 * - DELETE /notes/:id          (delete)
 *
 * If your backend differs, adjust these paths to match.
 */

// PUBLIC_INTERFACE
export const NotesApi = {
  /** Lists notes, optionally filtered by full-text query and/or tag. */
  async listNotes({ q, tag } = {}) {
    return request("/notes", { method: "GET", query: { q, tag } });
  },

  /** Creates a note. Expected body: { title, content, tags?: string[] } */
  async createNote({ title, content, tags }) {
    return request("/notes", { method: "POST", body: { title, content, tags } });
  },

  /** Fetch a single note by id. */
  async getNote(id) {
    return request(`/notes/${encodeURIComponent(id)}`, { method: "GET" });
  },

  /** Updates a note by id. Expected body: { title, content, tags?: string[] } */
  async updateNote(id, { title, content, tags }) {
    return request(`/notes/${encodeURIComponent(id)}`, { method: "PUT", body: { title, content, tags } });
  },

  /** Deletes a note by id. */
  async deleteNote(id) {
    return request(`/notes/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};
