import { configuredDestination, canConnectApi, type ApiDestination } from "./custom-provider.ts";
import { providerNames } from "./providers.ts";

export type SavedApi = ApiDestination & {secret: string; model: string};

// Only call on authenticated, decrypted data. Never infer an endpoint from a saved secret.
export function readSavedApi(raw: unknown): SavedApi | undefined {
  if (!raw || typeof raw !== "object") return;
  const item = raw as SavedApi;
  if (!Object.hasOwn(providerNames, item.kind) || typeof item.base !== "string" ||
      typeof item.secret !== "string" || typeof item.model !== "string") return;
  const destination = configuredDestination(item.kind, item.label, item.base);
  if (!destination || destination.base !== item.base || !canConnectApi(destination, item.secret)) return;
  return {...destination, secret:item.secret, model:item.model};
}
export function matchesApi(saved: SavedApi | undefined, current: ApiDestination | null) {
  return !!saved && saved.kind === current?.kind && saved.base === current.base;
}
