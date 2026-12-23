// DATA_CONTRACTS §§9.1–9.2. This server route is intentionally not a proxy.
export const dynamic = "force-dynamic";
const origin = "http://127.0.0.1:8000";
const headers = { "Cache-Control": "no-store", "Contract-Version": "2.2.0" };
type HealthResponse = { status: "ok" };
type ConnectionSnapshot = { connected: boolean };

function isHealth(value: unknown): value is HealthResponse {
  return typeof value === "object" && value !== null &&
    Object.keys(value).length === 1 && "status" in value && value.status === "ok";
}

async function probe(signal: AbortSignal): Promise<boolean> {
  const configured = process.env.INTERIORLENS_BACKEND_ORIGIN ?? origin;
  if (configured !== origin || signal.aborted) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  const cancel = () => controller.abort();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const response = await fetch(origin + "/health", {
      method: "GET",
      headers: { "Contract-Version": "2.1.0" },
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    });
    if (response.status !== 200 || !response.body ||
        response.headers.get("contract-version") !== "2.1.0" ||
        response.headers.get("cache-control") !== "no-store" ||
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return false;
    }

    // Bound the decoded payload even if the upstream omits Content-Length.
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 1024) return false;
      text += decoder.decode(value, { stream: true });
    }
    return isHealth(JSON.parse(text + decoder.decode()));
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    controller.abort();
  }
}

export async function GET(request: Request): Promise<Response> {
  const version = request.headers.get("contract-version");
  if (new URL(request.url).search || request.body ||
      (version !== null && version !== headers["Contract-Version"])) {
    return Response.json({ error: {
      code: "INVALID_REQUEST", message: "Use GET without parameters and version 2.2.0.",
      correlationId: crypto.randomUUID(), recoverable: true,
    } }, { status: 400, headers });
  }
  const snapshot: ConnectionSnapshot = { connected: await probe(request.signal) };
  return Response.json(snapshot, { headers });
}

export function POST() {
  return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
}

export { POST as PUT, POST as DELETE, POST as PATCH, POST as HEAD, POST as OPTIONS };
