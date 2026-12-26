import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "../../src/app/api/cron/daily/route";

const originalSecret = process.env.CRON_SECRET;

const { getRecent, runDaily } = vi.hoisted(() => ({ getRecent: vi.fn(), runDaily: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../src/lib/config/env", () => ({
  parseEnvironment: () => ({
    AUTOMATION_MODE: "live", LLM_ENABLED: "true", GOOGLE_GENERATIVE_AI_API_KEY: "fake",
  }),
}));
vi.mock("../../src/db/supabase/server", () => ({
  createConfiguredSupabasePipelineRepositories: () => ({ publicationHistory: { getRecent } }),
}));
vi.mock("../../src/lib/ai/gemini-factory", () => ({
  createGeminiRawRoutes: () => ({ modelChain: ["fake"] }),
}));
vi.mock("../../src/pipeline/collectors/full-text-policy", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/pipeline/collectors/full-text-policy")>(),
  FULL_TEXT_SOURCE_POLICIES: new Map(),
}));
vi.mock("../../src/pipeline/orchestrator", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/pipeline/orchestrator")>(),
  runSupabaseDailyPipeline: runDaily,
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  if (originalSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalSecret;
});

describe("daily Cron route", () => {
  it("47초를 넘기는 응답을 기다리되 전체 실행 시간과 비용은 늘리지 않는다", async () => {
    process.env.CRON_SECRET = "test-cron-secret-value-123456";
    getRecent.mockResolvedValueOnce({ latestPublicationDateKst: null });
    runDaily.mockResolvedValueOnce({ status: "busy", runId: "existing" });
    await GET(new Request("https://schoolnews.example/api/cron/daily", {
      headers: { authorization: "Bearer " + process.env.CRON_SECRET },
    }));
    const options = runDaily.mock.calls[0][0];
    const caps = { maxModelCalls: 4, maxInputTokens: 80_000, maxOutputTokens: 4_000, maxEstimatedCostUsd: 1 };
    expect(options.generation.budget).toEqual({ ...caps, maxCallSeconds: 60 });
    expect(options.limits).toEqual({ ...caps, maxRunSeconds: 240 });
  });

  it("rejects unauthenticated requests before importing operational clients", async () => {
    process.env.CRON_SECRET = "test-cron-secret-value-123456";
    const response = await GET(
      new Request("https://schoolnews.example/api/cron/daily?runDate=1999-01-01"),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "UNAUTHORIZED",
    });
    expect(getRecent).not.toHaveBeenCalled();
  });

  it.each([
    ["2026-12-07", "executed", false, false],
    ["2026-12-06", "executed", true, true],
    ["2026-12-06", "already_terminal", true, false],
  ] as const)("distinguishes a hold from a missed deadline after %s (%s)", async (
    lastDate, status, missedDeadline, shouldAlert,
  ) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.CRON_SECRET = "test-cron-secret-value-123456";
    getRecent.mockResolvedValueOnce({ latestPublicationDateKst: lastDate });
    runDaily.mockResolvedValueOnce({
      status,
      journal: {
        terminalReason: "NO_ELIGIBLE_TOPIC",
        run: {
          runId: "test-daily", runDate: "2026-12-13", status: "succeeded_without_publish",
          steps: [{ stage: "score", status: "succeeded" }, { stage: "publish", status: "skipped" }],
        },
      },
    });
    const response = await GET(new Request("https://schoolnews.example/api/cron/daily", {
      headers: { authorization: "Bearer " + process.env.CRON_SECRET },
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true, published: false, missedDeadline, terminalReason: "NO_ELIGIBLE_TOPIC",
    });
    expect(log).toHaveBeenCalledTimes(shouldAlert ? 1 : 0);
    if (shouldAlert) {
      expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({
        event: "PUBLICATION_DEADLINE_MISSED", runId: "test-daily", stage: "score",
        action: "CHECK_APPROVED_SOURCE_PAIRS",
      });
    }
  });
});
