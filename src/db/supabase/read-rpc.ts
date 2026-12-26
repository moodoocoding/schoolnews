import "server-only";

type RpcResponse = {
  status: number;
  data: unknown;
  error: { code?: string; message?: string } | null;
};

const BACKOFF_MS = 250;
const TRANSPORT_ERRORS = new Set([
  "ETIMEDOUT", "ECONNRESET", "ECONNREFUSED", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_SOCKET",
]);

function isTransportError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && typeof error.code === "string" && TRANSPORT_ERRORS.has(error.code)) return true;
  return error instanceof Error && (
    error.name === "TimeoutError" || error.name === "NetworkError" ||
    (error instanceof TypeError && error.message === "fetch failed")
  );
}

function shouldRetry({ status, error }: RpcResponse, timedOut: boolean): boolean {
  const code = error?.code ?? "";
  // A gateway 5xx must not turn a DB validation, lease or missing-function error into a retry.
  if (/^(?:4\d\d$|22|23|28|42|P0001|PGRST[123])/.test(code)) return false;
  if (status >= 500 && status < 600) return true;
  if (timedOut && (status === 0 || (status >= 200 && status < 300 && !error))) return true;
  // PostgREST resolves fetch rejections with status 0 rather than throwing them.
  return status === 0 && (
    TRANSPORT_ERRORS.has(code) ||
    (!code && /^(?:TimeoutError:|NetworkError:|TypeError: (?:fetch failed|terminated))/.test(error?.message ?? ""))
  );
}

export function rpcFailure(
  { status, error }: RpcResponse,
  fallback: "LOOKUP_UNAVAILABLE" | "STATE_AMBIGUOUS",
) {
  const code = status === 401 || status === 403 ? String(status) : error?.code;
  return {
    data: null,
    error: { code: code === "401" || code === "403" || code === "42501" ? code : fallback },
  };
}

/** Only for side-effect-free RPCs. Create a fresh builder and timeout on every attempt. */
export async function readRpc(
  request: (signal: AbortSignal) => PromiseLike<RpcResponse>,
  timeoutMs: number,
  fallback: "LOOKUP_UNAVAILABLE" | "STATE_AMBIGUOUS",
) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const response = await request(signal);
      if (!signal.aborted && response.error === null && response.status >= 200 && response.status < 300) {
        return { data: response.data, error: null };
      }
      if (attempt > 0 || !shouldRetry(response, signal.aborted)) {
        return rpcFailure(response, fallback);
      }
    } catch (error) {
      if (attempt > 0 || (!signal.aborted && !isTransportError(error))) break;
    }
    await new Promise((resolve) => setTimeout(resolve, BACKOFF_MS));
  }
  return { data: null, error: { code: fallback } };
}
