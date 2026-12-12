// Small typed client for the Go API (reached through the /api proxy).

export interface User {
  id: number;
  email: string;
  name: string;
  isAdmin: boolean;
}

export interface HouseSummary {
  id: string;
  name: string;
  thumbnail: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface House extends HouseSummary {
  data: Record<string, unknown>;
}

export interface Invite {
  id: number;
  email: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
}

/** The user's own settings, the same for all their houses. */
export interface UserSettings {
  /** Build plate of their printer, [x, y] in mm. */
  bed?: [number, number];
  /** The scale they print at, 87 for 1:87. */
  scale?: number;
  /** Room between a window or door insert and its opening, on each side (mm). */
  fit?: number;
  /** Breakaway supports in the window and door holes of a hollow body. */
  supports?: boolean;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public version?: number) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json.error ?? "error", json.message ?? "Something went wrong.", json.version);
  return json as T;
}

export const api = {
  me: () => call<User>("GET", "/api/auth/me"),
  login: (email: string, password: string) => call<User>("POST", "/api/auth/login", { email, password }),
  logout: () => call<void>("POST", "/api/auth/logout"),
  signup: (b: { email: string; password: string; name: string; invite: string }) => call<User>("POST", "/api/auth/signup", b),
  invite: (token: string) => call<{ email: string }>("GET", `/api/invites/${encodeURIComponent(token)}`),

  houses: () => call<HouseSummary[]>("GET", "/api/houses"),
  house: (id: string) => call<House>("GET", `/api/houses/${id}`),
  createHouse: (b: { name: string; data: Record<string, unknown> }) => call<House>("POST", "/api/houses", b),
  updateHouse: (id: string, b: { name?: string; data?: Record<string, unknown>; thumbnail?: string; version: number }) =>
    call<House>("PATCH", `/api/houses/${id}`, b),
  deleteHouse: (id: string) => call<void>("DELETE", `/api/houses/${id}`),
  duplicateHouse: (id: string) => call<House>("POST", `/api/houses/${id}/duplicate`),

  settings: () => call<UserSettings>("GET", "/api/settings"),
  saveSettings: (s: UserSettings) => call<UserSettings>("PUT", "/api/settings", s),

  invites: () => call<Invite[]>("GET", "/api/admin/invites"),
  createInvite: (email: string) => call<{ invite: Invite; link: string }>("POST", "/api/admin/invites", { email }),
  deleteInvite: (id: number) => call<void>("DELETE", `/api/admin/invites/${id}`),
};
