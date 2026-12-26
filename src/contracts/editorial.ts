import { z } from "zod";
import { articleModelDocumentSchema, evidenceItemSchema, originTypeSchema } from "./article";
import { graphemeTextSchema, identifierSchema } from "./common";

// A proposal ranks references. It cannot grant rights, set provenance, or supply text.
const reason = graphemeTextSchema({ label: "편집 근거", max: 240 });
export const editorialEventKeySchema = z.object({
  actor: reason, subject: reason, announcement: reason, factVersion: identifierSchema,
}).strict();
export const editorialBriefSchema = z.object({
  newFact: reason,
  benefit: reason,
  tradeoff: reason,
  question: graphemeTextSchema({ label: "교육적 질문", max: 80 }),
}).strict();

export const editorialScoresSchema = z.object({
  perspective: z.int().min(0).max(30),
  education: z.int().min(0).max(25),
  interest: z.int().min(0).max(20),
  social: z.int().min(0).max(15),
  novelty: z.int().min(0).max(10),
}).strict();

export const editorialProposalSchema = editorialBriefSchema.extend({
  eventId: identifierSchema,
  scores: editorialScoresSchema,
  reason,
  evidenceIds: z.array(identifierSchema).min(2),
}).strict().refine(
  (proposal) => new Set(proposal.evidenceIds).size === proposal.evidenceIds.length,
  "한 제안에서 같은 근거를 여러 번 선택할 수 없습니다.",
);

export const editorialDecisionSchema = z.object({
  proposals: z.array(editorialProposalSchema).max(5),
  declined: z.array(z.object({ eventId: identifierSchema, reason }).strict()),
}).strict();

export const recentEditorialPostSchema = z.object({
  title: graphemeTextSchema({ label: "지난 글 제목", max: 160 }),
  questions: z.array(graphemeTextSchema({ label: "지난 질문", max: 160 })).min(1).max(2),
}).strict();

// Server-side catalogue only. Unknown origin/territory is not inferred from language or URL.
export const editorialMaterialSchema = z.object({
  eventId: identifierSchema,
  domestic: z.boolean(),
  origin: originTypeSchema.or(z.enum(["original_research", "original_analysis"])),
  evidence: evidenceItemSchema,
  document: articleModelDocumentSchema.nullable(),
}).strict();

export type EditorialBrief = z.infer<typeof editorialBriefSchema>;
export type EditorialProposal = z.infer<typeof editorialProposalSchema>;
export type EditorialMaterial = z.infer<typeof editorialMaterialSchema>;
