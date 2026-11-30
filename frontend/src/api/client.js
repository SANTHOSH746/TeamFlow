import axios from "axios";
import { setUser, store } from "../store";

export const api = axios.create({ baseURL: "/api/v1", withCredentials: true });
let token;
let refreshRequest;
let sessionRevision = 0;

export function acceptSession(data) {
  sessionRevision++;
  token = data?.access_token;
  store.dispatch(setUser(data?.user ?? null));
}

export function restoreSession() {
  if (!refreshRequest) {
    const expectedRevision = sessionRevision;
    refreshRequest = api
      .post("/auth/refresh", {}, { headers: { "X-TeamFlow-CSRF": "1" } })
      .then(({ data }) => {
        if (expectedRevision === sessionRevision) acceptSession(data);
        return !!token;
      })
      .catch(() => {
        if (expectedRevision === sessionRevision) acceptSession(null);
        return !!token;
      })
      .finally(() => {
        refreshRequest = undefined;
      });
  }
  return refreshRequest;
}

api.interceptors.request.use((config) => {
  if (token) config.headers.Authorization = "Bearer " + token;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    if (
      error.response?.status !== 401 ||
      !config ||
      config.url.startsWith("/auth/") ||
      config.retried
    ) {
      throw error;
    }
    config.retried = true;
    if (token && config.headers.Authorization !== "Bearer " + token)
      return api(config);
    if (await restoreSession()) return api(config);
    throw error;
  },
);

export async function signOut() {
  await api.post("/auth/logout", {}, { headers: { "X-TeamFlow-CSRF": "1" } });
  acceptSession(null);
}

export function describe(error) {
  const detail = error.response?.data?.detail;
  if (Array.isArray(detail))
    return detail.map((item) => item.loc.at(-1) + " · " + item.msg).join(" | ");
  return typeof detail === "string"
    ? detail
    : "Unable to reach TeamFlow. Please try again.";
}
