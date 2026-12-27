import { z } from "zod";

import { identifierSchema, isoTimestampSchema } from "../../contracts";
import { ROLLING_IDS, rollingPolicy } from "./rolling-policy";

export const FULL_TEXT_COLLECTOR_USER_AGENT =
  "AI-Education-Today-FullText-Collector/0.1 (+educational-news-curation)";

export const fullTextSourcePolicySchema = z
  .object({
    sourceId: identifierSchema,
    fullTextUseAllowed: z.literal(true),
    allowedOrigins: z
      .array(
        z.string().url().transform((value, context) => {
          const url = new URL(value);
          if (
            url.protocol !== "https:" ||
            url.username !== "" ||
            url.password !== "" ||
            url.pathname !== "/" ||
            url.search !== "" ||
            url.hash !== ""
          ) {
            context.addIssue({
              code: "custom",
              message: "원문 허용 주소는 HTTPS origin이어야 합니다.",
            });
            return z.NEVER;
          }
          return url.origin;
        }),
      )
      .min(1)
      .max(5),
    accessReviewedAt: isoTimestampSchema,
    policyReferenceUrls: z.array(z.string().url().startsWith("https://")).min(1).max(5),
    retentionDays: z.number().int().min(1).max(90),
    timeoutMs: z.number().int().min(1_000).max(30_000),
    maxResponseBytes: z.number().int().min(16_384).max(600_000),
    maxTextCharacters: z.number().int().min(1_000).max(100_000),
    maxRedirects: z.number().int().min(0).max(3),
    notes: z.string().trim().min(1).max(1_000),
  })
  .strict()
  .superRefine((policy, context) => {
    // The reviewed WordPress page includes inline styles (~530 kB of HTML).
    // No other host receives the larger response allowance.
    if (policy.maxResponseBytes > 500_000 && !(
      ["opennet-analysis", "opennet-columns"].includes(policy.sourceId) && policy.allowedOrigins.length === 1 &&
      policy.allowedOrigins[0] === "https://www.opennet.or.kr"
    )) {
      context.addIssue({
        code: "custom",
        path: ["maxResponseBytes"],
        message: "검토된 오픈넷 원문 외의 응답은 500,000바이트를 넘길 수 없습니다.",
      });
    }
    if (new Set(policy.allowedOrigins).size !== policy.allowedOrigins.length) {
      context.addIssue({
        code: "custom",
        path: ["allowedOrigins"],
        message: "허용 origin은 중복될 수 없습니다.",
      });
    }
  });

export type FullTextSourcePolicy = z.infer<typeof fullTextSourcePolicySchema>;

/**
 * Per-document conditions are mandatory. The two rolling readers also check
 * the current article's rights mark, scope and byline on each acquisition.
 * Their entries cannot be reused by generic RSS or Naver collectors.
 */
export const FULL_TEXT_SOURCE_POLICIES: ReadonlyMap<string, FullTextSourcePolicy> =
  new Map(ROLLING_IDS.map((id) => {
    const policy = fullTextSourcePolicySchema.parse(rollingPolicy(id));
    Object.freeze(policy.allowedOrigins);
    Object.freeze(policy.policyReferenceUrls);
    return [id, Object.freeze(policy)];
  }));
