// The one place that knows where the backend lives and how to talk to it.

// Same origin by default: the Vite dev server proxies /api and /uploads to the backend
// (see vite.config.js). Set VITE_API_URL only when the API lives on another origin.
export const API_URL = (import.meta.env?.VITE_API_URL || "").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, { status = 0, fields = null, data = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    /** Per-field validation messages from a 422 response, if any. */
    this.fields = fields;
    this.data = data;
  }
}

async function request(method, path, { body, form, keepalive } = {}) {
  let response;
  try {
    response = await fetch(API_URL + path, {
      method,
      keepalive,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError("Can't reach the server. Is the backend running?");
  }

  if (response.status === 204) return null;

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON body; handled below through the status code.
  }
  if (!response.ok) {
    throw new ApiError(data?.error || `The server answered with an error (${response.status}).`, {
      status: response.status,
      fields: data?.fields ?? null,
      data,
    });
  }
  return data;
}

export const api = {
  listEntries: () => request("GET", "/api/entries"),
  createEntry: (entry) => request("POST", "/api/entries", { body: entry }),
  updateEntry: (id, patch) => request("PATCH", `/api/entries/${id}`, { body: patch }),
  deleteEntry: (id, { keepalive = false } = {}) => request("DELETE", `/api/entries/${id}`, { keepalive }),

  listTypes: () => request("GET", "/api/types"),
  createType: (type) => request("POST", "/api/types", { body: type }),
  updateType: (id, patch) => request("PATCH", `/api/types/${id}`, { body: patch }),
  deleteType: (id, reassignTo) =>
    request("DELETE", `/api/types/${id}${reassignTo ? `?reassignTo=${reassignTo}` : ""}`),
  orderTypes: (ids) => request("PUT", "/api/types/order", { body: { ids } }),

  getSettings: () => request("GET", "/api/settings"),
  saveSettings: (settings) => request("PUT", "/api/settings", { body: settings }),

  upload: (blob, name) => {
    const form = new FormData();
    form.append("file", blob, name);
    return request("POST", "/api/uploads", { form });
  },

  exportAll: () => request("GET", "/api/export"),
  importAll: (data, mode = "merge") => request("POST", `/api/import?mode=${mode}`, { body: data }),
};

export const imageUrl = (file) => `${API_URL}/uploads/${file}`;
