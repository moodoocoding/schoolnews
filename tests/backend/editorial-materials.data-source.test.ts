import { afterEach, describe, expect, it, vi } from "vitest";

import { createSupabaseEditorialMaterialsRpcDataSource } from "../../src/db/supabase/editorial-materials.data-source";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));

const config = {
  projectUrl: "https://example.supabase.co",
  secretKey: "sb_secret_test-placeholder",
};
const rolling = { p_run_date: "2026-12-13", p_window_days: 7 };
const identities = { p_identities: [{ articleId: "article-one" }] };

afterEach(() => {
  rpc.mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Supabase editorial materials data source", () => {
  it.each(["invalid-project-url", "https://user:private@example.invalid"])(
    "URL에 포함된 원본 입력은 설정 오류로 가린다",
    (projectUrl) => {
      expect(() => createSupabaseEditorialMaterialsRpcDataSource({ ...config, projectUrl }))
        .toThrow(/^CONFIG_INVALID$/);
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("두 읽기 RPC를 구분하고 다른 서비스 호출은 전달하지 않는다", async () => {
    const abortSignal = vi.fn().mockResolvedValue({ status: 200, data: [], error: null });
    rpc.mockReturnValue({ abortSignal });
    const source = createSupabaseEditorialMaterialsRpcDataSource(config);
    await expect(source.rpc("get_rolling_editorial_materials", rolling)).resolves.toEqual({ data: [], error: null });
    await expect(source.rpc("get_existing_article_ids", identities)).resolves.toEqual({ data: [], error: null });
    // @ts-expect-error Reject callers outside the typed boundary as well.
    await expect(source.rpc("not_allowed", {})).resolves.toMatchObject({ error: { code: "INVALID_INPUT" } });
    expect(rpc.mock.calls).toEqual([
      ["get_rolling_editorial_materials", rolling],
      ["get_existing_article_ids", identities],
    ]);
    expect(abortSignal).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["get_rolling_editorial_materials", rolling, new DOMException("private", "TimeoutError")],
    ["get_existing_article_ids", identities, new TypeError("fetch failed")],
    ["get_existing_article_ids", identities, { status: 503, error: { message: "private" } }],
  ] as const)("%s 일시 실패만 지연 후 새 제한 시간으로 한 번 더 조회한다", async (name, params, failure) => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const abortSignal = vi.fn();
    if (failure instanceof Error) abortSignal.mockRejectedValueOnce(failure);
    else abortSignal.mockResolvedValueOnce(failure);
    abortSignal.mockResolvedValueOnce({ status: 200, data: [], error: null });
    rpc.mockReturnValue({ abortSignal });
    const result = createSupabaseEditorialMaterialsRpcDataSource(config).rpc(name, params);
    await vi.advanceTimersByTimeAsync(249);
    expect(rpc).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual({ data: [], error: null });
    expect(rpc.mock.calls).toEqual([[name, params], [name, params]]);
    expect(timeout.mock.calls).toEqual([[10_000], [10_000]]);
    expect(abortSignal.mock.calls[0][0]).not.toBe(abortSignal.mock.calls[1][0]);
  });

  it("타이머와 권한 응답이 겹쳐도 권한 오류는 즉시 종료한다", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(AbortSignal.abort());
    const abortSignal = vi.fn().mockResolvedValue({ status: 403, data: null, error: { code: "42501" } });
    rpc.mockReturnValue({ abortSignal });
    const source = createSupabaseEditorialMaterialsRpcDataSource(config);
    await expect(source.rpc("get_existing_article_ids", identities))
      .resolves.toEqual({ data: null, error: { code: "403" } });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it.each([
    [400, "22023"], [401, "PGRST301"], [403, "42501"], [404, "PGRST202"],
    [429, "429"], [500, "P0001"], [500, "42883"], [500, "PGRST202"],
    [200, ""],
  ])("HTTP %s, 코드 %s 입력·권한·RPC·응답 오류는 재시도하지 않는다", async (status, code) => {
    const abortSignal = vi.fn().mockResolvedValue({
      status, data: null, error: { code, message: "private" },
    });
    rpc.mockReturnValue({ abortSignal });
    const source = createSupabaseEditorialMaterialsRpcDataSource(config);
    const response = await source.rpc("get_existing_article_ids", identities);
    expect(response.error).not.toBeNull();
    expect(JSON.stringify(response)).not.toContain("private");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("입력 처리 예외를 통신 오류로 보지 않고 원인을 숨긴다", async () => {
    rpc.mockReturnValue({ abortSignal: vi.fn().mockRejectedValue(new TypeError("private")) });
    const source = createSupabaseEditorialMaterialsRpcDataSource(config);
    await expect(source.rpc("get_existing_article_ids", identities))
      .resolves.toEqual({ data: null, error: { code: "LOOKUP_UNAVAILABLE" } });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
