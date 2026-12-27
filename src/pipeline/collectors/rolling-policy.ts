/** These are discovery endpoints, not permission to read arbitrary paths at the same hosts. */
export const ROLLING_FEEDS = Object.freeze({
  "kmcc-releases": "https://m.korea.kr/briefing/pressReleaseList.do?repCode=C00005",
  "opennet-columns": "https://www.opennet.or.kr/feed",
});
export type RollingId = keyof typeof ROLLING_FEEDS;
export const ROLLING_IDS = Object.freeze(Object.keys(ROLLING_FEEDS) as RollingId[]);
export function isRollingId(id: string): id is RollingId {
  return Object.hasOwn(ROLLING_FEEDS, id);
}

export function rollingPolicy(sourceId: RollingId) {
  const official = sourceId === "kmcc-releases";
  return {
    sourceId, fullTextUseAllowed: true as const,
    allowedOrigins: [new URL(ROLLING_FEEDS[sourceId]).origin],
    accessReviewedAt: "2026-12-26T18:15:00Z",
    policyReferenceUrls: official
      ? ["https://www.korea.kr/guide/copyRight.do", "https://www.kogl.or.kr/info/license.do"]
      : ["https://www.opennet.or.kr/"],
    retentionDays: 1, timeoutMs: 25_000, maxRedirects: 0,
    maxResponseBytes: official ? 500_000 : 600_000, maxTextCharacters: 18_000,
    notes: official
      ? "방송미디어통신위원회 목록과 본문에서 기관과 공공누리 제1유형을 확인한 텍스트만, 출처 표시."
      : "오픈넷 자체 오픈블로그 중 자유이용 고지와 저자를 대조한 글만. 출처와 저자 표시, 외부 보도·영상·사진 제외.",
  };
}
