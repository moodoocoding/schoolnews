// Candidate retrieval, not verification. A broad tag (e.g. AI or privacy)
// alone must never connect unrelated announcements and opinion columns.
const audiences = [
  /청소년|미성년|어린이|아동|학생/u,
  /교사|교원|교육자/u,
  /창작자|저작자|작가/u,
  /장애인|시각장애|청각장애/u,
];
const subjects = [
  /소셜\s*미디어|SNS|누리소통망|소셜네트워크/iu,
  /생성형\s*(?:인공지능|AI)|챗봇|대규모\s*언어\s*모델/iu,
  /딥페이크|합성\s*(?:영상|사진|음성)/u,
  /얼굴\s*인식|안면\s*인식|생체\s*인증/u,
  /추천\s*(?:알고리즘|시스템)|맞춤형\s*추천/u,
  /디지털\s*교과서|학습\s*플랫폼/u,
];
const mechanisms = [
  /(?:나이|연령).{0,12}(?:인증|확인|검증|증명)/u,
  /(?:실명|신원|본인).{0,8}(?:확인|인증|증명)/u,
  /(?:수집|학습|전송).{0,16}(?:동의|허락|거부)|(?:동의|거부).{0,16}(?:수집|학습|전송)/u,
  /(?:기본값|기본\s*설정|자동\s*재생).{0,16}(?:해제|제한|금지|중단)/u,
  /(?:출처|워터마크|생성물).{0,16}(?:표시|부착|의무)/u,
  /(?:접근|열람|공유|삭제).{0,12}(?:요청권|청구권|선택권|권한)/u,
];

/** The comparison unit is a proposed action, never the event that discussed it. */
export function domesticAnchor(title: string, text: string) {
  let best = { passage: "", keys: [] as string[] };
  const parts = text.split("\n");
  for (const paragraph of parts) {
    const passage = paragraph.trim();
    if (passage.length < 40 || passage.length > 800 || /[<>]/u.test(passage)) continue;
    const local = [title, passage].join(" ");
    const keys: string[] = [];
    for (const [k, action] of mechanisms.entries()) {
      if (!action.test(passage)) continue;
      for (const [i, audience] of audiences.entries()) {
        if (!audience.test(local)) continue;
        for (const [j, subject] of subjects.entries()) {
          if (subject.test(local)) keys.push(`issue-v1-${i}-${j}-${k}`);
        }
      }
    }
    if (!best.passage || (keys.length && (!best.keys.length || passage.length > best.passage.length))) {
      best = { passage, keys };
    }
  }
  return best;
}

type AnchorInput = { title: string; excerpt: string | null };
export function commonIssue(a: AnchorInput, b: AnchorInput) {
  const keys = domesticAnchor(a.title, a.excerpt ?? "").keys;
  const others = new Set(domesticAnchor(b.title, b.excerpt ?? "").keys);
  return keys.find(key => others.has(key));
}
