import "server-only";
import { createGoogle } from "@ai-sdk/google";
import { defaultSettingsMiddleware, wrapLanguageModel, type LanguageModelMiddleware } from "ai";
import { GEMINI_FREE_MODEL_CHAIN } from "./gemini-factory";
import { getPublicationDateKst } from "../../contracts";

// Keep the endpoint fixed and never include prompt bodies, responses or request headers in diagnostics.
type Call = {
  model: string; status: number | null; reason?: string; rejectedBeforeGeneration?: true;
  headersMs?: number; firstTextMs?: number; elapsedMs?: number; chunks: number; completed: boolean;
  inputTokens?: number; outputTokens?: number;
};

// Keep the existing structured-output contract. Stream only between the server
// and Gemini, discarding incomplete responses and all non-text content.
function receive(call: Call, start: number): LanguageModelMiddleware {
  return {
    async wrapGenerate({ doStream, params }) {
      try {
        const { stream } = await doStream();
        const reader = stream.getReader();
        const stop = () => { void reader.cancel().catch(() => undefined); };
        const signal = params.abortSignal;
        signal?.addEventListener("abort", stop, { once: true });
        let text = "";
        let id: string | undefined;
        try {
          while (true) {
            signal?.throwIfAborted();
            const { value, done } = await reader.read();
            signal?.throwIfAborted();
            if (done || value.type === "error") throw new Error("INCOMPLETE_STREAM");
            if (value.type === "response-metadata") id = value.id;
            if (value.type === "text-delta" && value.delta) {
              call.firstTextMs ??= Date.now() - start;
              call.chunks++;
              text += value.delta;
              if (text.length > 128_000) throw new Error("OVERSIZED_STREAM");
            }
            if (value.type === "finish") {
              const { usage, finishReason } = value;
              call.inputTokens = usage.inputTokens.total;
              call.outputTokens = usage.outputTokens.total;
              if (!text || finishReason.unified !== "stop" || !usage.inputTokens.total ||
                  !usage.outputTokens.total) throw new Error("INCOMPLETE_STREAM");
              call.completed = true;
              return { content: [{ type: "text", text }], usage, finishReason, warnings: [], response: { id } };
            }
          }
        } finally {
          signal?.removeEventListener("abort", stop);
          stop();
          reader.releaseLock();
        }
      } finally {
        call.elapsedMs = Date.now() - start;
      }
    },
  };
}

export const PRIVATE_CALL_SECONDS = 120;

type Session = { runDate: string; reserve?: () => Promise<void> };
export function privateGemini(apiKey: string, send: typeof fetch = fetch, limit: 1 | 4 = 4, session?: Session) {
  const calls: Call[] = [];
  const today = () => getPublicationDateKst(new Date().toISOString());
  const runDate = session?.runDate ?? today();
  let reservation: Promise<void> | undefined;
  function model(fallback = false) {
    const modelId = GEMINI_FREE_MODEL_CHAIN[fallback ? 1 : 0];
    // A model instance is reused for editor, writer and reviewer. Scope
    // bookkeeping to a single generate call, including when calls overlap.
    const middleware: LanguageModelMiddleware = {
      async wrapGenerate({ params }) {
        const start = Date.now();
        const request: Call = { model: modelId, status: null, chunks: 0, completed: false };
        const inner = wrapLanguageModel({
          model: transport(modelId, request, start),
          middleware: receive(request, start),
        });
        return inner.doGenerate(params);
      },
      async wrapStream() { throw new Error("PRIVATE_STREAM_NOT_EXPOSED"); },
    };
    return {
      modelId,
      model: wrapLanguageModel({
        model: createGoogle({ apiKey })(modelId),
        middleware: [defaultSettingsMiddleware({
          settings: { providerOptions: { google: { thinkingConfig: { thinkingLevel: "minimal" } } } },
        }), middleware],
      }),
    };
  }

  function transport(modelId: string, request: Call, start: number) {
    const google = createGoogle({
      apiKey,
      fetch: async (url, init) => {
        if (String(url) !== "https://generativelanguage.googleapis.com/v1beta/models/" + modelId +
            ":streamGenerateContent?alt=sse" || init?.method !== "POST" || calls.length >= limit) {
          throw new Error("REQUEST_BLOCKED");
        }
        if (today() !== runDate) throw new Error("DATE_CHANGED");
        if (session?.reserve) await (reservation ??= session.reserve());
        // The date, signal or physical allowance may have changed during the exclusive write.
        if (today() !== runDate || calls.length >= limit || init.signal?.aborted) throw new Error("REQUEST_BLOCKED");
        calls.push(request);
        const response = await send(url, { ...init, redirect: "error" });
        request.headersMs = Date.now() - start;
        request.status = response.status;
        if (!response.ok) {
          const detail = await response.clone().json().catch(() => null);
          const reason = detail?.error?.status;
          if (["RESOURCE_EXHAUSTED", "NOT_FOUND", "UNAVAILABLE", "INVALID_ARGUMENT", "PERMISSION_DENIED",
            "UNAUTHENTICATED"].includes(reason)) request.reason = reason;
          if (detail?.error?.code === response.status && !("usageMetadata" in detail) &&
              !("candidates" in detail) &&
              ((response.status === 429 && reason === "RESOURCE_EXHAUSTED") ||
               (response.status === 404 && reason === "NOT_FOUND"))) {
            request.rejectedBeforeGeneration = true;
          }
        }
        return response;
      },
    });
    return google(modelId);
  }

  return {
    calls,
    canRetryEditor() {
      return calls.length === 1 && calls[0].rejectedBeforeGeneration === true;
    },
    model,
  };
}
