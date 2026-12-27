import { afterEach, describe, expect, it, vi } from "vitest";

import { createSupabaseArticleFullTextRpcDataSource } from "../../src/db/supabase/article-full-text.data-source";

vi.mock("server-only", () => ({}));

function setup() {
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", request);
  const source = createSupabaseArticleFullTextRpcDataSource({
    projectUrl: "https://example.invalid",
    secretKey: "sb_secret_test-placeholder",
  });
  return { request, source };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Supabase private 원문 RPC 전송", () => {
  it("승인 목록은 읽기 전용으로 통신 장애를 한 번 재시도한다", async () => {
    const { request, source } = setup();
    request.mockResolvedValueOnce(new Response("private", { status: 503 }))
      .mockResolvedValueOnce(Response.json(["opennet-columns"]));
    await expect(source.rpc("get_approved_domestic_sources", {}))
      .resolves.toEqual({ data: ["opennet-columns"], error: null });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("원문 상태 조회는 일시 장애만 한 번 재시도하고 실행권 실패 시 멈춘다", async () => {
    const { request, source } = setup();
    request.mockResolvedValueOnce(new Response("private", { status: 503 }))
      .mockResolvedValueOnce(Response.json({ code: "P0001", message: "LEASE_EXPIRED" }, { status: 500 }));
    await expect(source.rpc("get_collected_full_text_availability", { p_article_ids: ["article-1"] }))
      .resolves.toEqual({ data: null, error: { code: "STATE_AMBIGUOUS" } });
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1]?.body).toEqual(request.mock.calls[0][1]?.body);
  });

  it("SDK가 status 0으로 반환한 통신 오류도 새 제한 시간으로 조회를 다시 한다", async () => {
    const { request, source } = setup();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    request.mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(Response.json([{ articleId: "article-1" }]));
    await expect(source.rpc("get_current_selected_article_full_texts", { p_evidence_ids: ["evidence-1"] }))
      .resolves.toEqual({ data: [{ articleId: "article-1" }], error: null });
    expect(request).toHaveBeenCalledTimes(2);
    expect(timeout.mock.calls).toEqual([[15_000], [15_000]]);
    const [first, second] = request.mock.calls;
    expect(second[1]?.signal).not.toBe(first[1]?.signal);
    expect(second[1]?.body).toEqual(first[1]?.body);
  });

  it("연속 장애는 두 번에서 멈추고 원문·오류 내용을 반환하지 않는다", async () => {
    const { request, source } = setup();
    request.mockRejectedValueOnce(new DOMException("private", "TimeoutError"))
      .mockResolvedValueOnce(new Response("private", { status: 502 }));
    await expect(source.rpc("get_current_selected_article_full_texts", {}))
      .resolves.toEqual({ data: null, error: { code: "STATE_AMBIGUOUS" } });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("인증 오류는 권한 판정에 필요한 코드만 반환한다", async () => {
    const { request, source } = setup();
    request.mockResolvedValueOnce(Response.json({ message: "private" }, { status: 401 }));
    await expect(source.rpc("get_current_selected_article_full_texts", {}))
      .resolves.toEqual({ data: null, error: { code: "401" } });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["FULL_TEXT_PERMISSION_REQUIRED", "FULL_TEXT_PERMISSION_REQUIRED"],
    ["INVALID_FULL_TEXT_PAYLOAD", "INVALID_FULL_TEXT_PAYLOAD"],
    ["LEASE_EXPIRED", "P0001"],
    ["private failure detail", "P0001"],
  ])("022의 명시적 저장 거절(%s)은 응답 유실과 구분한다", async (message, code) => {
    const { request, source } = setup();
    request.mockResolvedValueOnce(Response.json({ code: "P0001", message, details: "private" }, { status: 400 }));
    await expect(source.rpc("persist_article_full_texts", {})).resolves.toEqual({ data: null, error: { code } });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each(["persist_article_full_texts", "purge_expired_article_full_texts"] as const)(
    "%s는 서버 오류여도 한 번만 호출한다",
    async (name) => {
      const { request, source } = setup();
      request.mockResolvedValueOnce(new Response("private", { status: 503 }));
      const result = await source.rpc(name, {});
      expect(request).toHaveBeenCalledTimes(1);
      expect(result.error).not.toBeNull();
      expect(JSON.stringify(result)).not.toContain("private");
    },
  );
});
