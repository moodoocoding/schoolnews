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
  it("SDK가 status 0으로 반환한 통신 오류도 새 제한 시간으로 조회를 다시 한다", async () => {
    const { request, source } = setup();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    request.mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(Response.json([{ articleId: "article-1" }]));
    await expect(source.rpc("get_selected_article_full_texts", { p_evidence_ids: ["evidence-1"] }))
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
    await expect(source.rpc("get_selected_article_full_texts", {}))
      .resolves.toEqual({ data: null, error: { code: "STATE_AMBIGUOUS" } });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("인증 오류는 권한 판정에 필요한 코드만 반환한다", async () => {
    const { request, source } = setup();
    request.mockResolvedValueOnce(Response.json({ message: "private" }, { status: 401 }));
    await expect(source.rpc("get_selected_article_full_texts", {}))
      .resolves.toEqual({ data: null, error: { code: "401" } });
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
