import { localUrl, ollamaModel, type ModelOption } from "./providers.ts";

type LocalRequestInit = RequestInit & { targetAddressSpace: "loopback" };
export const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

/** Do not send requests through the hosting server or follow redirects off loopback. */
export function ollamaFetch(baseUrl: string, route: "/api/tags" | "/api/chat", init: RequestInit = {}, fetcher = fetch) {
  const options: LocalRequestInit = {
    ...init,
    mode: "cors",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    targetAddressSpace: "loopback",
  };
  return fetcher(`${localUrl(baseUrl)}${route}`, options);
}

export function ollamaCandidates(value: string) {
  const original = new URL(localUrl(value));
  // Ollama normally listens on IPv4; localhost can resolve to IPv6 first.
  return [...new Set([original.origin, ...["127.0.0.1", "localhost", "[::1]"].map(host => {
    const next = new URL(original);
    next.hostname = host;
    return next.origin;
  })])];
}

export async function loopbackPermission(permissions?: Permissions) {
  if (!permissions) return "unknown";
  for (const name of ["loopback-network", "local-network-access"]) {
    try { return (await permissions.query({ name } as PermissionDescriptor)).state; }
    catch { /* Older browsers do not recognize every permission name. */ }
  }
  return "unknown";
}

export async function discoverOllama(value: string, fetcher = fetch, permissions?: Permissions): Promise<{ baseUrl: string; models: ModelOption[] }> {
  const candidates = ollamaCandidates(value);
  for (let index = 0; index < candidates.length; index++) {
    const baseUrl = candidates[index];
    let response: Response;
    try {
      response = await ollamaFetch(baseUrl, "/api/tags", { signal: AbortSignal.timeout(index === 0 ? 30000 : 5000) }, fetcher);
    } catch {
      // Do not retry a browser permission rejection across multiple addresses.
      if (await loopbackPermission(permissions) === "denied") {
        throw new Error("Browser loopback access is blocked. Open this site's permissions, set Local network / Loopback network access to Allow, then try again.");
      }
      continue;
    }
    if (!response.ok) {
      if (response.status === 403) throw new Error("Ollama rejected this website origin (403). Apply the Ollama setup command below and restart Ollama.");
      throw new Error(`Ollama returned HTTP ${response.status}. Check that the address is an Ollama server.`);
    }
    let data: unknown;
    try { data = await response.json(); }
    catch { throw new Error("The local server did not return Ollama model data. Check the Ollama address."); }
    const entries = (data as { models?: unknown } | null)?.models;
    if (!Array.isArray(entries)) throw new Error("The local server did not return an Ollama model list. Check the Ollama address.");
    const models = entries.flatMap(entry => {
      if (!entry || typeof entry !== "object") return [];
      const name = typeof entry.name === "string" ? entry.name : entry.model;
      return typeof name === "string" && name.trim() ? [ollamaModel({ ...entry, name })] : [];
    });
    if (!models.length) throw new Error("Ollama is reachable, but no models are installed. Run ollama list or ollama pull <model>.");
    return { baseUrl, models: [...new Map(models.map(model => [model.id, model])).values()] };
  }
  throw new Error("Could not reach Ollama on localhost, IPv4 or IPv6. Open the local model-list link below. If it works, allow this site's loopback permission and run the setup command to allow this website origin.");
}
