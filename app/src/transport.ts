export const demoMode = import.meta.env.MODE !== "live";
export const mapsEnabled = !demoMode && import.meta.env.VITE_ENABLE_MAPS === "true";
export const storageKey = (key: string) => `mh-ui-${demoMode ? "demo" : "live"}-${key}-v1`;

export async function healthFetch(path: string, init?: RequestInit): Promise<Response> {
  if (demoMode) {
    const { demoResponse } = await import("./demo");
    return demoResponse(path, init);
  }
  return fetch(path, { ...init, mode: "same-origin", cache: "no-store", redirect: "error" });
}
