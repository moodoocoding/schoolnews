import { describe, expect, it, vi } from "vitest";
import { readPrivateHistory, readPrivateCoverage, writePrivateRecord } from "../../src/lib/ai/private-journal";
import { mkdtemp, stat, readFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validGeneratedPost } from "../fixtures/content/quality";
import { sha256 } from "../../src/pipeline/normalize/article-normalizer";
import { conservativePaidTierEstimator } from "../../src/lib/ai/gemini-factory";

vi.mock("server-only", () => ({}));

const completed = { model: "unit-test", status: 200, completed: true, inputTokens: 100, outputTokens: 10 };
function usage(count: number, modelCalls = count) {
  const tokens = { inputTokens: 100 * count, outputTokens: 10 * count, totalTokens: 110 * count };
  return { modelCalls, inputTokens: tokens.inputTokens, outputTokens: tokens.outputTokens,
    estimatedCostUsd: conservativePaidTierEstimator(tokens), hasUnpricedCalls: false };
}

const entry = {
  fingerprint: "d".repeat(64),
  proposal: {
    eventId: "event-1", evidenceIds: ["article-1", "article-2"], reason: "관점 차이",
    benefit: "편의", newFact: "국내 조사", tradeoff: "비용", question: "어떻게 볼까요?",
    scores: { perspective: 25, education: 20, interest: 15, social: 15, novelty: 9 },
  },
};

describe("날짜가 바뀌어도 비공개 후보를 새 공개 글처럼 오인하지 않는다", () => {
  it("같은 날짜의 동시 예약은 한 건만 보존하고 나머지를 거절한다", async () => {
    const dir = await mkdtemp(join(tmpdir(), "editorial-test-"));
    const name = join(dir, "2026-12-26.reservation.json");
    try {
      const attempts = await Promise.allSettled(["a","b"].map((runId) =>
        writePrivateRecord("2026-12-26", "reservation", {runId}, dir)));
      expect(attempts.filter((item) => item.status === "fulfilled")).toHaveLength(1);
      expect(attempts.find((item) => item.status === "rejected")?.reason.code).toBe("EEXIST");
      expect((await stat(name)).mode & 0o777).toBe(0o600);
      expect(["a","b"]).toContain(JSON.parse(await readFile(name,"utf8")).runId);
    } finally {
      await unlink(name);
      await rmdir(dir);
    }
  });
  it("승인 기록·검증본·실행 ID가 모두 일치한 날만 실적에 넣고 본문은 보고하지 않는다", async () => {
    const read = async (date: string, type: "draft" | "audit", repeat?: "body" | "sources") => {
      const common = { runDate: date, runId: "run-" + date, published: false };
      const post = validGeneratedPost();
      post.body[0].sentences[0].text += " " + (repeat === "body" ? "2026-08-12" : date);
      const edition = repeat === "sources" ? "2026-08-12" : date;
      const evidenceIds = post.usedEvidenceIds;
      const sources = evidenceIds.map((evidenceId) => ({ evidenceId, url: "https://example.org/" + edition + "/" + evidenceId }));
      if (type === "draft") return { ...common, post, sources };
      const written = date.endsWith("12") || date.endsWith("19");
      return {
        ...common, databaseWrites: 0, approvedInputsOnly: true, missedDeadline: false, unpriced: false,
        evidenceIds, results: sources.map(({evidenceId, url}) => ({
          sourceId: evidenceId, status: "verified", url, sha256: sha256(edition + evidenceId),
        })),
        ...(written && { postHash: sha256(JSON.stringify(post)),
          usage: usage(3), calls: Array.from({length: 3}, () => completed),
          attempts: ["draft", "semantic_review"].map((purpose) => ({purpose, evidenceIds, modelId:"unit-test",
            promptVersion: "v1", usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 }})) }),
        ...(written ? { status: "validated", eventId: "event-" + date, reason: null, modelCalls: 3 }
          : { status: "withheld", reason: "NO_ELIGIBLE_TOPIC", modelCalls: 0 }),
      };
    };
    const ok = await readPrivateCoverage("2026-08-25", read);
    expect(ok.coverageMet).toBe(true);
    const recovered = await readPrivateCoverage("2026-08-25", read, new Set(["2026-08-13"]));
    expect(recovered.days[1]).toMatchObject({status:"failed", reason:"RECORDED_FAILURE"});
    expect(recovered.coverageMet).toBe(false);
    expect(JSON.stringify(ok)).not.toContain(validGeneratedPost().title);
    for (const repeat of ["body", "sources"] as const) {
      const duplicate = await readPrivateCoverage("2026-08-25", (date, kind) => read(date, kind, repeat));
      expect(duplicate.coverageMet).toBe(false);
      expect(duplicate.days[7]).toMatchObject({ status: "failed", reason: "DUPLICATE_DRAFT" });
    }
    // A previously ranked candidate can spend all four slots on writing and review.
    const revised = await readPrivateCoverage("2026-08-25", async (date, kind) => {
      const old = await read(date, kind);
      if (!("attempts" in old) || !old.attempts || !date.endsWith("19")) return old;
      const [first, review] = old.attempts;
      return { ...old, evidenceIds: [], modelCalls: 4,
        usage: usage(4), calls: Array.from({length: 4}, () => completed),
        attempts: [first, review, {...first, purpose: "revision"}, review] };
    });
    expect(revised.coverageMet).toBe(true);
    const carriedFallback = (rejectedEvidenceIds: string[]) =>
      readPrivateCoverage("2026-08-25", async (date, kind) => {
        const old = await read(date, kind);
        if (!("attempts" in old) || !old.attempts || !date.endsWith("19")) return old;
        return { ...old, evidenceIds: [], rejectedEvidenceIds, usage: usage(2, 3), calls: [
          {model: "primary", status: 429, rejectedBeforeGeneration: true},
          completed, completed,
        ] };
      });
    expect((await carriedFallback(validGeneratedPost().usedEvidenceIds)).coverageMet).toBe(true);
    expect((await carriedFallback(["a","b"])).coverageMet).toBe(false);
    for (const change of [{attempts: []}, {results: []}, {calls: []}, {postHash: "c".repeat(64)},
      {calls: [completed, completed, {...completed,completed:false}]}, {usage: usage(2,3)},
      {usage:{...usage(3), estimatedCostUsd:0}}, {usage:undefined},
      {calls:[completed, {...completed,inputTokens:101}, {...completed,inputTokens:99}]}]) {
      const changed = await readPrivateCoverage("2026-08-25", async (date, kind) =>
        ({...await read(date, kind), ...(kind === "audit" && change)}));
      expect(changed.coverageMet).toBe(false);
    }
    for (const change of [null, { runId: "other" }, { published: true }, {post: {}}]) {
      const changed = await readPrivateCoverage("2026-08-25", async (date, type) => {
        const value = await read(date, type);
        if (!date.endsWith("12") || type !== "draft") return value;
        return change && { ...value, ...change };
      });
      expect(changed.coverageMet).toBe(false);
      expect(changed.validatedPerSevenDays[0]).toBe(0);
    }
  });
  it("모델을 썼다고 주장한 정상 보류일에 호출·입력 증빙이 없으면 인정하지 않는다", async () => {
    const record = { runId: "hold", status: "withheld", reason: "NO_ELIGIBLE_TOPIC",
      published: false, databaseWrites: 0, approvedInputsOnly: true, missedDeadline: false,
      unpriced: false, modelCalls: 1 };
    const report = await readPrivateCoverage("2026-08-25", async (runDate) => ({ ...record, runDate }));
    expect(report.days[0]).toMatchObject({ status: "failed", reason: "UNVERIFIED_AUDIT" });
    const evidenceIds = ["a", "b"];
    const results = evidenceIds.map((sourceId) => ({
      sourceId, status: "verified", url: "https://example.org/" + sourceId, sha256: sha256(sourceId),
    }));
    const ok = completed;
    const refused = { model: "primary", status: 429, rejectedBeforeGeneration: true };
    for (const calls of [[ok], [refused, ok], [{ ...refused, status: 503 }, ok], [ok, ok]]) {
      const checked = await readPrivateCoverage("2026-08-25", async (runDate) => ({
        ...record, runDate, evidenceIds, results, calls, modelCalls: calls.length, usage: usage(1,calls.length),
        ...(calls[0].status !== 200 && {rejectedEvidenceIds: evidenceIds}),
      }));
      expect(checked.days[0].status).toBe(calls.length === 1 || calls[0] === refused ? "withheld" : "failed");
    }
  });
  it("보류일의 호출 0회 선언이 실제 요청이나 집계와 다르면 실패로 본다", async () => {
    const hold = { runId:"hold", status:"withheld", reason:"NO_ELIGIBLE_TOPIC", published:false,
      databaseWrites:0, approvedInputsOnly:true, missedDeadline:false, unpriced:false, modelCalls:0 };
    const day = async (change: object) => (await readPrivateCoverage("2026-08-25",
      async runDate => ({...hold, runDate, ...change}))).days[0];
    expect(await day({calls:[], usage:usage(0)})).toMatchObject({status:"withheld"});
    for (const change of [{calls:[completed]}, {usage:usage(1)}, {usage:{...usage(0),hasUnpricedCalls:true}},
      {usage:{...usage(0),estimatedCostUsd:1}}, {attempts:[{}]}]) {
      expect(await day(change)).toMatchObject({status:"failed",reason:"UNVERIFIED_AUDIT"});
    }
  });
  it.each([[80_001,10], [100,4_001], [80_000,4_000]])("정산이 일치해도 일일 토큰 한도 검사: %i/%i",
    async (inputTokens,outputTokens) => {
      const evidenceIds = ["a","b"];
      const results = evidenceIds.map(sourceId => ({
        sourceId, status:"verified", url:"https://example.org/" + sourceId, sha256:sha256(sourceId),
      }));
      const estimatedCostUsd = conservativePaidTierEstimator({inputTokens,outputTokens,totalTokens:inputTokens+outputTokens});
      const report = await readPrivateCoverage("2026-08-25", async runDate => ({
        runDate, runId:"hold", status:"withheld", reason:"NO_ELIGIBLE_TOPIC", published:false,
        databaseWrites:0, approvedInputsOnly:true, missedDeadline:false, unpriced:false, modelCalls:1,
        evidenceIds, results, calls:[{...completed,inputTokens,outputTokens}],
        usage:{...usage(1),inputTokens,outputTokens,estimatedCostUsd},
      }));
      expect(report.days[0].status).toBe(inputTokens === 80_000 && outputTokens === 4_000 ? "withheld" : "failed");
    });
  it("직전 6일 중 공개 이후의 적격 보류만 남기고 최근 중복을 합친다", async () => {
    const read = vi.fn(async (date: string) => ({
      runDate: date, published: false, status: "withheld", reason: "NO_ELIGIBLE_TOPIC",
      carried: [{...entry, fingerprint: (date.endsWith("25") ? "a" : "d").repeat(64) }],
    }));
    const result = await readPrivateHistory("2026-12-26", "2026-12-20", read);
    expect(read.mock.calls.flat()).toEqual(["2026-12-21","2026-12-22","2026-12-23","2026-12-24","2026-12-25"]);
    expect(result.carried).toEqual([{ ...entry, fingerprint: "a".repeat(64) }]);
    expect(result.reviewedEventIds.size).toBe(0);
  });

  it("실패하거나 심사까지 마친 사건을 누적 후보로 다시 쓰지 않는다", async () => {
    const result = await readPrivateHistory("2026-12-26", null, async (date) => {
      if (date.endsWith("23")) return {runDate: date, published: false, status: "validated", eventId: "event-1"};
      if (date.endsWith("25")) return {runDate: date, published: false, status: "withheld", reason: "PROVIDER_TIMEOUT", carried: [entry]};
      return null;
    });
    expect(result.carried).toHaveLength(0);
    expect(result.reviewedEventIds).toEqual(new Set(["event-1"]));
    expect(result.latestValidatedDateKst).toBe("2026-12-23");
    await expect(readPrivateHistory("2026-12-26", null, async () => ({runDate: "2026-12-01"}))).rejects.toThrow();
  });
  it("전날 실행 도중 중단은 실적을 막되 다음 날의 평가를 막지 않는다", async () => {
    const history = await readPrivateHistory("2026-12-26", null, async (date) => {
      if (date.endsWith("25")) throw new Error("UNFINISHED_RUN");
      return null;
    });
    expect(history.unfinishedDates).toEqual(["2026-12-25"]);
    expect(history.carried).toEqual([]);
    expect(history.latestValidatedDateKst).toBeNull();
    const report = await readPrivateCoverage("2026-12-26", async () => { throw new Error("UNFINISHED_RUN"); });
    expect(report.coverageMet).toBe(false);
    await expect(readPrivateHistory("2026-12-26", null, async () => { throw new Error("UNREADABLE"); }))
      .rejects.toThrow("UNREADABLE");
  });
});
