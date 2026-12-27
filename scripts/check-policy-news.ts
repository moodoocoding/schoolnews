import { randomUUID } from "node:crypto";
import { checkPolicyNews, PolicyNewsInputError } from "../src/pipeline/orchestrator/policy-news-check";

const runId = randomUUID();
try {
  const report = await checkPolicyNews(process.argv.slice(2));
  console.log(JSON.stringify({ runId, ...report }, null, 2));
  if (report.pages.some((page) => "reason" in page) || report.retrieved < report.attempts) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof PolicyNewsInputError
    ? "정책뉴스 확인 실패: 인수는 생략하거나 9자리 기사 번호를 최대 5개 입력하세요."
    : JSON.stringify({ runId, stage: "source:policy", code: "POLICY_NEWS_CHECK_FAILED" }));
  process.exitCode = 1;
}
