import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { getPublicationDateKst } from "../../contracts";
import { assertPromptWithinModelTokenLimit } from "../../prompts";
import { parseModelUsage } from "../../pipeline/generation/generation-support";
import { conservativePaidTierEstimator, reservationForPayload } from "./gemini-factory";
import { PRIVATE_CALL_SECONDS, privateGemini } from "./private-gemini";
import { PRODUCTION_GENERATION_BUDGET as limits } from "../ops/configured-supabase-automation";

export type WeeklyCall = {
  task: "select" | "draft" | "edit_and_check" | "recheck";
  instructions: string;
  input: unknown;
  schema: z.ZodType;
  maxOutput: number;
};
export type WeeklyInvoker = (request: WeeklyCall) => Promise<unknown>;

export class WeekStop extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const freshUsage = () => ({ input: 0, output: 0, estimatedUsd: 0, unpriced: false });
export function planWeeklyRequest(step: WeeklyCall, usage = freshUsage()) {
  const prompt = JSON.stringify(step.input);
  const payload = step.instructions + "\n" + prompt;
  assertPromptWithinModelTokenLimit(payload);
  const remaining = limits.maxOutputTokens - usage.output;
  const keep = step.task === "edit_and_check" ? 300 : 0;
  const maxOutputTokens = Math.min(step.maxOutput, remaining - keep);
  if (maxOutputTokens < 150 || usage.unpriced) throw new WeekStop("BUDGET_EXCEEDED");
  const reserve = reservationForPayload(payload, maxOutputTokens);
  if (
    reserve.costUsd + usage.estimatedUsd > limits.maxEstimatedCostUsd ||
    reserve.inputTokens + usage.input > limits.maxInputTokens
  )
    throw new WeekStop("BUDGET_EXCEEDED");
  return { prompt, maxOutputTokens, reserve };
}

/** One bounded experiment, no publishing or database capabilities. */
export function weeklyRequests(apiKey: string, signal: AbortSignal, send: typeof fetch = fetch) {
  const connection = privateGemini(apiKey, send);
  const usage = freshUsage();
  const date = getPublicationDateKst(new Date().toISOString());
  const tasks: WeeklyCall["task"][] = [];
  let fallback = false;
  const invoke: WeeklyInvoker = async (step) => {
    if (date !== getPublicationDateKst(new Date().toISOString())) throw new WeekStop("DATE_CHANGED");
    if (tasks.length >= limits.maxModelCalls) throw new WeekStop("BUDGET_EXCEEDED");
    const { prompt, maxOutputTokens, reserve } = planWeeklyRequest(step, usage);
    signal.throwIfAborted();
    const timeout = AbortSignal.timeout(PRIVATE_CALL_SECONDS * 1000);
    tasks.push(step.task);
    try {
      const response = await generateText({
        model: connection.model(fallback).model,
        instructions: step.instructions,
        prompt,
        output: Output.object({ schema: step.schema }),
        maxRetries: 0,
        maxOutputTokens,
        abortSignal: AbortSignal.any([signal, timeout]),
      });
      const tokens = parseModelUsage(response.usage);
      usage.input += tokens.inputTokens;
      usage.output += tokens.outputTokens;
      usage.estimatedUsd += conservativePaidTierEstimator(tokens);
      if (tokens.inputTokens > reserve.inputTokens || tokens.outputTokens > maxOutputTokens) {
        throw new WeekStop("RESERVATION_EXCEEDED");
      }
      return response.output;
    } catch (error) {
      if (error instanceof WeekStop) throw error;
      if (step.task === "select" && !fallback && connection.canRetryEditor()) {
        fallback = true;
        return invoke(step);
      }
      usage.unpriced = true;
      throw new WeekStop(timeout.aborted || signal.aborted ? "PROVIDER_TIMEOUT" : "INCOMPLETE_MODEL_OUTPUT");
    }
  };
  return { invoke, usage, trace: () => connection.calls.map((call, i) => ({ task: tasks[i], ...call })) };
}
