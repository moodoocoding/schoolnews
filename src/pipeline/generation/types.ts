import type {
  ArticleModelDocument,
  EvidenceItem,
  GeneratedPost,
  GenerationPurpose,
  ModelCallAudit,
  ModelUsage,
} from "../../contracts";
import type { EditorialBrief } from "../../contracts/editorial";

export interface GeneratedPostGenerationRequest {
  attemptNumber: 1 | 2;
  purpose: GenerationPurpose;
  evidenceItems: readonly EvidenceItem[];
  articleDocuments?: readonly ArticleModelDocument[];
  editorialBrief?: EditorialBrief;
  revisionReasons?: readonly string[] | null;
  timeoutMs: number;
  maxOutputTokens: number;
  /** Remaining physical-call slots available to an internal model fallback. */
  maxPhysicalCalls?: number;
  abortSignal?: AbortSignal;
}

export interface GeneratedPostGenerationResult {
  post: GeneratedPost;
  audit: ModelCallAudit;
  /** Every physical API request, including zero-token fallback rejections. */
  audits?: readonly ModelCallAudit[];
}

export interface GeneratedPostProvider {
  generate(
    request: Readonly<GeneratedPostGenerationRequest>,
  ): Promise<GeneratedPostGenerationResult>;
}

export interface GeneratedPostProviderMetadata {
  providerId: string;
  modelId: string;
}

export type ModelCostEstimator = (
  usage: Readonly<ModelUsage>,
  metadata: Readonly<GeneratedPostProviderMetadata>,
) => number;
