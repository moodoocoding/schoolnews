import { z } from "zod";
import { MAX_MODEL_SUPPORTING_DOCUMENTS, redactSensitiveContactDetails } from "../src/prompts";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getPublicationDateKst, type GeneratedPost } from "../src/contracts";
import { createSupabaseEditorialMaterialsRpcDataSource } from "../src/db/supabase/editorial-materials.data-source";
import { createConfiguredSupabasePublishedPostRepository } from "../src/db/supabase/configured-published-post.repository";
import { SupabaseEditorialMaterialsRepository } from "../src/repositories/supabase-editorial-materials.repository";
import { parseEnvironment } from "../src/lib/config/env";
import { PRIVATE_FOLDER, writePrivateRecord } from "../src/lib/ai/private-journal";
import { weeklyRequests, WeekStop } from "../src/lib/ai/weekly-requests";
import { collectWeeklySupply, weeklyWindow, type WeekSource } from "../src/pipeline/orchestrator/weekly-supply";
import { readEditorialHistory } from "../src/pipeline/orchestrator/editorial-history";
import {
  planWeeklySelection,
  writeWeeklyComparison,
  WEEKLY_VERSION,
  type WeeklyProgress,
} from "../src/pipeline/orchestrator/weekly-editor";
import { sha256 } from "../src/pipeline/normalize/article-normalizer";

function refs(items: WeekSource[]) {
  return items.map(({ evidence: e, document: d }) => ({
    id: e.evidenceId,
    url: e.url,
    date: getPublicationDateKst(e.publishedAt),
    title: redactSensitiveContactDetails(e.title),
    publisher: redactSensitiveContactDetails(e.sourceName),
    digest: d.contentHash,
    fetchedAt: d.fetchedAt,
    characters: Array.from(d.contentText).length,
    license: "공공누리 제1유형 · 텍스트",
  }));
}

function readerCopy(post: GeneratedPost, items: WeekSource[], period: string) {
  const esc = (s: string) => s.replace(/([\\`*_[\]<>])/g, "\\$1");
  const reference = refs(items)
    .map(
      (r) =>
        "- " +
        r.id +
        " · [" +
        esc(r.title) +
        "](" +
        r.url +
        ") — " +
        esc(r.publisher) +
        ", " +
        r.date +
        " (" +
        r.license +
        ")",
    )
    .join("\n");
  return (
    [
      "# " + esc(post.title),
      period + " · 당시 관점의 비공개 비교 원고 / 발행 심사 미통과",
      "## 오늘의 한 줄 요약",
      esc(post.oneLineSummary.text),
      "## 무슨 일이 있었나요?",
      ...post.body.map((p) => p.sentences.map((s) => esc(s.text)).join(" ")),
      "## 함께 생각해 볼 질문",
      esc(post.questions[0]),
      "## 참고 기사와 출처",
      reference,
    ].join("\n\n") + "\n"
  );
}

async function main() {
  const [start, end, mode, ...rest] = process.argv.slice(2);
  const generate = mode === "--generate";
  if (rest.length || (!generate && mode !== undefined)) throw new WeekStop("INVALID_ARGUMENTS");
  const week = weeklyWindow(start, end);
  const date = getPublicationDateKst(new Date().toISOString());
  const runId = randomUUID();
  const root = join(PRIVATE_FOLDER, "weeks");
  const dir = join(root, date + "-" + runId);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const save = (name: string, text: string) => writeFile(join(dir, name), text, { flag: "wx", mode: 0o600 });
  const record = (name: string, obj: unknown) => save(name, JSON.stringify(obj, null, 2));
  const progress: WeeklyProgress = { stage: "configuration", checks: [], reviews: [] };
  const report: Record<string, unknown> = {
    runId,
    date,
    week,
    version: WEEKLY_VERSION,
    generate,
    published: false,
    eligibleForPublication: false,
    databaseWrites: 0,
    progress,
  };
  let model: ReturnType<typeof weeklyRequests> | undefined;
  let reserved = false;
  const signal = AbortSignal.timeout(600_000);
  try {
    const env = parseEnvironment({
      NODE_ENV: process.env.NODE_ENV,
      SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
      DATASTORE_PROVIDER: "supabase",
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
      ...(generate && {
        LLM_ENABLED: process.env.LLM_ENABLED,
        LLM_PROVIDER: process.env.LLM_PROVIDER,
        GEMINI_FREE_TIER_DATA_USE_ACKNOWLEDGED: process.env.GEMINI_FREE_TIER_DATA_USE_ACKNOWLEDGED,
        GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
      }),
    });
    const projectUrl = env.SUPABASE_URL,
      secretKey = env.SUPABASE_SECRET_KEY;
    if (projectUrl !== "https://vrjuvozmnaufzvrzzbnd.supabase.co" || !secretKey)
      throw new WeekStop("CONFIGURATION");
    progress.stage = "discovery";
    const repo = new SupabaseEditorialMaterialsRepository(
      createSupabaseEditorialMaterialsRpcDataSource({ projectUrl, secretKey }),
    );
    const { articles, evidenceItems } = await repo.getRolling({ runDate: week.runDate, windowDays: week.days });
    report.stored = {
      found: articles.length,
      withShortEvidence: new Set(evidenceItems.map((e) => e.articleId)).size,
    };
    progress.stage = "full_text";
    const supply = await collectWeeklySupply(week, articles, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(150_000)]),
    });
    report.supply = supply.stats;
    progress.stage = "history";
    const history = await readEditorialHistory(
      createConfiguredSupabasePublishedPostRepository(env),
      supply.documents.map(({ evidence, document }) => ({
        evidence: { ...evidence, sourceRole: "primary" as const },
        document,
        domestic: true,
        origin: "primary_document" as const,
        eventId: document.articleId,
      })),
      end,
    );
    const remaining = supply.documents.filter((s) => !history.coveredEventIds.has(s.document.articleId));
    // Keep the catalogue small and diverse, in deterministic retrieval order.
    const issuers = new Set<string>();
    const pool: WeekSource[] = [];
    for (const item of remaining)
      if (!issuers.has(item.issuer)) {
        issuers.add(item.issuer);
        pool.push(item);
      }
    progress.stage = "preflight";
    const sources = [...pool, ...remaining.filter((d) => !pool.includes(d))].slice(
      0,
      MAX_MODEL_SUPPORTING_DOCUMENTS,
    );
    const { pairs, catalog, reserve, independentPairs } = planWeeklySelection(
      week,
      sources,
      history.recentPosts,
    );
    report.history = {
      compared: history.comparedPosts,
      repeated: history.coveredEventIds.size,
      recent: history.recentPosts.length,
    };
    report.catalog = {
      documents: catalog.length,
      pairs: pairs.length,
      reserve,
      independentPairs,
      input: catalog.map((s) => ({
        id: s.document.evidenceId,
        hash: s.document.contentHash,
        length: Array.from(s.document.contentText).length,
        matches: s.matches,
      })),
    };
    console.log(JSON.stringify({ runId, stage: "supply", stats: supply.stats, pairs: pairs.length }));
    if (!generate) {
      progress.stage = "preflight";
      report.status = "input_ready";
      return;
    }
    if (
      env.LLM_ENABLED !== "true" ||
      env.LLM_PROVIDER !== "gemini" ||
      !env.GOOGLE_GENERATIVE_AI_API_KEY ||
      env.GEMINI_FREE_TIER_DATA_USE_ACKNOWLEDGED !== "true"
    )
      throw new WeekStop("MODEL_NOT_CONFIGURED");
    progress.stage = "reserve";
    if (getPublicationDateKst(new Date().toISOString()) !== date) throw new WeekStop("DATE_CHANGED");
    signal.throwIfAborted();
    await writePrivateRecord(date, "reservation", {
      runId,
      runDate: date,
      week,
      version: WEEKLY_VERSION,
      published: false,
    });
    reserved = true;
    if (getPublicationDateKst(new Date().toISOString()) !== date) throw new WeekStop("DATE_CHANGED");
    model = weeklyRequests(env.GOOGLE_GENERATIVE_AI_API_KEY, signal);
    const result = await writeWeeklyComparison({
      week,
      sources,
      recent: history.recentPosts,
      invoke: model.invoke,
      progress,
      checkpoint: async (post, chosen, attempt) => {
        await record("pending-" + attempt + ".json", {
          runId,
          published: false,
          status: "pending_review",
          post,
          sources: refs(chosen),
        });
        console.log(JSON.stringify({ stage: "pending_review", attempt }));
      },
    });
    const { post, chosen } = result;
    report.postHash = sha256(JSON.stringify(post));
    report.sources = refs(chosen);
    await record("comparison.json", {
      runId,
      published: false,
      eligibleForPublication: false,
      post,
      sources: refs(chosen),
    });
    await save("comparison.md", readerCopy(post, chosen, start + " ~ " + end));
    report.status = "comparison_only";
    report.publicationBlock = "INSUFFICIENT_INDEPENDENT_SOURCES";
  } catch (error) {
    report.status = "withheld";
    report.reason =
      error instanceof WeekStop
        ? error.code
        : error instanceof z.ZodError
          ? "INVALID_DATA"
          : progress.stage === "reserve" && error instanceof Error && "code" in error && error.code === "EEXIST"
            ? "ALREADY_RESERVED"
            : signal.aborted
              ? "TIMEOUT"
              : "STAGE_FAILED";
    process.exitCode = 1;
  } finally {
    const calls = model?.trace() ?? [];
    report.calls = calls;
    report.sentDocuments = calls.length ? (report.catalog as { documents: number }).documents : 0;
    report.usage = model?.usage;
    await record("report.json", report);
    if (reserved)
      await writePrivateRecord(date, "audit", {
        runId,
        runDate: date,
        week,
        published: false,
        databaseWrites: 0,
        status: "withheld",
        reason: "PRIVATE_WEEK_ONLY",
        version: WEEKLY_VERSION,
        modelCalls: calls.length,
        unpriced: model?.usage.unpriced ?? false,
        usage: model?.usage,
        calls,
      });
    console.log(
      JSON.stringify({
        dir,
        status: report.status,
        stage: progress.stage,
        reason: report.reason,
        calls: model?.trace().length ?? 0,
      }),
    );
  }
}
main().catch((error) => {
  console.error(error instanceof WeekStop ? error.code : "WEEKLY_INPUT_OR_OUTPUT_ERROR");
  process.exitCode = 1;
});
