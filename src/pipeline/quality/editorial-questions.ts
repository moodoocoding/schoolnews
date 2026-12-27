import type { GeneratedPost } from "../../contracts";

const leading = [
  /(?:야(?:하지|하진|지)|맞지|옳지|당연하지)않(?:을까요|나요|겠습니까|겠어요|을까|겠죠)$/,
  /(?:당연한일|당연한것|정답|최선|옳은일|맞는것|맞는일|맞는게|야하는것|야하는게)이?아(?:닌가요|닐까요|닐까|닙니까)$/,
];
const classroomDirective = /(?:다음|이번|내일)수업(?:시간)?에(?:서|는)?.{0,40}(?:활용|사용|실천|적용|도입)해(?:보세요|봅시다|보십시오)$/;
const compact = (text: string) => text.normalize("NFKC").replace(/[\s\p{Cf}\p{P}]/gu, "");

/** Catch explicit prescriptions only; relevance to the event needs the full-text review. */
export function inspectEditorialQuestions(post: GeneratedPost): string[] {
  const reasons: string[] = [];
  const questions = post.questions.map(compact);
  if (!questions.length || questions.some((q) => !q) ||
      post.questions.some((q) => !/[?？]$/u.test(q.trim()))) {
    reasons.push("서로 다른 답이 가능한 문장을 물음표로 끝내세요.");
  }
  if (questions.some((q) => leading.some((pattern) => pattern.test(q)))) {
    reasons.push("특정 답을 유도하지 말고 다른 판단도 가능한 질문으로 바꾸세요.");
  }
  const closing = post.body.at(-1)?.sentences.map(({ text }) => text) ?? [];
  if ([...closing, ...post.questions].some((text) => classroomDirective.test(compact(text)))) {
    reasons.push("수업에서 특정 기술을 쓰라는 지시 대신 교사나 학생에게 남는 선택을 보여 주세요.");
  }
  return reasons;
}
