import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "../../src/app/api/cron/daily/route";
import { rollingPolicy } from "../../src/pipeline/collectors/rolling-policy";

const originalSecret = process.env.CRON_SECRET;

const { getRecent, runDaily, purgeExpired, retention, policies, getApprovedDomesticSources } = vi.hoisted(() => ({
  getRecent: vi.fn(), runDaily: vi.fn(), purgeExpired: vi.fn(), retention: {enabled: "false"},
  policies: new Map(), getApprovedDomesticSources: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("../../src/lib/config/env", () => ({
  parseEnvironment: () => ({
    AUTOMATION_MODE: "live", LLM_ENABLED: "true", GOOGLE_GENERATIVE_AI_API_KEY: "fake",
    FULL_TEXT_RETENTION_ENABLED: retention.enabled,
  }),
}));
vi.mock("../../src/db/supabase/server", () => ({
  createConfiguredSupabasePipelineRepositories: () => ({
    publicationHistory: { getRecent }, articleFullText: { purgeExpired, getApprovedDomesticSources },
  }),
}));
vi.mock("../../src/lib/ai/gemini-factory", () => ({
  createGeminiRawRoutes: () => ({ modelChain: ["fake"] }),
}));
vi.mock("../../src/pipeline/collectors/full-text-policy", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/pipeline/collectors/full-text-policy")>(),
  FULL_TEXT_SOURCE_POLICIES: policies,
}));
vi.mock("../../src/pipeline/orchestrator", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/pipeline/orchestrator")>(),
  runSupabaseDailyPipeline: runDaily,
}));

afterEach(() => {
  retention.enabled = "false";
  policies.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  if (originalSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalSecret;
});

describe("daily Cron route", () => {
  it.each(["off", "revoked", "failed", "allowed"])("목록 수집 전 코드와 DB 승인 대조: %s", async mode => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.CRON_SECRET = "test-cron-secret-value-123456";
    for (const id of ["kmcc-releases", "opennet-columns"] as const) policies.set(id, rollingPolicy(id));
    retention.enabled = mode === "off" ? "false" : "true";
    if (mode !== "off") purgeExpired.mockResolvedValueOnce({ deletedCount: 0 });
    getRecent.mockResolvedValueOnce({ latestPublicationDateKst: null });
    if (mode === "failed") getApprovedDomesticSources.mockRejectedValueOnce(new Error("db"));
    else {
      if (mode !== "off") getApprovedDomesticSources.mockResolvedValueOnce(mode === "allowed" ? ["kmcc-releases"] : []);
      runDaily.mockResolvedValueOnce({ status: "busy", runId: "existing" });
    }
    const response = await GET(new Request("https://schoolnews.example/api/cron/daily", {
      headers: { authorization: "Bearer " + process.env.CRON_SECRET },
    }));
    expect(getApprovedDomesticSources).toHaveBeenCalledTimes(mode === "off" ? 0 : 1);
    if (mode === "failed") {
      expect(response.status).toBe(503);
      expect(runDaily).not.toHaveBeenCalled();
      return;
    }
    const options = runDaily.mock.calls[0][0];
    const expected = mode === "allowed" ? ["kmcc-releases"] : [];
    expect([...options.approvedSourceIds]).toEqual(expected);
    expect(options.sources.map((s: { sourceId: string }) => s.sourceId).filter((id: string) => policies.has(id))).toEqual(expected);
    await expect(options.collectSource({sourceId:"opennet-columns"})).rejects.toThrow("SOURCE_APPROVAL_CHANGED");
  });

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
    expect(purgeExpired).not.toHaveBeenCalled();
    expect(options.approvedSourceIds.size).toBe(0);
  });

  it.each([0, 500])("승인된 만료 원문 정리는 500건으로 제한하고 밀리면 자동화를 중단한다 (%i)", async (deletedCount) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.CRON_SECRET = "test-cron-secret-value-123456";
    if (!deletedCount) getRecent.mockResolvedValueOnce({ latestPublicationDateKst: null });
    retention.enabled = "true";
    purgeExpired.mockResolvedValueOnce({ deletedCount });
    if (!deletedCount) runDaily.mockResolvedValueOnce({ status: "busy", runId: "existing" });
    const response = await GET(new Request("https://schoolnews.example/api/cron/daily", {
      headers: { authorization: "Bearer " + process.env.CRON_SECRET },
    }));
    expect(response.status).toBe(deletedCount ? 503 : 200);
    expect(purgeExpired).toHaveBeenCalledExactlyOnceWith(500);
    expect(getRecent).toHaveBeenCalledTimes(deletedCount ? 0 : 1);
    expect(runDaily).toHaveBeenCalledTimes(deletedCount ? 0 : 1);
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

  it("이력 조회 장애는 비밀값·URL 없는 503으로 응답하고 수집·생성을 시작하지 않는다", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    retention.enabled = "true";
    purgeExpired.mockResolvedValueOnce({ deletedCount: 0 });
    process.env.CRON_SECRET = "test-cron-secret-value-123456";
    getRecent.mockRejectedValueOnce(new Error("internal sensitive value"));
    const response = await GET(new Request("https://schoolnews.example/api/cron/daily", {
      headers: { authorization: "Bearer " + process.env.CRON_SECRET },
    }));
    expect(response.status).toBe(503);
    expect(purgeExpired).toHaveBeenCalledExactlyOnceWith(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ ok: false, code: "AUTOMATION_FAILED" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("internal sensitive value");
    expect(runDaily).not.toHaveBeenCalled();
  });

  it.each([
    ["2026-12-07", "executed", false, false],
    ["2026-12-06", "executed", true, true],
    ["2026-12-06", "already_terminal", true, false],
  ] as const)("distinguishes a hold from a missed deadline after %s (%s)", async (
    lastDate, status, missedDeadline, shouldAlert,
  ) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "info").mockImplementation(() => {});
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
    expect(response.status).toBe(missedDeadline ? 503 : 200);
    await expect(response.json()).resolves.toMatchObject({
      ok: !missedDeadline, published: false, missedDeadline, terminalReason: "NO_ELIGIBLE_TOPIC",
      reason: "NO_APPROVED_SOURCES",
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
