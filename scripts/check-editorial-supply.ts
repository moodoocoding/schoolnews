import { getPublicationDateKst } from "../src/contracts";
import { createSupabaseEditorialMaterialsRpcDataSource } from "../src/db/supabase/editorial-materials.data-source";
import { SupabaseEditorialMaterialsRepository } from "../src/repositories/supabase-editorial-materials.repository";
import { FULL_TEXT_SOURCE_POLICIES } from "../src/pipeline/collectors/full-text-policy";
import { replayEditorialFortnight } from "../src/lib/ai/editorial-replay";
import { PRODUCTION_GENERATION_BUDGET } from "../src/lib/ops/configured-supabase-automation";

// 033 returns discovery and short evidence only. Never promote these to full text.
// This command is intentionally a supply diagnostic, not a model-enabled replay.
async function check() {
  const projectUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (projectUrl !== "https://vrjuvozmnaufzvrzzbnd.supabase.co" || !secretKey) {
    throw new Error("INVALID_SUPPLY_CONFIGURATION");
  }
  const repository = new SupabaseEditorialMaterialsRepository(
    createSupabaseEditorialMaterialsRpcDataSource({ projectUrl, secretKey }),
  );
  const through = process.argv[2] ?? getPublicationDateKst(new Date().toISOString());
  if (process.argv.length > 3 || through > getPublicationDateKst(new Date().toISOString())) {
    throw new Error("INVALID_WINDOW");
  }
  const report = await replayEditorialFortnight({
    through, history: { latestPublicationDateKst: null, coveredEventIds: new Set(), recentPosts: [] },
    options: {
      model: null, policies: new Map(),
      modelId: "disabled", budget: PRODUCTION_GENERATION_BUDGET,
    },
    read: async (runDate) => {
      const { articles } = await repository.getRolling({ runDate, windowDays: 7 });
      const at = Date.parse(runDate + "T09:00:00+09:00");
      return { discovered: articles.filter((item) => Date.parse(item.discoveredAt) <= at).length, materials: [] };
    },
  });
  console.log(JSON.stringify({
    // This 033 replay has no original documents and does not check production grants.
    mode: "discovery_only", configuredReaders: [...FULL_TEXT_SOURCE_POLICIES.keys()],
    databaseApprovals: "not_checked", originalDocuments: "not_available_from_033", ...report,
  }, null, 2));
  if (report.days.some((day) => day.status === "failed")) process.exitCode = 1;
}
try {
  await check();
} catch {
  console.error("SUPPLY_CHECK_FAILED: 프로젝트 설정·날짜·승인 원문 연결 상태를 확인하세요.");
  process.exitCode = 1;
}
