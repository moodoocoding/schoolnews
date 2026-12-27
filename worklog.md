# AI 교육, 오늘 · 개발 작업일지

[서비스 안내](README.md) · [지금까지 한 일](#지금까지-한-일) · [앞으로 할 일](#앞으로-할-일) · [날짜별 기록](#개발-작업일지) · [현재 상태](#현재-상태) · [변경 기록](#변경-기록) · [로컬 실행](#로컬-실행)

> **2026년 12월 27일 KST** · 국내 원문 공급처 2곳을 운영 DB에 등록했습니다. 비공개로 시험한 원고와 자동 심사를 통과한 원고를 구분합니다. 이번 변경으로 새로 공개한 글은 없습니다.

## 지금까지 한 일

| 영역 | 결과 | 확인 근거 |
|---|---|---|
| 읽는 화면 | 삽화 없이 최신 글과 지난 글을 한 열에 배치했습니다. 8월 1~13일 글 13편과 개편 전 아카이브를 유지합니다. | [운영 사이트](https://schoolnews-neon.vercel.app/) · [이전 기록](https://schoolnews-neon.vercel.app/archive) |
| 후보 평가 | 매일 09시 KST에 전날 자료를 평가합니다. 발행 후 1~6일은 85점 이상, 최초·7일째부터는 지난 7개 완료일에서 70점 이상 최고점을 심사합니다. 독립 근거가 없으면 마감에도 발행하지 않습니다. | [제품 기준](docs/v2/PRD.md) |
| 국내 원문 | 방미통위 정책브리핑과 오픈넷을 연결했습니다. 실제 시험에서 발견 12건 → 본문 검사 7건 → 통과 4건 → 비교할 조합 1쌍이었습니다. 검색 요약은 근거로 쓰지 않습니다. | [수집·심사 기록](docs/v2/verification.md#국내-원문-자동-수집과-gemini-시험) |
| Gemini | 9월 첫 주 자동 비교 원고는 402자입니다. 12월 27일 자동 선정은 보류됐고, 별도 시험에서 두 전문을 읽고 650자 원고를 작성했습니다. 둘 다 비공개이며 신규 자동 검증본은 0편입니다. | [9월 실험](#9월-첫-주-자동-작성에서-확인한-점) · [12월 재검증](docs/v2/review-2026-12-27.md) |
| 운영 DB | 12월 SQL 다섯 건을 한 번에 적용했습니다. 기존 기사 11,934건과 공개 글 13편, 기존 출처 67곳과 실행 내역은 전후 대조값이 같습니다. 등록 출처 69곳 중 이번 원문 사용 승인 2곳, 보관 원문 0건입니다. | [적용 범위와 점검](docs/v2/verification.md#공유-db-반영) |

## 앞으로 할 일

1. **독립 근거 늘리기** — 같은 사건을 별도로 확인할 국내 원문을 추가합니다. 매체별 이용 범위·출처 표시·모델 전송·보관 기한을 확인하고, 최신 목록에서 사라진 이월 원문의 재확인 방법도 검증합니다.
2. **사람이 주제를 정하지 않은 검증본 한 편 확보** — 전문을 받는 편집 단계는 모의 시험만 마쳤습니다. 실제 선정 → 작성 → 독립 심사를 모두 통과해야 성공입니다. 설문 주체, 단정적인 결론, 기술과 교육의 연결을 원문과 대조하고 교사에게 본문 3문단·400~650자(권장 450~550자)가 읽기 쉬운지 확인합니다.
3. **14일 연속 비공개 검증** — 12월 14~27일 기준 통과한 7일 구간은 0/8입니다. 모든 구간에 검증본이 한 편 이상 있고 마감 누락·실패·비용 미확인이 없어야 합니다. 누락된 날짜를 임의로 성공 처리하지 않습니다.
4. **운영 점검 후 별도 전환** — 외부 알림 수신과 영속 호출 기록, 권한 철회·만료 정리를 점검합니다. 이후 원문 보관 설정과 실제 운영 전환을 별도로 승인받고 09시 실행 결과와 모바일·키보드 탐색을 확인합니다.
5. **9월 주간 특집** — 주당 최대 한 편을 검토합니다. 당시 확인 가능한 국내 자료만 사용하고 실제 공개일을 표시합니다. 적격 근거가 없는 주는 건너뜁니다.

세부 기준은 [남은 검증](docs/v2/verification.md#남은-검증)을 따릅니다. 아래의 개발 계획·구현 기록은 작성 당시의 결정과 변경 과정을 보존한 것입니다.

## 개발 작업일지

**2026년 8월 12일~12월 27일 · 기록자 최민재(루트)**

9월 첫 주 자료로 시스템이 직접 주제를 고르고 원고 한 편을 작성했습니다. 다만 서로 다른 정책 발표를 비교한 글이라 같은 사건을 독립적으로 확인할 수 없었고, AI·디지털 기술이 교육에 미치는 영향도 충분히 설명하지 못했습니다. 원고는 비공개로 남겼습니다.

| 작업일(KST) | 개발 내용과 확인한 결과 |
|---|---|
| 8월 12~13일 | 교사가 AI·디지털 기술의 교육적 의미를 생각해 볼 수 있는 저널로 방향을 정했습니다. Next.js·Supabase·Gemini로 수집부터 발행까지 연결하고 Vercel에 첫 버전을 배포했습니다. 8월 1~13일 글 13편을 공개하고 이전 글은 보관했습니다. |
| 8월 14~18일 | 매일 09시 후보를 평가하고 좋은 주제가 있으면 바로, 늦어도 7일 안에 발행하는 방식을 도입했습니다. 이월한 근거를 다시 읽을 때 실패하던 오류를 고쳤습니다. 8월 16일 재실행은 평가까지 정상 진행한 뒤 적격 후보가 없어 발행을 보류했습니다. 네이버 검색 일부가 실패해도 다른 검색은 계속하도록 바꿨습니다. |
| 12월 12~13일 | [PRD 2.0](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/PRD.md)에서 기존 공개·발행 기능은 유지하고 원문 확보와 주제 선정을 개편했습니다. 검색 결과는 후보 발견에만 쓰고, [사건 근거와 배경 자료](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/adr/0001-separate-event-evidence-and-context.md), [사실 검증과 편집 점수](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/adr/0003-separate-evidence-from-editorial-ranking.md)를 구분했습니다. |
| 12월 26일 · 화면 | 10개 시안 중 5번을 선택해 메인·상세·이전 기록을 삽화 없는 한 열로 바꿨습니다. 화면 너비 4종에서 5개 화면의 키보드 이동, 가로 넘침, 자동 접근성 검사를 마쳤습니다. [화면 변경 7b06b5d](https://github.com/moodoocoding/schoolnews/commit/7b06b5dd444aac943c1c2aee2dd90c388cea53e3) |
| 12월 26일 · 작성 | Gemini 시간 초과에 대응해 비공개 요청에 스트리밍과 120초 제한을 적용하고 중간 원고를 보존했습니다. [12월 자료로 만든 수동 시험 초안](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/verification.md#국내-원문과-실제-gemini-시험)과 [9월 자료로 자동 작성한 비교 원고](#지난-한-주의-비공개-작성-실험)를 별도 실적으로 기록했습니다. [편집 기능 변경 abf2c8e](https://github.com/moodoocoding/schoolnews/commit/abf2c8eac822ec13f39182f96a133c745e864fb1) |
| 12월 27일 · 화면 배포 | [5번 매거진 화면](https://github.com/moodoocoding/schoolnews/commit/ad21a5cb954a30ffa1d96aa3b3acba3216d825ab)을 운영 사이트에 배포했습니다. [메인](https://schoolnews-neon.vercel.app/)·기사 상세에서 375·768·1440px 모두 가로 넘침이 없었고, 본문과 목록·[이전 기록](https://schoolnews-neon.vercel.app/archive) 사이의 이동을 확인했습니다. |
| 12월 27일 · 검증 | 테스트용 원문의 만료일이 9월 11일로 고정되어 발생한 실패 34건을 해결했습니다. 실제 원문은 여전히 기한이 끝나는 순간부터 차단합니다. |
| 12월 27일 · 자동발행 | 85점·70점 주기와 저장·발행 복구를 검증했습니다. 국내 2곳에서 자료를 자동 수집해 Gemini 비공개 원고를 한 편 받았습니다. 자동 선정은 보류됐고 운영에 올리지 않았습니다. [실행 결과](docs/v2/verification.md#국내-원문-자동-수집과-gemini-시험) |
| 12월 27일 · 09시 재검증 | 두 자료를 재확인했습니다. 오늘은 이미 실행권이 있어 Gemini에 다시 요청하지 않았습니다. 원문 승인 철회 후 후속 전송과 중복 실적을 차단하고, 일부 출처가 끊겼을 때 다른 원문 조합을 살리는지 검증했습니다. [검토표](docs/v2/review-2026-12-27.md) |

### 9월 첫 주 자동 작성에서 확인한 점

- **자료**: 9월 1~6일 발행분의 발견 기록 510건을 조회했습니다. 별도로 정책뉴스 53건 중 14건을 검토하고, 이용 조건을 충족한 원문 5건을 확보했습니다. Gemini는 그중 3건을 비교하고 2건의 전문을 바탕으로 작성했습니다.
- **결과**: 승인된 추가 4회 중 3회를 사용했습니다. 주제 선정, 작성, 편집·원문 대조 순으로 진행했고 사람이 주제나 문장을 바꾸지 않았습니다. 본문은 3문단·9문장·402자입니다. 편집 점수 93점은 글감에 대한 점수입니다.
- **판정**: AI 검토는 12항목에서 수정할 점을 찾지 못했습니다. 반면 발행 검사는 직접 근거와 독립 출처가 부족하다고 판정했습니다. 창업과 연구자 육성을 대비한 글이 기술의 교육적 의미를 놓친 점도 다음 검토 과제입니다.

세부 작업은 [변경 기록](#변경-기록), 운영 전환 조건과 다음 작업은 [현재 상태](#현재-상태)에서 확인할 수 있습니다.

## 현재 상태

**2026-12-27 · 국내 원문 공급처 2곳을 운영 DB에 등록하고 [개발 브랜치](https://github.com/moodoocoding/schoolnews/commit/b2b06ce)의 수집·심사 코드를 `main`에 통합했습니다.** 시험에서 원문 4건을 확인해 비교할 1쌍을 찾았고, Gemini가 두 전문을 읽고 비공개 시험 원고 1편을 작성했습니다. 자동 심사까지 통과한 원고와 신규 발행은 0편입니다.

- [국내 수집·편집 코드](https://github.com/moodoocoding/schoolnews/commit/27a5440)와 [공유 DB 복구·권한 보완](https://github.com/moodoocoding/schoolnews/commit/4a2007c)을 분리했습니다. 운영 DB의 022 적용 이력은 보존했습니다. 원문 자동 보관 설정, API 키, 실행권, 공개 글은 변경하지 않았습니다.
- 5번 매거진 지면은 [별도 변경](https://github.com/moodoocoding/schoolnews/commit/ad21a5c)으로 `main`에 반영했습니다. 모의 기사 자료의 만료 문제는 [별도 후속 변경](https://github.com/moodoocoding/schoolnews/commit/ef0cc56)에서 처리했습니다.
- **9월 주간 특집 실험**: 국내 원문의 2026년 9월 발행일을 기준으로 주당 최대 한 편(월 최대 4~5편)을 검토합니다. [주간 특집](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/GLOSSARY.md)은 해당 주에 알려진 사실만 사용하고 실제 공개일을 표시합니다. 저장된 발행일이 9월인 발견 기록 2,697건은 원문 확보 건수가 아닙니다. [첫 주 실험](#지난-한-주의-비공개-작성-실험)에서 후보 전문 5건을 확보했습니다. 실제 비교 원고 1편은 비공개입니다. 다음 과제는 디지털 기술과의 연결, 논리·가독성, 원문의 당시 판본과 같은 사건을 확인하는 독립 원문 2~4건의 검증입니다. 실시간 평가일이나 수집 시각을 과거로 바꾸지 않습니다.

- 개발 과제는 [GitHub Issues](https://github.com/moodoocoding/schoolnews/issues)에서 추적합니다. [기본 분류 라벨 5개](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/agents/triage-labels.md)를 사용할 수 있습니다.
- 비공개 엔진은 국내 독립 원문을 확인한 사건을 대상으로 최근 4편의 질문과 비교합니다. 1~6일에는 85점 이상, 7일째부터는 직전 7일의 적격 후보 중 70점 이상 최고점을 심사합니다. 근거가 모자라면 마감일에도 발행하지 않습니다.
- 통합한 Cron 코드는 KST 09시에 기존 점수표로 후보를 선별하고 보관이 활성화되어 있고 허가된 원문 2건을 확보하면 이를 대조한 뒤 작성·심사합니다. 비공개 편집 엔진의 점수표와 섞지 않습니다. 정상 보류·수집 실패·마감 미달을 구분하고, 외부 알림의 실제 수신 여부는 아직 확인하지 않았습니다.
- `npm run editorial:supply -- 2026-12-26`의 12월 13~26일 KST 오전 9시 기준 직전 7일 발견량은 구간당 568~697건입니다. 당시 등록부는 비어 있었습니다. 현재 개발본의 2개 수집기는 과거 수치를 바꾸지 않습니다. `npm run editorial:coverage`에서 자동 검증본이 확인된 7일 구간은 0/8입니다.
- `npm run editorial:draft -- --watch`: 같은 주제의 방미통위 발표와 오픈넷 토론문을 발견했습니다. 짧은 구절만 본 편집자는 교육적 연결 부족으로 보류했습니다. 별도 시험은 두 전문 7,942자를 입력해 650자 원고를 받았습니다. 요약의 설문 출처와 단정적인 결론은 보완이 필요합니다. 이후 편집자도 두 전문을 보도록 수정하고 모의 시험했습니다.
- [문서별 비공개 시험](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/verification.md#국내-원문과-실제-gemini-시험)은 12월 22·23일자 원문을 사용했습니다. 기존 시간 초과 기록을 유지한 채 별도 수동 요청으로 47.297초 만에 3문단·580자 초안을 받았습니다. 원문 대조 후 528자 편집본을 별도로 저장했습니다. 두 버전과 화면 예시는 `.private-editorial/`에만 있으며 공개 조회에 연결하지 않습니다.
- [12월 27일 09시 재검토](docs/v2/review-2026-12-27.md): 12월 14~27일 중 기록 없음 12일, 감사 증빙 불충분 1일, 적격 주제 없이 마감 미달 1일입니다. 로컬 비공개 점검은 같은 시각에 고정 문서 대신 두 출처의 새 목록을 확인하도록 갱신했습니다. 운영 Cron을 바꾸거나 추가 실행권을 부여하지 않았습니다.
- 다음 순서와 완료 조건은 [앞으로 할 일](#앞으로-할-일)에서 관리합니다. DB 등록만으로 원문 자동 보관이 켜지지는 않습니다.

## 변경 기록

[2026년 12월](#2026년-12월) · [2026년 8월](#2026년-8월)

### 2026년 12월

| 날짜 | 작업 ID | 기록자 | 참여 프로필 | 변경 요약 | 영향 파일 | 검증 | 남은 결정 |
|---|---|---|---|---|---|---|---|
| 2026-12-27 | MERGE-27 | 최민재(루트) | 최민재 | `ef0cc56`에 `b2b06ce` 통합. 기존 매거진 화면·테스트·배포 기록과 로컬 설정 제외 규칙 유지 | `.gitignore`, `AGENTS.md`, `README.md`, `worklog.md`, 위 수집·발행 코드와 12월 SQL | 통합본 린트·타입·1,089건·격리 빌드 통과. 비밀정보 검사 및 개발 브랜치 프리뷰 빌드 통과 | 운영 예약 실행 결과는 별도 확인 |
| 2026-12-27 | RELEASE-27 | 최민재(루트) | 김도윤·최민재, 독립 SQL 검토 | 기존 022 파일·이력 유지. 사라진 원문 기반 구조를 별도 버전으로 복구하고 12월 SQL 5건을 단일 트랜잭션으로 적용. 보관 전 승인 동시 확인·NULL 방어·구 조회 경로 제한. 지난 기록과 후속 과제 통합 | `supabase/migrations/202612*`, `tests/backend/*schema.test.ts`, `.env.example`, `README.md`, `docs/v2`, `worklog.md` | 린트·타입·123개 파일 1,089건, 격리 DB 실패 시 전체 취소·재적용 차단, 운영 별도 읽기 검증 통과. 기존 자료 불변, 승인 2곳·원문 0건 | 원문 보관 설정 미변경. 실제 자동 검증본·14일 점검·외부 알림 확인 필요 |
| 2026-12-27 | HB-27 | 최민재(루트) | 김도윤·박서연·최민재, 표준·사양 독립 교차 검토 | 일일 실행권 선점 시점, KST·원문 철회 재검사, 다음 날 정리 대상, 수집 장애 구분 및 14일 중복·비용·실패 집계 보완. 독자 안내와 비공개 자동 수집 점검 절차 정리 | `scripts/draft-reviewed-edition.ts`, `src/lib/ai/private-{gemini,journal}.ts`, `src/pipeline/{collectors,orchestrator}/**`, `tests/{backend,integration}/**`, `docs/v2/{verification,review-2026-12-27}.md`, `README.md`, `worklog.md` | 린트·타입·1,086건·격리 빌드·모의 7단계 통과, 실제 국내 원문 2건 대조, 추가 호출 0회 | 실적 0/8, 신규 검증본·외부 알림·운영 반영 미확인 |
| 2026-12-27 | SUPPLY-27 | 최민재(루트) | 김도윤·박서연·최민재, 독립 교차 검토 | 방미통위 공개 목록과 오픈넷 RSS에서 원문 자동 발견. 대상·기술·조치 비교, 중복 및 권한 철회 차단, 036 사전 승인 조회와 Cron·비공개 시험 연결. Gemini 비공개 시험 원고 1편. 선정 보류는 유지 | `scripts/{check-editorial-supply,draft-reviewed-edition}.ts`, `src/{contracts,db,lib,pipeline,prompts,repositories}/**`, `.env.example`, `supabase/migrations/202612270036*`, `tests/**`, `docs/v2/verification.md`, `worklog.md` | 실제 발견 12→본문 검사 7→통과 4→조합 1, 중복 재처리 신규 0. 린트·타입·123개 파일 1,074건·격리 빌드·036 PGlite 권한 검증 통과 | 심사 전문 전달 변경은 모의 검증. 운영 미적용, 독립 출처 확대·14일 검증 필요 |
| 2026-12-27 | AUTO-27 | 최민재(루트) | 김도윤·박서연·정도현 | 임시 강제 발행 제거, 전날 85점·마감 7일 70점 적용. 허가된 국내 RSS 원문 쌍 검사·재선정, 만료·권한 재확인, 근거 중심 작성·심사, 저장·발행 응답 유실 복구와 보류 사유 구분. 미적용 022 구문 수정 및 035 조회 함수 추가 | `.env.example`, `src/{app/api/cron,db,lib,pipeline,prompts,repositories}/**`, `supabase/migrations/**`, `tests/**`, `docs/v2/verification.md`, `worklog.md` | 린트·타입·1,028건·격리 빌드·무기록 모의 실행·PGlite 14개 마이그레이션 선별 실행과 만료 본문만 정리하는 재실행 검증 통과 | 운영 승인 원문 0곳, 14일 실자료 검증·외부 알림·공유 DB 반영·배포 대기 |
| 2026-12-12 | V2-EDITORIAL | 최민재(루트) | 박서연·김도윤·최민재 | PRD와 국내 사례 3편, 14일 자료 분석, 독립 원문·기간·예산 입력 사전 검사와 차순위 선택 추가. 만료일이 고정된 테스트 자료를 수정하고 실제 만료 차단을 별도로 검사 | `docs/v2/**`, `src/contracts/editorial.ts`, `src/pipeline/orchestrator/editorial-preview.ts`, `tests/{content,fixtures/content,integration}/**`, `README.md` | 원고 471·498·478자, 사전 검사 21건, 전체 608건 통과 | 원문 사용 허가, 실제 순위 제안·생성 연결, 비공개 검증 |
| 2026-12-12 | V2-READING-UI | 최민재(루트) | 이현우·윤서진·최민재 | 삽화와 패턴 컴포넌트를 빼고 최신 글과 한 열 목록, 본문과 이전 기록을 활자 중심으로 통일. 보존 안내·각주 이동·잘못된 커서와 빈 목록 유지 | `src/app/**`, `src/components/**`, `src/styles/**`, `tests/ui/**`, `docs/v2/PRD.md`, `README.md` | 교차 검토, 320·390·768·1280px, 키보드·각주·페이지 이동·404, lint·typecheck·전체 테스트·빌드 통과 | 동시 조회 시 간헐적 Data API 오류 재점검, 배포 여부 |
| 2026-12-12 | OPS-AGENT-SETUP-001 | 최민재(루트) | 최민재 | GitHub Issues와 기본 분류 라벨 5개, 단일 도메인 문서 규칙을 설정하고 외부 PR은 요청 분류에서 제외 | `AGENTS.md`, `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`, `docs/agents/domain.md`, `README.md`, GitHub 라벨 | GitHub 재조회로 4개 추가·기존 9개 유지 확인, 문서 링크·lint·typecheck·테스트 608건 통과 | 없음 |
| 2026-12-12 | V2-EDITORIAL-R1 | 최민재(루트) | 김도윤·박서연·최민재 | 국내 자료 범위, 전재물 중복 판정, 7일 사건과 1년 배경 구분, AI 편집자의 연결·질문 제안을 문서화 | `GLOSSARY.md`, `docs/adr/0001-separate-event-evidence-and-context.md`, `docs/v2/PRD.md`, `docs/v2/verification.md`, `README.md` | 코드 대조·문서 링크 확인, lint·typecheck·기존 테스트 608건 통과(신규 기준은 미구현) | 원문 확보 방식과 입력 한도 배분 |
| 2026-12-12 | V2-EDITORIAL-R2 | 최민재(루트) | 김도윤·박서연·최민재 | 무료 공급 경로, 매일 발견 기록 축적과 필요 시 원문 확보, 사건 근거 2~4건·배경 자료 0~3건과 총 7건 상한을 문서화 | `GLOSSARY.md`, `docs/adr/0002-discover-daily-fetch-on-demand.md`, `docs/v2/PRD.md`, `docs/v2/verification.md`, `README.md` | 코드 대조·링크 확인, lint·typecheck·기존 테스트 608건 통과(새 기준은 설계 단계) | AI 편집자의 주제 선택·즉시 발행 우선순위 |
| 2026-12-12 | V2-EDITORIAL-R3 | 최민재(루트) | 박서연·정도현·최민재 | 사건 검증과 편집 점수 분리, 질문 중심 배점, 최대 5개 후보 비교, 최근 4편과 차별화, 85점 즉시·70점 이상 마감 기준 문서화 | `GLOSSARY.md`, `docs/adr/0003-separate-evidence-from-editorial-ranking.md`, `docs/v2/PRD.md`, `docs/v2/verification.md`, `README.md` | 코드 대조·배점·경계 사례·링크 확인, lint·typecheck·기존 테스트 608건 통과(새 기준 미구현) | 동점 우선순위, 원고 탈락 시 재시도, 누적 후보 비교 방법 |
| 2026-12-12 | V2-SOURCE-01 | 최민재(루트) | 김도윤·박서연·정도현·최민재 | 정책브리핑 목록·제1유형 본문 수집, 로컬 입력 검사와 시범 원고 작성. 자동 점검 5건 중 4건 확보·3건 통과. 자동 작성용 독립 원문 쌍 0개 | `src/pipeline/collectors/{korea-policy-news,full-text-collector,index}.ts`, `src/pipeline/orchestrator/policy-news-check.ts`, `scripts/check-policy-news.ts`, `package.json`, `tests/{backend/korea-policy-news,integration/policy-news-check}.test.ts`, `docs/v2/{verification,visit-reservation-draft}.md`, `README.md` | 교차 검토·실물 대조, 신규 67건 포함 전체 675건·lint·타입·격리 빌드 통과 | 두 번째 독립 원문의 이용 범위 확인, 비공개 자동 생성 검증 |
| 2026-12-13 | V2-SOURCE-02 | 최민재(루트) | 김도윤·최민재 | 네이버를 발견 전용으로 분리하고 항목 오류 격리. 정책뉴스 로그인·이용 제한·입력 근거 검사 강화 | `src/pipeline/collectors/**`, `src/pipeline/orchestrator/policy-news-check.ts`, `src/repositories/supabase-article-full-text.repository.ts`, `scripts/check-policy-news.ts`, `tests/{backend,integration}/**` | 실제 목록 50건, 표본 5건 중 입력 통과 1건, 독립 쌍 0개 | 이용 조건과 원출처를 확인한 독립 자료 연결 |
| 2026-12-13 | V2-EDITOR-02 | 최민재(루트) | 박서연·최민재 | 원문 2~4건과 배경 최대 3건, 85/70점·7일 누적 선정, 편집 방향을 반영한 작성·의미 심사, 개인정보와 비용 차단. 검색 요약 대체 제거 | `src/contracts/editorial.ts`, `src/lib/ai/**`, `src/pipeline/{generation,orchestrator,quality}/**`, `src/prompts/**`, `tests/{content,fixtures,integration}/**` | 가상 모델 통합 40건 통과·교차 검토 | 실제 원문·사건 식별·영속 감사·실제 초안 대조 |
| 2026-12-13 | V2-REPLAY-02 | 최민재(루트) | 김도윤·박서연·최민재 | 과거 기사 식별자 사전 조회와 날짜별 선정 ID 분리, 마감 미달 응답·중복 알림 방지 시험, 비공개 14일 공급 진단 및 전환 기준 정리 | `supabase/migrations/202612130034_existing_article_ids.sql`, `src/{db/supabase,repositories,lib/ops}/**`, `src/app/api/cron/daily/route.ts`, `scripts/check-editorial-supply.ts`, `package.json`, `tests/**`, `AGENTS.md`, `docs/v2/verification.md`, `README.md` | 격리 PostgreSQL 키·권한 검사, 린트·타입·113개 파일 테스트 800개·격리 빌드 통과. 읽기 전용 공급 진단은 8개 구간 모두 미달 | 운영 DB 미적용·배포 보류. 실제 자료로 전환 조건 재검증 |
| 2026-12-26 | V2-DOMESTIC-01 | 최민재(루트) | 김도윤·박서연·최민재 | 두 국내 문서의 본문·출처·허용 범위를 개별 확인하고 별도 분석의 역할 제한. 공개 이력 비교, 비공개 Gemini 작성 명령과 로컬 감사 기록 추가 | `.gitignore`, `package.json`, `scripts/draft-reviewed-edition.ts`, `src/{contracts,lib/ai,pipeline/collectors,pipeline/orchestrator,prompts}/**`, `tests/{backend,content,integration}/**`, `README.md`, `docs/v2/verification.md` | 입력 2/2, 공개 13편 대조. 실제 요청 3회 중 마지막 시간 초과, 검증 원고 0편 | 추가 국내 독립 원문과 실제 검증 원고 필요 |
| 2026-12-26 | V2-REVIEW-4139 | 최민재(루트) | 김도윤·박서연·이현우·최민재·윤서진 | 마지막 커밋 대비 규칙·요건 교차 검토. 읽기 재시도, 원문/근거·연락처·수치 검사, 중복 판별, 전면 수집 장애 기록, 정상 보류 후보 이월, 비용 미상 차단·검토용 중간 저장 및 14일 실적 검증 강화(이월 후 재심사 4회·편집 보류·하위 모델의 후보 재사용 시 최초 거절 근거 보존 포함) | `src/{db/supabase,repositories,lib/ai,pipeline,prompts}/**`, `scripts/{draft-reviewed-edition,check-private-coverage}.ts`, `package.json`, `tests/{backend,content,integration}/**`, `docs/v2/{verification,review-2026-12-26}.md`, `README.md` | 린트·타입·117개 파일 테스트 882개·격리 빌드, 브라우저 20개 조합 확인. 실제 실적 0/8 | 원문 지속 공급·실물 대조·외부 알림·14일 기준 미달, 배포 보류 |
| 2026-12-26 | V2-GEMINI-RECOVERY | 최민재(루트) | 박서연·최민재·정도현 | 비공개 Gemini 서버 스트리밍·요청당 120초·완료 및 사용량 추적·중단 차단. 당일 실패 기록과 같은 자료로 수동 원고만 1회 별도 예약. 예약 실행 개발본 요청당 60초와 생성 단계 상한 적용 | `src/lib/{ai/private-*,ops/configured-supabase-automation.ts}`, `src/pipeline/orchestrator/supabase-daily-integration.ts`, `scripts/draft-reviewed-edition.ts`, `tests/integration/{private-gemini,cron-route,supabase-daily-integration}.test.ts`, `docs/v2/verification.md`, `README.md` | 국내 원문 2건·공개 13편 대조, 실측 47.297초·비공개 1편. 모의 Cron·임대 22건, 교차 검토, 타입·린트·117개 파일 892개 테스트·격리 빌드 통과. 실적 검사 0/8 | 기존 미상 사용량·독립 심사·운영 전환 미완료. 기존 지문으로 미종료 실행 확인 후 배포 판단 |
| 2026-12-26 | UI-26-REDESIGN | 최민재(루트) | 이현우·윤서진·최민재 | WIRED의 제호와 Anthropic의 여백, Ghost의 고딕 위계를 참고해 한 열 목록·상세·보관함·404·본문 건너뛰기와 한글 제목 줄바꿈 통일. 동적 Pretendard와 쉼표 파비콘, SVG 이동 표시 적용. Al Jazeera의 정보 구분도 참고한 별도 비공개 비교 시안 10종 | `src/{app,components,styles}/**`, `public/fonts/pretendard-license.txt`, `package*.json`, `tests/ui/{home-presentation,presentation}.test.ts`, `README.md` | UI 14개, 브라우저 20조합 가로 넘침·자동 접근성 위반 0, 첫 화면 장식 0개, 시안 10종×3폭 비교. 전체 검사·빌드 통과 | 비교 파일은 로컬 전용, 운영 사이트는 기존 카드 12개 유지. 시안 선택·배포 별도 |
| 2026-12-26 | MAG-05 | 최민재(루트) | 이현우·윤서진·최민재 | 5번 매거진 시안을 메인·상세에 적용. 날짜·표제·요약 공유, 18px 본문과 질문 강조, 지난 글·이전 기록의 목록 의미 및 탐색 유지 | `src/app/{globals.css,page.tsx,archive/page.tsx}`, `src/components/{site-header,edition-label,news-card,published-post-article}.tsx`, `src/styles/{gallery,article,archive}.module.css`, `tests/ui/{home,archive}-presentation.test.ts`, `README.md` | 린트·타입·894개 테스트·격리 빌드 통과, Chromium 4폭×5화면 키보드·가로 넘침·자동 접근성 검사 통과, 390/1280px 편집본 시각 확인 | 로컬 전용, 실제 VoiceOver·운영 배포 미실시 |
| 2026-12-26 | SEP-REVIEW-01 | 최민재(루트) | 김도윤·박서연·최민재 | 9월 주간 특집의 자료 기간·당시 관점과 실제 공개일을 구분 | `GLOSSARY.md`, `README.md` | 겹치지 않는 5개 구간 읽기 전용 집계, 저장 발행일 30일·2,697건, 짧은 근거 연결 1,932건 | 원발행일과 독립 원문 검증 전. 9월 생성·발행·Cron 변경 없음 |
| 2026-12-26 | AUTO-WEEK-01 | 최민재(루트) | 김도윤·박서연·최민재·이현우 | 지난 주간의 국내 자료 자동 발견·전문 검사·비공개 비교 주제 선정·작성·편집과 근거 대조·수정 후 재검증. 당일 한도와 발행 차단 유지 | `scripts/draft-week.ts`, `package.json`, `src/lib/ai/{weekly-requests,private-manuscript}.ts`, `src/pipeline/{collectors/korea-policy-news,orchestrator/weekly-*,orchestrator/editorial-history,quality/weekly-writing}.ts`, `tests/{backend,content,integration}/**`, `README.md` | 독립 검토·린트·타입·119개 파일 954건·격리 빌드 통과. 9/1~6 실제 전문 5건, 예약 단계 보류·모델 0회 | 실모델 전 과정·가독성 검증과 독립 사건 출처 확보 필요 |
| 2026-12-26 | AUTO-WEEK-02 | 최민재(루트) | 박서연·이현우·최민재 | 9월 첫 주 한정 4회 승인 중 3회로 비공개 비교 글 작성·대조. 예약 직후 KST 재검사. 공개 GitHub용 변경에서 비공개 원고 제외, 화면과 편집 작업을 분리 | `scripts/draft-week.ts`, `.gitignore`, `docs/v2/{PRD,verification}.md`, `README.md` | 초안·결과·출처 지문 확인, 린트·타입·954건 통과, 공개·운영 DB 쓰기 없음 | 기술과 교육의 관련성·출처 독립성 검증 필요. `codex/editorial-weekly`는 034 미적용 상태에서 운영 브랜치와 분리 |
| 2026-12-26 | GIT-WEEK-01 | 최민재(루트) | 최민재 | 화면과 비공개 편집 기능을 두 커밋으로 분리해 GitHub `codex/editorial-weekly`에 푸시. 비밀정보·비공개 원고·일회성 예외 제외 | `4139ebb..abf2c8e` 기준 115개 파일 | 119개 파일 954개 테스트, 린트·타입 검사·Git 반영 파일만 사용한 격리 빌드 통과 | 운영 DB 함수 적용과 main 병합·배포는 별도 |
| 2026-12-26 | DOC-LOG-01 | 최민재(루트) | 최민재 | 8~12월 개발 작업일지와 9월 실험 판정, GitHub 반영 범위와 후속 조건 기록 | `README.md` | Git 이력·실험 보고서·문서 링크 대조 | 편집 기준 보완과 독립 원문 확보 |
| 2026-12-27 | DOC-SPLIT-01 | 최민재(루트) | 최민재 | README를 서비스 이용 안내로 정리하고 개발일지·기술 문서·검증·후속 과제를 worklog.md로 이동. 기존 기록의 파일명은 당시 기준으로 보존 | `README.md`, `worklog.md`, `AGENTS.md`, `coder/05_*.md`, `coder/06_*.md`, 개발 브랜치의 `docs/agents`·`docs/v2` 참조 | 이전 변경 기록 116건 대조, 링크·표 형식·문서 전용 변경 확인 | 이후 개발 기록은 worklog.md에 추가 |
| 2026-12-27 | MAG-05-PROD | 최민재(루트) | 최민재·정도현 | `b67e645`에 화면 커밋 `7b06b5d`만 통합. 한 열 목록·상세·이전 기록과 자체 호스팅 폰트 적용. 편집 엔진·DB·Cron 제외 | `src/{app,components,styles}`, `public/fonts`, `package*.json`, `tests/ui`, `worklog.md` | 독립 검토·린트·타입 검사·빌드·UI 16건 통과. 전체 592건 중 558건 통과, 실패 34건은 기존 main과 동일. 별도 복사본에서 테스트 원문 기한만 갱신하면 592건 통과 | 9월 11일에 만료된 테스트 자료 수정은 배포에서 제외 |
| 2026-12-27 | MAG-05-TEST | 최민재(루트) | 박서연·정도현·최민재 | 테스트 원문에 모듈 실행 시점부터 30일의 보존 기간을 부여해 재시도 때도 동일한 요청 지문을 유지. 만료 1ms 전 허용·만료 시각 차단 검사 추가. 비공개 원고와 로컬 Vercel 설정을 Git에서 제외하고 운영 화면 검증 결과 기록 | `tests/fixtures/content/quality.ts`, `tests/content/generation.test.ts`, `.gitignore`, `worklog.md` | 독립 검토·린트·타입 검사·빌드·107개 파일 593건 통과, 기존 실패 파일 4개 45건 별도 통과, Git 제외 경로 확인 | 운영 원문 보존 정책·DB·Cron 변경 없음 |

### 2026년 8월

| 날짜 | 작업 ID | 기록자 | 참여 프로필 | 변경 요약 | 영향 파일 | 검증 | 남은 결정 |
|---|---|---|---|---|---|---|---|
| 2026-08-12 | PLAN-001 | 최민재(루트) | 전체 | 서비스 목적, 네 영역 게시물, 갤러리형 UI와 하루 한 번 자동 운영 범위 정의 | `README.md` | 사용자 요구와 문서 대조 | 서비스명 확정 |
| 2026-08-12 | PLAN-002 | 최민재(루트) | 김도윤·박서연·이현우·최민재 | 역할별 시니어 프로필과 완료 기준 작성 | `coder/*.md` | 프로필 4개 파일 확인 | 없음 |
| 2026-08-12 | PLAN-003 | 최민재(루트) | 전체 | 서브 에이전트 파일 소유권, 계약 우선, 단계별 병렬 개발과 검토 게이트 수립 | `AGENTS.md`, `README.md` | 문서 구조·역할 경계 검토 | 없음 |
| 2026-08-12 | PLAN-004 | 최민재(루트) | 전체 | 두 차례 역할 토론으로 기술 구성, 근거 정책, 콘텐츠·UI 계약, M0~M5 계획 확정 | `README.md`, `AGENTS.md` | 네 역할의 수용·수정·반대 의견 통합 | LLM·DB·배포 공급자와 정확한 실행 시각 |
| 2026-08-12 | M0-BASE-001 | 최민재(루트) | 최민재 | Next.js·TypeScript 애플리케이션, 고정 의존성, 환경 변수·린트·테스트·빌드 설정 초기화 | `package*.json`, `.env.example`, `.gitignore`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts` | 설치 감사 취약점 0, lint·typecheck·test·build 통과 | 운영 DB·LLM·배포 공급자 |
| 2026-08-12 | M0-CONTRACT-001 | 최민재(루트) | 김도윤·박서연·최민재 | 기사·근거·주제·콘텐츠·공개 조회·파이프라인 계약과 교차 검토 보완 구현 | `src/contracts/**`, `src/lib/config/env.ts`, `tests/contracts/**`, `tests/config/**`, `tests/fixtures/**` | 엄격 날짜·URL·주장 그래프·상태 불변 조건 포함 전체 38개 테스트 통과 | DNS·리다이렉트 SSRF 방어는 실제 수집기에 추가 |
| 2026-08-12 | M0-DATA-001 | 최민재(루트) | 김도윤 | 15건 샘플의 공개 전용 인메모리 저장소, 최신순 12건 조회, 안전한 불투명 커서와 상세 조회 구현 | `src/repositories/**`, `tests/backend/**` | 저장소 테스트 7개 및 전체 검사 통과 | 후속 M1에서 Firestore 선택 경계 추가 완료 |
| 2026-08-12 | M0-AI-001 | 최민재(루트) | 박서연 | 100점 후보 점수·임계값, claim-evidence 1차 품질 게이트, 단일 출처 제한과 생성 프롬프트 골격 구현 | `src/pipeline/scoring/**`, `src/pipeline/quality/**`, `src/prompts/**`, `tests/content/**` | 콘텐츠 테스트 15개 및 전체 검사 통과 | 신호 산출기·LLM 공급자·의미 품질·주제 중복 검사 |
| 2026-08-12 | M0-FRONTEND-001 | 최민재(루트) | 이현우 | 12건 갤러리, 상세 네 영역·각주, 추상 패턴, 페이지네이션, 복구·404·오류·샘플 안내 화면 구현 | `src/app/**`, `src/components/**`, `src/styles/**`, `tests/ui/**` | 390/768/1280px 1/2/3열, 홈·상세·잘못된 커서·404, 콘솔 경고·오류 0 | 실제 DB 연결, axe·색 대비·완전한 키보드 자동 검사 |
| 2026-08-12 | M0-INTEGRATION-001 | 최민재(루트) | 전체 | 교차 검토 지적을 계약·품질 게이트에 반영하고 Next.js·React 지침에 맞춰 통합 검증, Next 개발 서버 자동 에이전트 규칙 유지 | `AGENTS.md`, `README.md`, 전체 구현 | lint·typecheck·38 tests·production build·브라우저 검증 통과 | M1 DB 수직 절편 착수 |
| 2026-08-12 | M1-FIREBASE-DECISION-001 | 최민재(루트) | 김도윤·최민재 | PostgreSQL·Drizzle 계획을 Firebase Cloud Firestore Standard와 공식 Node.js 서버 클라이언트로 변경 | `package*.json`, `.env.example`, `next.config.ts`, `AGENTS.md`, `coder/*.md`, `README.md` | 공식 문서 대조, 의존성 audit 취약점 0 | 실제 Firebase 프로젝트와 배포 환경 |
| 2026-08-12 | M1-FIRESTORE-001 | 최민재(루트) | 김도윤 | 메모리/Firestore 선택, KST 날짜 컨테이너·불변 리비전·slug 예약, published-only 커서 조회와 Emulator 전용 멱등 시드 구현 | `src/db/firestore/**`, `src/repositories/**`, `scripts/seed-firestore.ts`, `firestore.*`, `firebase.json`, `tests/backend/**` | backend 16개 및 전체 58개 테스트, lint·typecheck·build 통과 | 실제 Emulator·ADC 통합 검증 |
| 2026-08-12 | M1-FIRESTORE-REVIEW-001 | 최민재(루트) | 박서연·최민재 | 공개 출처 필수·중복 차단, KST 날짜·리비전 시각 불변 조건, 고아 slug 오류, 운영 Emulator·named DB 차단과 IAM 경계 보완 | `src/contracts/**`, `src/lib/config/env.ts`, `src/repositories/firestore-published-post.repository.ts`, `tests/**`, `README.md` | 교차 검토 게이트, 전체 58개 테스트와 audit 0 통과 | 원자 발행기·IAM 분리·Emulator 동시성 smoke test |
| 2026-08-12 | M2-SOURCE-001 | 최민재(루트) | 김도윤·박서연 | 공식 RSS·API, robots와 이용 조건 조사 후 MSIT 공식 RSS만 활성 채택하고 에듀프레스·정책브리핑·교육부·KERIS 제외 사유 기록 | `README.md`, `src/pipeline/collectors/source-registry.ts` | 공식 안내·실제 HTTPS XML·robots 확인 | 이용 허락이 명확한 독립 교육 보도 출처 확보 |
| 2026-08-12 | M2-CONTRACT-001 | 최민재(루트) | 김도윤·박서연·최민재 | 수집원 정책·요청 한도·부분 실패 계약, 발행일 정밀도와 AI·디지털 최소 선정점수 추가 | `src/contracts/**`, `tests/contracts/**`, `tsconfig.json` | 계약 테스트 18개, typecheck 통과 | 운영 전 DNS 재해석 방어 강화 |
| 2026-08-12 | M2-BACKEND-001 | 최민재(루트) | 김도윤 | 안전한 RSS 수집, 날짜·URL·제목 정규화, SHA-256 지문, 연결 중복 제거와 인메모리 멱등 저장 구현 | `src/pipeline/{collectors,normalize,deduplicate}/**`, `src/repositories/article-memory.repository.ts`, `tests/backend/**` | 백엔드 신규 18개 테스트, 실제 MSIT RSS 50건 수집 성공 | 실행 간격 영속 강제와 기사 영속 저장 |
| 2026-08-12 | M2-AI-001 | 최민재(루트) | 박서연 | 한국어 주제 신호·과거 제목/지문 새로움·출처 그룹 신뢰도와 RSS 요약 근거 후보 생성 구현 | `src/pipeline/{scoring,retrieval}/**`, `tests/content/**` | 콘텐츠 신규 테스트 및 전체 검사 통과 | 실제 기사 회귀세트, 단일 공식 출처 효과·전망 의미 차단 |
| 2026-08-12 | M2-INTEGRATION-001 | 최민재(루트) | 김도윤·박서연·최민재 | Firebase 없는 `collect → normalize → deduplicate → memory upsert → score → evidence candidate` 부분 실패 흐름과 CLI 연결 | `src/pipeline/orchestrator/**`, `scripts/run-news-ingestion.ts`, `package*.json`, `tests/integration/**`, `README.md` | 부분 실패·재실행·전체 실패 통합 테스트, 실제 CLI는 50건·게시 0건 | 영속 저장·독립 근거·LLM·Cron 연결 |
| 2026-08-13 | M2-REVIEW-001 | 최민재(루트) | 박서연·최민재 | 교차검토에서 수집기 throw·잘못된 결과 격리, outcome source 일치, RSS 요약 권한 강등, 발행일 정밀도 필수화와 same-origin 리다이렉트 제한 보완 | `src/contracts/**`, `src/pipeline/{collectors,retrieval,orchestrator}/**`, `tests/**`, `README.md` | P0 없음, lint·typecheck·전체 test·build 통과 | DNS 재바인딩 방어, 실행 간격 영속 강제, 사건 단위 유사도 개선 |
| 2026-08-13 | M3-CONTRACT-001 | 최민재(루트) | 박서연·최민재 | 생성 목적·모델 사용량·호출 감사·2회 예산·의미 finding 계약과 AI SDK 7 핵심 의존성 추가 | `package*.json`, `src/contracts/generation.ts`, `tests/contracts/**` | 계약 테스트·typecheck·audit 취약점 0 | 실제 공급자·모델·가격표 선택 |
| 2026-08-13 | M3-AI-002 | 최민재(루트) | 박서연 | 공급자 중립 구조화 생성, 근거 전용 v2 프롬프트·연락처 제거, AI SDK 어댑터와 실제 호출 없는 fake 공급자 구현 | `src/pipeline/generation/**`, `src/prompts/**`, `tests/content/generation.test.ts` | 생성 테스트 8개, 출력·사용량·오류·인젝션 경계 통과 | 실제 공급자 구조화 출력 호환성 검증 |
| 2026-08-13 | M3-QUALITY-003 | 최민재(루트) | 박서연 | 홍보·과장, claim별 단일계열 인과·전망, 공개 문장·claim 수치 근거와 외부 의미 결과를 fail-closed 검사 | `src/pipeline/quality/**`, `tests/content/semantic-quality.test.ts`, `tests/fixtures/content/semantic.ts` | 의미 품질 테스트 22개 통과 | 패턴 밖 동의어·한글 수량·과거 사건 중복 |
| 2026-08-13 | M3-INTEGRATION-001 | 최민재(루트) | 박서연·최민재 | 생성→구조·의미 검사→최대 1회 수정→재검사→통과본만 반환하는 보류 오케스트레이터와 생성·평가·실패 호출의 통합 감사·예산 누적 구현 | `src/pipeline/orchestrator/**`, `tests/integration/**`, `README.md` | lint·typecheck·17파일 140테스트·build·audit 0 통과 | 감사 가능한 실제 의미 평가기, 영속 일일 예산 ledger |
| 2026-08-13 | M3-REVIEW-001 | 최민재(루트) | 박서연·최민재 | 미평가 환각 통과, claim 혼합 인과 희석, 공개 수치 우회, 실패·평가 호출 예산 누락을 교차검토로 재현하고 fail-closed·통합 ledger로 보완 | `src/pipeline/{generation,quality,orchestrator}/**`, `src/prompts/**`, `tests/**`, `README.md` | 4차 검토에서 P0/P1 없음, 전체 검사 통과 | 호출 전 비용 hard cap과 외부 evaluator 버전 감사 |
| 2026-08-13 | M4-CONTRACT-001 | 최민재(루트) | 김도윤·최민재 | KST 일일 실행 저널, lease·fence, 단계 시도·재시도 정책, 사용량·종료 상태 불변 계약 구현 | `src/contracts/{automation,pipeline}.ts`, `tests/contracts/**` | 계약 회귀 테스트와 typecheck 통과 | 운영 저장소의 서버 시각·트랜잭션 CAS |
| 2026-08-13 | M4-BACKEND-001 | 최민재(루트) | 김도윤 | 단일 프로세스 메모리 일일 실행 저장소, 원자 acquire, 만료 회수, token·fence·revision CAS와 append-only 저널 구현 | `src/repositories/memory-daily-run.repository.ts`, `src/pipeline/orchestrator/daily-run-store.ts`, `tests/backend/**` | 저장소 13개 회귀 테스트, stale writer·만료 finish·저널 회귀 차단 | 다중 인스턴스 영속 저장소 |
| 2026-08-13 | M4-INTEGRATION-001 | 최민재(루트) | 최민재 | 단계 지문 재개, 제한 재시도, 예산·중단 차단, validate→publish 순서, 발행 모호성·캐시 경고와 외부 쓰기 없는 dry-run 구현 | `src/pipeline/orchestrator/run-daily-pipeline.ts`, `scripts/run-daily-dry-run.ts`, `package.json`, `tests/integration/**` | 일일 실행 14개 회귀 테스트와 dry-run 성공 | 실제 단계 조립, Cron·알림 |
| 2026-08-13 | M4-REVIEW-001 | 최민재(루트) | 김도윤·최민재 | 종료 직전 중단 후 publish 부활, 만료 finish 선점, 실패 모델 비용 재시도, cache crash 상태 강등을 재현하고 원자 finish·fencing·fail-closed 예산으로 보완 | `src/contracts/**`, `src/pipeline/orchestrator/**`, `src/repositories/**`, `tests/**`, `README.md` | P0 해소, lint·typecheck·19파일 170테스트·build·audit 0·dry-run 통과 | 서버 시각 영속 저장, 실제 발행 사후 조정 |
| 2026-08-13 | M5-AI-001 | 최민재(루트) | 박서연 | M3 생성 결과를 검증 완료·품질 보류·예산 차단·공급자 실패로 안전하게 변환하고 사용량을 보존하는 일일 단계 매핑 구현 | `src/pipeline/generation/daily-generation-mapping.ts`, `tests/content/daily-generation-mapping.test.ts` | 신규 매핑 17개, 콘텐츠 72개 테스트·typecheck·lint 통과 | 실제 공급자·의미 평가기 선택 |
| 2026-08-13 | M5-BACKEND-001 | 최민재(루트) | 김도윤 | 설정·부모 계보·payload 지문, 단계-kind 제한, put-once와 중단 후 단계 조회를 갖춘 인메모리 실행 workspace 구현 | `src/repositories/memory-pipeline-workspace.repository.ts`, `tests/backend/memory-pipeline-workspace.repository.test.ts` | 신규 13개, 백엔드 61개 테스트·typecheck·lint 통과 | 영속 workspace의 fence CAS·호출 장부 |
| 2026-08-13 | M5-INTEGRATION-001 | 최민재(루트) | 김도윤·박서연·최민재 | RSS 중단 신호, 결정론적 complete-link 주제 묶음, 단일 공식 RSS 0-call 보류와 M2→M3→M4 메모리 수직 절편·안전 재개 CLI 구현 | `src/pipeline/{collectors,orchestrator}/**`, `scripts/run-memory-daily-pipeline.ts`, `package.json`, `tests/integration/**`, `README.md` | lint·typecheck·23파일 213테스트·build·audit 0 통과 | 이용 허락된 독립 출처, 실제 모델·평가기, 영속 실행 저장소·Cron |
| 2026-08-13 | M5-REVIEW-001 | 최민재(루트) | 최민재 | 0-call 보류·계보 일치·중단 후 사용량·미증명 모델 회수·외부 비게시를 교차 검토하고 최대 제한 시간 lease와 평가기 사전검사를 보완 | `src/pipeline/orchestrator/**`, `tests/integration/**`, `README.md` | P0/P1 없음, 최종 lint·typecheck·23파일 213테스트·build·audit 0·dry-run 통과 | 실제 모델 전 영속 invocation fence ledger |
| 2026-08-13 | M6-SUPABASE-DECISION-001 | 최민재(루트) | 김도윤·최민재 | 운영 DB를 기존 Supabase PostgreSQL 프로젝트로 확정하고 publishable/secret 권한과 환경 경계로 문서·프로필 갱신 | `AGENTS.md`, `coder/*.md`, `.env.example`, `src/lib/config/env.ts`, `package*.json`, `README.md` | 환경 계약 9개, 의존성 audit 취약점 0 | secret key와 Cron 배포 환경 |
| 2026-08-13 | M6-SUPABASE-SCHEMA-001 | 최민재(루트) | 김도윤 | private 핵심·관계 테이블, 공개 published 투영, 불변 감사 trigger, 검증 publication artifact, 일일 실행·원자 발행 RPC와 RLS/GRANT migration 구현 | `supabase/migrations/**`, `tests/backend/supabase-schema.test.ts` | 정적 schema 테스트 7개·lint·typecheck 통과 | 사용자 승인 후 실제 PostgreSQL 컴파일·적용 검증 |
| 2026-08-13 | M6-SUPABASE-REPO-001 | 최민재(루트) | 김도윤 | Data API 기반 published-only 공개 조회와 Supabase RPC 기반 fenced DailyRunStore, 서버 전용 client factory 구현 | `src/db/supabase/**`, `src/repositories/supabase-*.ts`, `tests/backend/supabase-*.test.ts` | 전체 28파일 251테스트·lint·typecheck·build·audit 0 통과 | 실제 원격 RLS·RPC smoke test |
| 2026-08-13 | M6-GIT-001 | 최민재(루트) | 최민재 | 프로젝트 전체를 GitHub `moodoocoding/schoolnews`의 `main` 브랜치 최초 이력으로 기록하고 로컬 비밀·빌드 산출물을 제외 | 전체 추적 파일, `.gitignore`, `README.md` | 커밋 전 비밀값·추적 대상 검사 및 전체 검증 결과 재확인 | 후속 변경은 기능 단위 커밋으로 기록 |
| 2026-08-13 | M6-SUPABASE-DEPLOY-001 | 최민재(루트) | 김도윤·최민재 | 기존 Supabase 프로젝트에 forward-only migration을 적용하고 공개 조회·private/RPC 차단·강제 RLS를 원격 검증 | 원격 Supabase schema, `.env.local`, `README.md` | private 14개·RPC 5개·RLS 강제, 공개 Data API `200 []`, private `404`, 서버 RPC `401` | secret key·영속 workspace·발행 어댑터 연결 |
| 2026-08-13 | M7-SUPABASE-WORKSPACE-001 | 최민재(루트) | 김도윤·최민재 | DB 서버 시각 lease·token·fence·revision CAS에 묶인 generate·validate artifact RPC와 Supabase workspace 저장소 구현 | `supabase/migrations/202608130002_*`, `src/db/supabase/pipeline-workspace.data-source.ts`, `src/repositories/supabase-pipeline-workspace.repository.ts`, `tests/backend/supabase-pipeline-workspace*` | 실제 PostgreSQL rollback 컴파일, workspace 18개 회귀 테스트 | 운영 migration 적용과 stage factory 연결 |
| 2026-08-13 | M7-SUPABASE-CONTENT-001 | 최민재(루트) | 김도윤·최민재 | 수집 domain+artifact와 선정 domain+artifact를 각각 한 트랜잭션에 저장하고 동일 ID의 모든 관계형 필드를 불변 비교하는 server-only RPC·저장소 구현 | `supabase/migrations/202608130003_*`, `src/db/supabase/content-persistence.data-source.ts`, `src/repositories/supabase-content-persistence.repository.ts`, `tests/backend/supabase-content-persistence*` | 초기 PostgreSQL rollback 컴파일, 최종 정적 content persistence 회귀 통과 | 최종 통합 SQL 컴파일과 canonical survivor 정책 |
| 2026-08-13 | M7-SUPABASE-PUBLISH-001 | 최민재(루트) | 김도윤·박서연·최민재 | 검증 generation의 품질·계보를 결정론적 publication과 대조하고 모호 응답을 자동 재시도하지 않는 원자 발행 어댑터 구현 | `src/pipeline/{quality,orchestrator}/**`, `src/db/supabase/publisher.data-source.ts`, `src/repositories/supabase-publisher.repository.ts`, `tests/{backend,content,integration}/**` | 전체 검사와 공개 문장 근거 회귀 통과 | commit receipt 조정 RPC와 승인된 실제 발행 시험 |
| 2026-08-13 | M7-RUNNER-AUTHORITY-001 | 최민재(루트) | 최민재 | 일일 단계에 비로그 lease token·fence·journal revision을 전달하고 결정론적 validate를 모델 비용 단계에서 제외 | `src/pipeline/orchestrator/run-daily-pipeline.ts`, `tests/integration/**`, `src/db/supabase/configured-write.repositories.ts` | stale lease 컨텍스트 회귀 포함 전체 검사 통과 | Supabase 운영 stage 조립 |
| 2026-08-13 | M7-SUPABASE-LOCKED-CLOCK-001 | 최민재(루트) | 김도윤·최민재 | 적용된 001을 수정하지 않고 acquire/checkpoint/finish/publish가 daily row lock 뒤 서버 시각을 읽도록 네 RPC를 교체하는 forward migration 추가 | `supabase/migrations/202608130004_*`, `tests/backend/supabase-locked-server-clock-schema.test.ts` | 001과 clock 위치 외 exact 비교 10개·backend/typecheck/lint 통과 | 적용 전 실제 PostgreSQL 통합 컴파일·lock wait 회귀 |
| 2026-08-13 | M8-GEMINI-001 | 최민재(루트) | 박서연·최민재 | Google Gemini 기사 생성·외부 의미 평가와 최신 Flash→Flash-Lite 제한적 자동 강등, 물리 호출별 감사·예산 경계 추가 | `src/lib/ai/**`, `src/pipeline/{generation,orchestrator}/**`, `src/contracts/generation.ts`, `supabase/migrations/202608130005_*`, `.env.example`, `package*.json`, `tests/**` | 실제 키 모델 목록 조회와 Gemini 3.6 최소 생성 성공, fallback 회귀·전체 검사 | 무료 등급 정책 정기 확인, 영속 invocation intent/fence ledger |
| 2026-08-13 | M9-COLLECT-SAFETY-001 | 최민재(루트) | 김도윤·박서연·최민재 | MSIT 응답 실측에 따른 15초 제한과 단계별 timeout, 출처별 24시간 서버 예약 RPC·CLI 연결, Gemini 전송 전 학생 식별정보·전체 입력량 차단 및 독립 출처 권리 재조사 | `src/pipeline/collectors/**`, `src/prompts/**`, `src/pipeline/generation/generation-support.ts`, `src/{db,repositories}/**`, `scripts/run-memory-daily-pipeline.ts`, `supabase/migrations/202608130006_*`, `tests/**`, `README.md` | 실제 MSIT 요청 1회, 수집·개인정보·간격 예약 회귀와 전체 검사 | 독립 언론 서면허락, upstream provenance |
| 2026-08-13 | M9-SUPABASE-006-APPLY | 최민재(루트) | 최민재 | 기존 Supabase 프로젝트에 source collection reservation migration 적용 및 오늘의 MSIT 냉각 시간 안전 초기화 | `supabase/migrations/202608130006_*`, `.env.local`(Git 제외), `README.md` | SQL Editor 성공, Secret Key 읽기 RPC, 정책 불일치 무변경 검사, allowed→TOO_SOON 확인 | 다음 허용 시각 이후 실제 일일 수집 검증 |
| 2026-08-13 | M10-SUPABASE-002-005-APPLY | 최민재(루트) | 김도윤·박서연·최민재 | workspace·content persistence·locked server clock·Gemini fallback audit migration을 rollback compile 후 기존 프로젝트에 순차 적용 | `supabase/migrations/202608130002_*`~`005_*`, `.env.local`(Git 제외), `README.md` | 정적 26 tests/typecheck, 원격 통합 compile+rollback, 기존 행·제약·RPC 대조, 네 migration 성공, Secret 허용·publishable 42501 확인 | invocation ledger·publish receipt 후 운영 stage 연결 |
| 2026-08-13 | M10-MODEL-LEDGER-001 | 최민재(루트) | 김도윤·최민재 | score evidence 계보·lease/fence/revision·일일 예산에 묶인 모델 호출 intent 예약, strict audit finalize와 generate artifact 결속 구현·적용 | `supabase/migrations/202608130007_*`, `src/{db,repositories}/**model-invocation*`, `tests/backend/model-invocation*`, `README.md` | 원격 compile+rollback·적용 성공, Secret 빈 조회 `null`, publishable HTTP 401, 관련 39 tests·typecheck·lint 통과 | 운영 stage factory에서 Gemini 물리 호출 전후 조립 |
| 2026-08-13 | M10-PUBLISH-RECEIPT-001 | 최민재(루트) | 김도윤·최민재 | 발행 응답 유실 때 run·revision·validation artifact 기준으로 commit 여부만 조정하는 server-only receipt RPC·저장소 구현·적용 | `supabase/migrations/202608130008_*`, `src/{db,repositories}/**publish-receipt*`, `tests/backend/publish-receipt*`, `README.md` | 원격 compile+rollback·적용·권한 smoke, receipt 회귀 포함 관련 39 tests·typecheck·lint 통과 | publisher timeout 경로에 조회 1회 연결 |
| 2026-08-13 | M11-MODEL-LEDGER-BRIDGE-001 | 최민재(루트) | 박서연·최민재 | 생성·의미 평가 fallback의 각 물리 route를 007 fresh-only 예약·finalize·exact audit 조정에 연결 | `src/pipeline/generation/ledgered-generated-post-provider.ts`, `src/pipeline/orchestrator/ledgered-semantic-evaluator.ts`, `tests/content/model-invocation-ledger-bridge.test.ts` | 신규 15 tests, content 92 tests, typecheck·lint 통과 | completed post·review 영속 복구 저장소 |
| 2026-08-13 | M11-SUPABASE-PUBLICATION-001 | 최민재(루트) | 김도윤·최민재 | 공통 artifact descriptor, explicit stage authority, 결정론적 validate publication, publish 1회와 008 기반 중단·응답 유실 복구 수직 절편 구현 | `src/{pipeline/orchestrator,repositories}/**`, `tests/{backend,integration}/**`, `README.md` | fake-only publication E2E, lease 회수·checkpoint 응답 유실 회귀, 전체 검사 | collect→score 운영 factory·Cron 연결 |
| 2026-08-13 | M12-SUPABASE-BUDGET-001 | 최민재(루트) | 박서연·최민재 | completed model intent는 실제 audit 사용량, reserved intent는 예약 상한으로 호출 전 예산을 합산하는 009 forward migration 작성 | `supabase/migrations/202608130009_*`, `tests/backend/model-invocation-budget-schema.test.ts` | 007·009 정적 13 tests, backend·typecheck·lint 통과 | 실제 PostgreSQL compile·원격 적용 |
| 2026-08-13 | M12-SUPABASE-DAILY-FACTORY-001 | 최민재(루트) | 김도윤·박서연·최민재 | 출처 예약·003 수집/선정·007 모델 장부·002 검증·발행·008 영수증을 fake-only 5단계 factory로 조립 | `src/pipeline/orchestrator/**`, `src/repositories/**`, `tests/{backend,integration}/**`, `README.md` | exact 계보·commit-uncertain lease 회수·0-call 보류·발행 회귀 통과 | 009 적용 후 실제 단일 공식 RSS no-publish 실행 |
| 2026-08-13 | M13-SUPABASE-009-011-APPLY | 최민재(루트) | 김도윤·박서연·최민재 | 실제 사용량 예산, 최근 발행 이력, artifact 실행일 결속 forward migration을 기존 프로젝트에 순차 적용 | `supabase/migrations/202608130009_*`~`011_*`, `.env.local`(Git 제외), `README.md` | SQL Editor transaction 성공, 010 Secret Key RPC 실조회 0건, 카탈로그·권한 검사 | 수동 적용 migration ledger 대조 |
| 2026-08-13 | M13-OPS-AI-001 | 최민재(루트) | 박서연·최민재 | Gemini 물리 route별 raw factory, 보수적 입력 예약, 의미 평가 오류 audit 보존과 운영 env 활성화 게이트 구현 | `src/lib/ai/**`, `src/pipeline/orchestrator/ai-sdk-semantic-evaluator.ts`, `tests/content/**` | 관련 32 tests, content 98 tests, typecheck·lint 통과 | 첫 실제 eligible 호출의 예약량 telemetry 확인 |
| 2026-08-13 | M13-TEST-PUBLICATION-001 | 최민재(루트) | 김도윤·박서연·최민재 | 당일·프로젝트 이중 확인 뒤 fixture 근거와 fake 모델로 실제 Supabase 전체 계보를 통과한 개발용 게시물 1건 발행 | `scripts/publish-supabase-test-post.ts`, `src/{db,pipeline,repositories}/**`, `tests/**`, `README.md` | 2 model audit, 5단계 성공, 공개 Data API 1건, 로컬 홈·상세·콘솔 오류 0 | 실제 기사로 교체 전 개발용 표시 유지 |
| 2026-08-13 | M13-CRON-001 | 최민재(루트) | 최민재 | 인증 우선 Next.js Cron endpoint, 240초 runner 한도, 매일 KST 07:00 Vercel Cron 설정과 정직한 실패 응답 구현 | `src/app/api/cron/daily/route.ts`, `src/lib/ops/configured-supabase-automation.ts`, `vercel.json`, `.env.example`, `tests/integration/cron-route.test.ts` | 무인증 401·원격 초기화 0, 전체 62 files/445 tests, lint·typecheck·build·audit 0 | Vercel 프로젝트·환경 변수·공개 배포 승인 |
| 2026-08-13 | M14-INDEPENDENT-SOURCE-001 | 최민재(루트) | 김도윤·박서연·최민재 | CC BY 4.0 EU 디지털전략 RSS를 독립 기관·연구 출처로 추가하고 teaser 최소 수집, 24시간 정책, 한국어·영어 주제 개념 묶음을 구현·원격 적용 | `src/pipeline/{collectors,scoring,orchestrator,quality}/**`, `supabase/migrations/202608130012_*`, `scripts/smoke-rss-source.ts`, `tests/**`, `README.md` | 012 SQL Editor 적용·정책 2행 확인, 실제 EC RSS 10건·오류 0·모델/게시 0, 교차언어 회귀 통과 | 관련 없는 영문 사건 결합 방지 회귀 유지 |
| 2026-08-13 | M14-SECRET-ROTATION-001 | 최민재(루트) | 최민재 | 대화 중 노출된 Supabase 서버 키를 Vercel 전용 키로 교체하고 로컬·Production 환경을 갱신한 뒤 이전 키 폐기 | `.env.local`(Git 제외), Vercel Production, Supabase API Keys | 새 키로 006 TOO_SOON RPC 성공, 이전 키 삭제 확인, 비밀값 Git 미추적 | 키 정기 교체와 최소 권한 유지 |
| 2026-08-13 | M14-VERCEL-PRODUCTION-001 | 최민재(루트) | 최민재 | GitHub `main`의 `acf419d`를 Vercel Production에 배포하고 Supabase·Gemini·live 자동화 환경, 인증 Cron과 운영 도메인을 활성화 | GitHub `main`, Vercel Production 환경, `vercel.json`, `README.md` | 배포 `GZ2gpUBkbB91g9GfasnX6YWkC91R` Ready, 홈·상세 공개 확인, Cron Enabled·`0 22 * * *`, 무인증 요청 `401 UNAUTHORIZED`, 공개 게시물 1건 유지 | 다음 KST 07:00 실제 예약 실행과 실패 알림 점검 |
| 2026-08-13 | M15-AUGUST-BACKFILL-001 | 최민재(루트) | 김도윤·박서연·이현우·최민재 | 8월 1~12일 전용 service-role 백필 RPC, 실제 출처 기반 12개 기록과 승인 이중 확인 실행기, 스티커 시트형 갤러리·상세 리디자인 구현 | `supabase/migrations/202608130013_*`, `scripts/backfill-*`, `src/{db,repositories,components,styles,app}/**`, `tests/{backend,content}/**`, `README.md` | 날짜 범위·권한·KST 시각·콘텐츠 구조·근거·의미 품질 및 날짜별 실제 선정 사전검증 포함 전체 65파일 456테스트, typecheck·lint·build·diff-check 통과; 로컬 브라우저 렌더 확인 | 운영 013 적용, 12건 발행·사이트 확인, GitHub/Vercel 배포 |
| 2026-08-13 | M15-DESIGN-REVIEW-001 | 최민재(루트) | 윤서진·이현우 | UI·브랜드 전담 프로필을 추가하고 Production 데스크톱·390px 모바일 화면의 브랜드 적합성, 정보 위계와 카드 리듬을 검토해 모바일 카드 비주얼을 16:9로 조정 | `coder/05_*`, `AGENTS.md`, `src/styles/gallery.module.css`, `README.md` | Production 11카드 확인, 390px 가로 넘침 0·비주얼 비율 1.76 확인, lint·typecheck·production build·diff-check 통과 | 추상 패턴 템플릿 다양화 |
| 2026-08-13 | M15-DESIGN-TITLE-002 | 최민재(루트) | 윤서진·이현우 | 상세 제목의 데스크톱 최대 크기를 읽기 폭에 맞춰 조정해 짧은 마지막 단어만 다음 줄로 떨어지는 고아 단어 현상을 제거하고, 긴 제목의 자연스러운 줄바꿈은 유지 | `src/styles/article.module.css`, `README.md` | 해당 8월 1일 제목 데스크톱 48px·1줄, 모바일 32px·2줄, 양쪽 가로 넘침 0, typecheck·lint·production build·diff-check 통과 | 없음 |
| 2026-08-13 | M15-ARTICLE-EDITORIAL-003 | 최민재(루트) | 윤서진·이현우·박서연 | 상세를 여러 스티커 상자가 아닌 하나의 편집 지면으로 재구성하고 출처 기반 도입을 본문에 포함, 향후 원고는 기사형 분량과 최소 길이 게이트를 적용 | `src/{components,styles,prompts,contracts,pipeline}/**`, `tests/{content,fixtures,integration}/**`, `README.md` | 전체 66파일·458 tests, typecheck·lint·production build·diff-check; 8월 1일 상세 데스크톱 780px·본문 4문단·장식 shadow 0, 모바일 390px 가로 넘침 0·콘솔 경고/오류 0 | 기존 공개본은 저장된 근거 범위 밖의 새 사실을 추가하지 않음 |
| 2026-08-13 | M15-ARTICLE-EDITORIAL-DEPLOY-004 | 최민재(루트) | 최민재 | 편집형 상세와 `generated-post-v3` 품질 기준을 GitHub `main`과 Vercel Production에 반영 | GitHub `62a8479`, `https://schoolnews-neon.vercel.app` | 운영 8월 1일 글 본문 4문단·상세 border 1px·header shadow 0, 390px 가로 넘침 0·오류/경고 0 | 기존 본문 사실 분량은 불변, 향후 생성분부터 170자 최소 게이트 적용 |
| 2026-08-13 | M16-EDITORIAL-DATE-LENGTH-001 | 최민재(루트) | 최민재 | 발행일 D-2의 KST 기사만 편집 후보로 넘기고 순수 본문을 최소 3문단·600~1000자(800자 권고)로 강제 | `src/{contracts,prompts,pipeline}/**`, `tests/{content,fixtures,integration}/**`, `README.md` | 날짜 경계·본문 600/1000 경계·일일 stage 회귀, 전체 검사 | 기존 공개 백필 원고는 새 기준에 맞춘 별도 재생성 필요 |
| 2026-08-13 | M16-AUGUST-FIRST-REVISION-002 | 최민재(루트) | 최민재 | 8월 1일 공개 글을 7월 30일 실제 독립 보도 2건에 근거한 기사형 원고로 교체하고 기존 post·slug·과거 revision을 보존한 채 새 불변 revision으로 원자 발행 | `supabase/migrations/202608130014_*`, `scripts/revise-august-first-editorial.ts`, `tests/backend/august-first-editorial-revision-schema.test.ts`, `README.md` | 운영 RPC 적용 성공, 본문 996자·3문단, 출처 2건 모두 2026-07-30, 운영 상세 제목·본문 4개 표시 문단·출처 링크 2개 확인 | 014는 SQL Editor 수동 적용이므로 CLI migration history 대조 필요 |
| 2026-08-13 | M16-DOMESTIC-SOURCE-CORRECTION-003 | 최민재(루트) | 최민재 | 해외 기사 사용을 중단하고 자동 수집 등록부를 국내 출처로 제한했으며, 8월 1일 글을 7월 30일 한국교육신문·뉴스1 보도만으로 다시 작성 | `src/pipeline/collectors/**`, `supabase/migrations/202608130015_*`, `scripts/revise-august-first-domestic-editorial.ts`, `tests/{backend,integration}/**`, `README.md` | 국내 등록부·주제선정·교정 RPC 21 tests, typecheck·lint·diff-check 통과; 본문 827자·3문단 | 이용 허락과 독립성이 확인된 국내 교육언론 RSS 추가 필요 |
| 2026-08-13 | M16-THOUGHT-PIECE-004 | 최민재(루트) | 박서연·윤서진·최민재 | 서비스의 편집 목표를 ‘교사 실천 팁’이 아닌 ‘국내 AI·디지털 교육 뉴스의 전제·모순·긴장을 풀어내는 생각거리’로 교정하고, 8월 1일 글을 ‘개인화를 약속하는 기술과 표준화되는 성공 사례’의 역설로 재작성 | `src/prompts/generated-post-v2.ts`, `src/components/published-post-article.tsx`, `src/styles/article.module.css`, `supabase/migrations/202608130016_*`, `scripts/revise-august-first-thought-piece.ts`, `tests/**`, `README.md` | 프롬프트·RPC 14 tests, 전체 465 tests, typecheck·lint·build 통과; 운영 새 불변 revision 적용, 본문 672자·3문단·국내 7월 30일 출처 2건 확인 | 8월 2일 이후 공개본도 동일한 편집 원칙으로 순차 교정 |
| 2026-08-13 | M16-CALM-GALLERY-005 | 최민재(루트) | 윤서진·이현우·최민재 | 메인 갤러리의 강한 색 대비·검은 선·대형 원·사선 띠·카드 기울기를 제거하고, 저채도 2색 면과 얷은 선 하나로 대표 시각을 단순화. 날짜·카드 테두리·그림자·헤더 장식도 편집형 열람 화면에 맞게 절제 | `src/styles/gallery.module.css`, `README.md` | 로컬 Supabase 11카드·데스크톱 3열 육안 확인, 390px 가로 넘침 0, 콘솔 경고·오류 0 | 운영 배포 후 실제 글 길이별 카드 리듬 재확인 |
| 2026-08-13 | M16-AUGUST-FIRST-CONCISE-006 | 최민재(루트) | 박서연·최민재 | 8월 2·3일 글의 밀도에 맞추어 8월 1일 생각거리 글의 반복 설명을 거두고, ‘개인화를 약속하는 AI와 표준화되는 성공 사례’의 중심 질문은 유지 | `scripts/revise-august-first-concise.ts`, `README.md`, 운영 Supabase 불변 revision | ESLint·typecheck 통과, 운영 RPC 성공, 본문 616자·3문단·7월 30일 국내 출처 2건 유지 | 없음 |
| 2026-08-13 | M17-AUGUST-EDITORIAL-ARCHIVE-001 | 최민재(루트) | 김도윤·이현우·최민재 | 기존 8월 공개본 11건을 불변 아카이브로 보존하고 `/archive` 읽기 화면을 추가한 뒤, 국내 출처만 사용한 교사 대상 AI·디지털 교육 생각거리 8월 2~13일 12건을 3문단·본문 600~1000자 기준으로 개정; 누락된 9일·12일 포함 현재 1~13일 연속 공개 | `supabase/migrations/202608130017_*`~`019_*`, `scripts/revise-august-2-13-editorials.ts`, `src/{app/archive,components,db/supabase,repositories,styles}/**`, `tests/{backend,content,ui}/**`, `README.md` | 운영 DB 현재 13건(각 3문단·616~716자·국내 출처 2개) 및 아카이브 11건 독립 조회, 일회용 편집 RPC 제거; 테스트·typecheck·lint·build·브라우저 검증 | SQL Editor 수동 적용 이력은 다음 Supabase CLI migration history 대조 시 확인 |
| 2026-08-13 | M18-NAVER-MIDNIGHT-001 | 최민재(루트) | 최민재 | 자동 발행을 매일 KST 00:00로 변경하고 네이버 뉴스 검색 API 메타데이터 기반 국내 매체 수집을 추가; 직접 교육 뉴스와 새로운 디지털 기술의 교육 영향 후보를 함께 선정하며 자동 원고를 정확히 3문단·400~650자(450~550자 권고)로 조정 | `vercel.json`, `src/{contracts,lib/ops,pipeline,prompts}/**`, `tests/{backend,content}/**`, `README.md` | 네이버 허용 도메인·검색 요약 권한 강등·기술 영향 브리지·UTC/KST Cron·본문 경계 회귀 및 전체 검사 | 검색 API는 본문 크롤러가 아니며 검색 passage 밖 사실 생성 금지; 내일 자정 첫 운영 실행 로그 확인 |
| 2026-08-13 | M18-DISCOVERY-RIGHTS-002 | 최민재(루트) | 최민재 | 연합뉴스·동아일보·조선일보 등 언론 검색 결과를 `discovery_only`로 격리하고 제목·원문 링크·발행일만 보존; 검색 요약·RSS description·본문을 Gemini 입력과 발행 근거에서 제외 | `src/{contracts,pipeline}/**`, `supabase/migrations/202608130021_*`, `tests/backend/**`, `README.md` | discovery-only 근거 생성 0건, 조선일보 24시간 정책, typecheck·lint·전체 test·build·Production 검증 | 이용 허락이 확인된 국내 독립 근거 출처가 없으면 당일 게시를 안전 보류 |
| 2026-08-13 | M19-FULLTEXT-GENERATION-001 | 최민재(루트) | 김도윤·이현우·최민재 | Naver 호스팅 URL 후보에서 권한 등록부·robots·고정 origin을 통과한 원문만 private 보존하고, 선정 근거와 1:1인 원문을 Gemini 생성·의미평가에 전달하는 fail-closed 경계 구현 | `src/{contracts,db,pipeline,prompts,repositories}/**`, `supabase/migrations/202608130022_*`, `tests/**`, `package*.json`, `README.md` | 81 files / 504 tests, typecheck·lint·build·diff-check 통과; 원문 없음/변조/만료/PII/계보·robots 차단 회귀 | 출처별 서면 허락 전 운영 policy registry 비활성, 022 실제 PG compile·적용, collect artifact와 원문 저장의 crash-gap 원자화, DNS pinning, purge 스케줄 |
| 2026-08-14 | M20-SOURCE-EXPANSION-001 | 최민재(루트) | 김도윤·박서연·최민재 | 국내 공식 RSS 6개와 뉴시스 discovery RSS, 네이버 기술·아동·권리 검색 질의 11개로 수집 통로 확장; discovery 본문·요약 폐기와 매체 도메인 독립성 승격 금지 | `src/pipeline/collectors/**`, `supabase/migrations/202608140023_*`, `tests/backend/**`, `README.md` | 실제 RSS HTTPS/XML 응답과 robots 검토; 운영 DB 정책 6행(24시간) 적용·조회; 82 files / 510 tests, typecheck·lint·build·diff-check | 언론 원문은 별도 이용 허락 전 Gemini 입력 금지 |
| 2026-08-14 | M21-ADAPTIVE-CADENCE-001 | 최민재(루트) | 최민재 | 매일 KST 03:00에 후보를 수집·평가하고 높은 후보는 즉시 발행, 마지막 발행 후 7일째에는 누적 7일의 적격 후보 중 최고점을 선택하도록 발행 주기와 영속 조회 경계 개편 | `src/{db,lib,pipeline,repositories}/**`, `supabase/migrations/202608140024_*`~`025_*`, `tests/{backend,integration}/**`, `vercel.json`, `README.md`, `AGENTS.md` | 85 files / 523 tests, typecheck·lint·production build·diff-check 통과 | 024·025 운영 DB 적용과 Production 배포 전에는 기존 자정 정책 유지 |
| 2026-08-14 | M21-CRON-RESET-002 | 최민재(루트) | 최민재 | 운영 자동 평가 시각을 매일 KST 05:00으로 변경하고, 게시·모델 호출이 없던 8월 14일 테스트 실행만 조건부 초기화해 같은 날 새 Cron 실행 가능 상태로 복구 | `vercel.json`, `supabase/migrations/202608140027_*`, `tests/backend/*cron*`, `README.md` | 027 원격 적용 후 `get_daily_run(2026-08-14)=null`, 게시·모델 활동 시 초기화 거부 회귀, cron·reset 4 tests, typecheck·lint·diff-check 통과 | 05:00 Production Cron 실행 결과 확인 |
| 2026-08-14 | M21-ROLLING-RECOVERY-003 | 최민재(루트) | 최민재 | 당일 수집원이 호출 제한·일시 장애로 모두 실패해도 최근 7일의 영속 자료가 있으면 평가를 계속하고, 수집기 예외를 데이터 오류가 아닌 수집원 장애로 분류하도록 복구 경계 개선 | `src/pipeline/orchestrator/**`, `supabase/migrations/202608140028_*`, `tests/{backend,integration}/**`, `README.md` | rolling fallback·오류 분류 14 tests, typecheck·lint·diff-check 통과; 게시·주제·아티팩트·모델 기록이 없는 failed run만 reset 허용 | Production 배포 후 오늘 rolling 자료 기반 재실행 결과 확인 |
| 2026-08-14 | M21-CRON-0900-004 | 최민재(루트) | 최민재 | 운영 자동 평가 시각을 매일 KST 09:00으로 변경 | `vercel.json`, `tests/backend/vercel-cron-schedule.test.ts`, `src/pipeline/orchestrator/editorial-source-date.ts`, `README.md` | UTC 변환 `0 0 * * *` 회귀, typecheck·lint·diff-check | 오늘 09:00 Production Cron 실행 결과 확인 |
| 2026-08-14 | M21-UNLIMITED-COLLECTION-005 | 최민재(루트) | 최민재 | 운영·메모리 파이프라인에서 출처별 24시간 예약을 제거해 같은 날 수집·평가를 재실행할 수 있게 하고, 중복 게시만 발행일 고유 제약으로 유지 | `src/{lib/ops,pipeline/orchestrator}/**`, `scripts/run-{memory-daily-pipeline,supabase-dry-run}.ts`, `tests/integration/**`, `README.md` | 같은 날 수집기 직접 호출 회귀, typecheck·lint·diff-check | DB의 과거 예약 테이블은 호환 이력으로만 유지 |
| 2026-08-14 | M21-ARTICLE-REDISCOVERY-006 | 최민재(루트) | 최민재 | 동일 기사 재발견 시 최초 발견시각을 보존하고, 참조 없는 과거 `naver-news-*` 발견 행을 같은 URL의 `naver-summary-*` 근거 계보로 원자 전환하며, 출력 없는 실패 실행만 조건부 초기화 | `supabase/migrations/202608140029_*`~`031_*`, `tests/backend/{supabase-article-rediscovery,supabase-naver-discovery-migration,reset-rediscovery-failed-run}-schema.test.ts`, `README.md` | 기존 충돌 22건·evidence/topic/post 참조 0건 확인, 029 운영 적용·권한 확인, migration 정적 회귀·backend·typecheck·lint | 031 적용 후 복구 실행의 collect→score 이후 결과 확인 |
| 2026-08-14 | M21-ARTICLE-TEXT-REFRESH-007 | 최민재(루트) | 최민재 | 동일 URL·정규화 제목·내용 지문을 유지한 미사용 기사의 RSS 제목 문자 교정과 짧은 요약 갱신을 허용하되, 근거·주제·게시 계보가 생긴 기사는 계속 불변으로 차단 | `supabase/migrations/202608140032_*`, `tests/backend/supabase-article-text-refresh-schema.test.ts`, `README.md` | 운영 최근 7일 22건과 현재 재수집 결과를 필드별 대조해 보건복지부 5건의 텍스트 갱신을 확인, 정적 회귀·typecheck·lint | 032 적용 후 오늘 실행 복구 및 collect 결과 확인 |
| 2026-08-14 | M21-ROLLING-SNAPSHOT-008 | 최민재(루트) | 최민재 | collect 영속 범위를 실제 편집 대상인 완료된 최근 7일로 제한하고, 같은 기사가 피드에서 다시 발견되면 새 문구보다 이미 저장된 기사·근거 스냅샷을 우선해 근거 계보의 불변성을 유지 | `src/pipeline/orchestrator/supabase-daily-integration.ts`, `tests/integration/supabase-daily-integration.test.ts`, `README.md` | 7일 밖 항목 제외·동일 기사 피드 문구 변경 시 저장 스냅샷 우선 회귀 | Production 배포 후 오늘 실행 재개 확인 |
| 2026-08-14 | M21-PERSISTENCE-OBSERVABILITY-009 | 최민재(루트) | 최민재 | collect·score 영속 실패가 모두 같은 상위 오류로 축약되기 전에 기사·비밀·원격 원문 없이 저장소의 제한된 안정 오류 코드만 서버 로그에 기록 | `src/pipeline/orchestrator/supabase-daily-integration.ts`, `README.md` | lint·typecheck 및 운영 실패 재현 로그에서 원인 코드 확인 | 확인된 마지막 충돌 규칙 교정 |
| 2026-08-14 | M21-DISCOVERY-SNAPSHOT-010 | 최민재(루트) | 최민재 | 최근 7일 영속 스냅샷 조회가 근거 사용 출처뿐 아니라 허용된 discovery-only 기사도 반환하게 해, 같은 검색 기사의 재발견 시 저장된 식별정보를 재사용하고 `ARTICLE_IDENTITY_CONFLICT`를 방지 | `supabase/migrations/202608140033_*`, `tests/backend/supabase-discovery-editorial-materials-schema.test.ts`, `README.md` | migration 원자성·정확한 단일 필터 제거·service_role 전용 권한 회귀, typecheck·lint·diff-check 통과 | 033 운영 적용 후 실패 실행 초기화·Cron 재검증 |
| 2026-08-14 | M22-CODE-REVIEW-001 | 최민재(루트) | 정도현(자동화 신뢰성 리뷰) | 자동화 파이프라인 전체를 8앵글 코드 리뷰(정도현 프로필: 동시성·멱등성·트랜잭션 원자성 우선)로 검증해 correctness 결함 6건 수정 — ① generate 단계 lease 복구 시 이미 결제·저장까지 끝난 생성 결과가 재시도 상한에 막혀 영구 폐기되던 문제(모델-가능 단계에 한해 안전 재사용이 증명된 경우만 1회 보너스 시도 허용), ② 생성 폴백 라우트 성공이 직전 실패 라우트와 providerId가 다르다는 이유로 오탐 거부되던 문제, ③ 의미평가 폴백에서도 동일한 오탐 거부, ④ 생성 경로 감사가 의미평가 쪽에만 있던 미가격(unpriced) 호출 차단 규칙을 누락, ⑤ 실행 데드라인 판정이 서버 대신 클라이언트 시계를 사용해 시계 드리프트 시 조기 종료되던 문제(서버-클라이언트 오프셋 보정), ⑥ 8월 백필 재개 로직이 콘텐츠 동일성 검증 없이 날짜 존재만으로 건너뛰던 문제(발행 제목 대조로 복원). 부수적으로 provider/evaluator 원장 유틸(stableJson·recoveryRequired) 중복을 공용 모듈로 통합하고, discovery 마이그레이션 테스트에 accessStatus 필터 보존 회귀를 추가 | `src/pipeline/orchestrator/run-daily-pipeline.ts`, `src/pipeline/orchestrator/run-post-generation.ts`, `src/pipeline/orchestrator/ledgered-semantic-evaluator.ts`, `src/pipeline/generation/ledgered-generated-post-provider.ts`, `src/pipeline/generation/generation-support.ts`, `scripts/backfill-supabase-august-2026.ts`, `tests/backend/supabase-discovery-editorial-materials-schema.test.ts`, `README.md` | lint 0 경고, typecheck 통과, vitest 92개 파일 540개 테스트 통과, `next build` 프로덕션 빌드 성공 | 029~033 마이그레이션이 반복하는 문자열-앵커 patch 방식(재발견 시 필드별 가변성 규칙 미선언)은 이미 적용된 운영 마이그레이션의 재설계가 필요해 이번 범위에서 제외 — 별도 리팩터링 검토 필요. 수정된 생성/의미평가 폴백·lease 복구 경로는 실제 Gemini 이중 provider 구성이나 실제 lease 만료 상황에서는 아직 운영 재현 검증 전 |
| 2026-08-14 | M22-RESET-AUGUST14-002 | 최민재(루트) | 정도현 | 033 적용 전 재발생한 2026-08-14 `collect INVALID_SOURCE_DATA` 실패 실행을, 028·030과 동일한 안전 조건(내구 출력 0건일 때만)으로 다시 제거하는 일회성 migration 추가 | `supabase/migrations/202608140034_reset_august14_run_post_discovery_fix.sql`, `tests/backend/reset-august14-run-post-discovery-fix-schema.test.ts`, `README.md` | typecheck·lint·전체 vitest(93개 파일 541개 테스트) 통과, 원격 `get_daily_run` 조회로 실패 실행에 게시물·주제·artifact·모델 호출 산출물이 0건임을 사전 확인 | 033·034 운영 적용 후 Cron 재검증 |
| 2026-08-14 | M22-COLLECT-REGISTRY-DRIFT-004 | 최민재(루트) | 정도현 | 003 수정 배포 후에도 운영 Cron 재실행이 동일 코드로 다시 실패해 재조사: 실제 원인은 discovery-only 여부가 아니라, 근거가 실제로 연결된 과거 기사 중 `development-independent-news`/`development-public-authority`라는 개발 시드 잔여 출처가 현재 활성 출처 목록에 없다는 점이었음(로컬에서 RSS 7개·네이버 13개 실제 수집기를 직접 호출해 수집 자체는 정상임을 먼저 확인). `carryRollingMaterials`가 미등록 출처 기사를 이미 안전하게 걸러내므로, collect의 레지스트리 일치 하드 실패 자체를 제거하고 미등록 근거 출처는 `daily_collect_stale_evidence_source` 관측 로그만 남기도록 변경 | `src/pipeline/orchestrator/supabase-daily-integration.ts`, `tests/integration/supabase-daily-integration.test.ts`, `README.md` | typecheck·lint·전체 vitest(94개 파일 544개 테스트) 통과, 근거 연결된 폐기 출처 기사가 있어도 collect가 성공하는 회귀 테스트 추가 | Production 배포 후 실패 실행 재초기화(035)·Cron 재검증, `development-independent-news`/`development-public-authority` 잔여 시드 행 자체의 DB 정리 여부는 별도 검토 |
| 2026-08-14 | M22-COLLECT-REGISTRY-GUARD-003 | 최민재(루트) | 정도현 | 033 적용 후 운영 Cron 수동 재실행에서 collect가 다시 `INVALID_SOURCE_DATA`로 실패해 원인을 추적: 033이 `get_rolling_editorial_materials`에 근거 없는 discovery-only 과거 기사(레거시 `naver-news-*` 명명, 개발 시드 잔여 행 포함)까지 포함시키면서, collect의 "과거 출처가 모두 현재 활성 출처 목록에 있어야 한다"는 레지스트리 일치 검사가 그 비근거 행 때문에 전체 단계를 차단시킴. `carryRollingMaterials`가 활성 출처 밖 기사는 이미 안전하게 걸러내므로, 레지스트리 일치 검사 대상을 근거가 실제로 연결된(evidenceItems에 articleId가 있는) 과거 기사로만 좁힘 | `src/pipeline/orchestrator/supabase-daily-integration.ts`, `tests/integration/supabase-daily-integration.test.ts`, `README.md` | typecheck·lint·전체 vitest(93개 파일 542개 테스트) 통과, 신규 회귀 테스트로 근거 없는 미등록 출처 과거 기사가 있어도 collect가 성공함을 확인 | Production 배포 후 2026-08-14 실행 재초기화·Cron 재검증, 이 프로젝트 Supabase에 남아있는 `development-independent-news`/`development-public-authority` 같은 개발 시드 잔여 기사 행의 별도 정리 필요성 검토 |
| 2026-08-15 | M22-DAILY-RUN-DIAGNOSTICS-005 | 최민재(루트) | 정도현 | 004 배포 후 2026-08-14·15 운영 재실행에서 collect는 마침내 성공했으나, `score` 재개 시 "이미 succeeded인 단계 재사용 가능성" 검증이 `PIPELINE_VERSION_MISMATCH`로 막히는 두 번째, 별개의 실패를 발견. 근본 원인(설정 지문 자체는 로컬 재계산으로 프로덕션 저장값과 일치함을 확인)은 이번 세션에서 완전히 특정하지 못함. 원인 후보를 좁히기 위해 `asDailyPersistenceError`의 미분류 예외, `resolveStageInputFingerprint` 실패, 단계 재사용 검증(`inputFingerprint` 불일치 여부·`validateOutputReferenceWithin` 결과)에 안전한 진단 로그 3곳을 추가. `pipeline_artifacts`가 트리거로 완전히 불변(외래키 문제가 아니라 무조건 삭제 거부)임을 실제 운영 DB에서 확인해, 037/040의 "행 삭제 후 재시작" 접근이 collect 성공 이후로는 근본적으로 불가능함을 확정 | `src/pipeline/orchestrator/supabase-daily-integration.ts`, `src/pipeline/orchestrator/run-daily-pipeline.ts`, `supabase/migrations/202608150039_*`~`041_*`, `README.md` | typecheck·lint·전체 vitest(99개 파일 555개 테스트) 통과 | **다음 세션에서 마무리 필요**: 041 적용과 재실행 후 `daily_stage_reuse_check_failed`/`daily_stage_reuse_check_threw` 로그로 정확한 실패 사유 확인, 근본 수정, 2026-08-14(현재 `running`/`score` 상태로 방치, 정규 Cron은 항상 "오늘" 날짜만 재개하므로 자연 복구 안 됨)와 2026-08-15(현재 `blocked`/`PIPELINE_VERSION_MISMATCH`) 최종 정리 |
| 2026-08-16 | M22-DAILY-RUN-DIAGNOSTICS-006 | 최민재(루트) | 정도현 | 005의 진단 로그를 켠 채로 2026-08-16 정규 09:00 KST 실행을 직접 관찰: **한 번도 손대지 않은 완전히 새 실행에서도 collect 성공 직후 동일한 계열의 실패가 재현**되어, 이 버그가 수동 복구 절차의 부작용이 아니라 매일 반복되는 구조적 문제임을 확정. 로그(`daily_stage_reuse_check_failed collect true false 120000`)로 정확히 좁힘: collect 단계의 설정 지문(`fingerprintMatches`)은 항상 일치하지만, 방금 저장한 산출물을 다시 읽어 재검증하는 `validateOutputReferenceWithin`이 시간 초과 없이(120초 여유) 실패함. 원래 예외 자체는 `PipelineWorkspaceError`(score의 `resolveStageInputFingerprint` 실패 로그로 별도 확인)이지만 `referenceMatches`의 catch가 이를 삼켜 재사용 검증 쪽에서는 boolean으로만 보임. 즉 "쓸 때는 통과, 곧바로 다시 읽어 재검증하면 실패"하는 비대칭이 원인이며, Postgres jsonb 왕복 과정에서 payload 형태가 바뀌거나 재검증 로직 자체에 결함이 있을 가능성이 유력 — 정확한 필드는 미확정. `diagnosticErrorTag` 헬퍼로 두 진단 로그 모두 에러의 `code`까지 남기도록 강화 | `src/pipeline/orchestrator/run-daily-pipeline.ts`, `supabase/migrations/202608160042_*`, `README.md` | typecheck·lint·전체 vitest(100개 파일 558개 테스트) 통과, 실제 운영 재현으로 진단 로그 정확성 확인 | **다음 세션에서 이어서 진행**: `SupabasePipelineWorkspaceRepository#validateStoredRow`/`#validateCandidate`(shadow memory replay 검증)가 방금 쓴 `news_ingestion` payload를 왜 재검증에서 거부하는지 직접 재현(로컬에서 실제 collect 결과 payload를 저장→재조회하는 통합 테스트 작성 권장); 원인 확정 후 2026-08-14~16 세 날짜 모두 정리 필요 |
| 2026-08-16 | M22-CARRIED-EVIDENCE-CONTRACT-007 | 최민재(루트) | 정도현 | 006에서 좁힌 "쓸 때 통과·읽을 때 실패" 비대칭의 근본 원인을 프로덕션 payload 로컬 재현으로 확정: `newsIngestionResultSchema`가 "모든 후보의 evidenceIds 총합 = evidenceItems 개수"를 요구하는데, `carryRollingMaterials`가 최근 7일에서 이월한 근거(8/16 실행 기준 90건)는 이번 실행의 후보(20건)에 연결되지 않으므로 `0 ≠ 90`으로 항상 위반. 기사 개수 불변식에는 `carriedCount`가 반영돼 있었으나 근거 불변식에만 누락된 것이 원인. ① 근거 불변식을 이월 개념에 맞게 교정(후보 연결 근거는 실재·중복 없음을 유지하고, 이번 실행 수집 기사의 근거는 반드시 연결되도록 강제하되 이월 근거는 미연결 허용), ② 쓰기 경로(`createSupabasePipelineArtifactDescriptor`)에도 동일 런타임 계약 검증을 추가해 도메인 RPC 우회 경로의 비대칭 자체를 제거, ③ ②가 즉시 검출한 두 번째 위반(전 출처 실패 시 `historicalFallbackResult`의 `storage`가 `deduplicatedCount`와 불일치, 이월 자료가 있는데도 상태가 `failed`로 계산됨)도 함께 교정 | `src/repositories/memory-pipeline-workspace.repository.ts`, `src/repositories/supabase-pipeline-workspace.repository.ts`, `src/pipeline/orchestrator/supabase-daily-integration.ts`, `tests/backend/memory-pipeline-workspace.repository.test.ts`, `README.md` | lint 0 경고, typecheck 통과, 전체 vitest(101개 파일 563개 테스트) 통과, `next build` 성공. 이월 자료 왕복 회귀 테스트와 "이번 실행 근거 미연결은 계속 거부" 음성 테스트 추가. **프로덕션에 이미 저장된 2026-08-14·15·16 collect artifact 3건 모두 수정 후 재검증 통과를 읽기 전용으로 확인** | 배포 후 8/14~16 실행을 lease 복구 경로로 재개해 실제 발행까지 확인 |
| 2026-08-16 | M22-SCORE-RETRY-VERIFIED-008 | 최민재(루트) | 정도현 | 007 배포 후 2026-08-16 실행 재개를 시도하며 복구 절차 자체의 결함을 하나 더 교정하고, 파이프라인 정상 동작을 운영에서 실제 확인. 043은 score 단계를 `running`으로 되돌려 중단-단계 복구 경로를 태우려 했으나, 그 경로는 저널에 단계의 attemptNumber를 그대로 재기록하므로 이미 `score#1`(PIPELINE_VERSION_MISMATCH 실패)이 있는 상태에서는 "stage·attempt 중복"과 "attempt 번호 불연속"으로 `dailyRunJournalSchema`를 위반해, Cron이 DB를 건드리기도 전에 ZodError로 매번 중단됨. 044는 억지 복구 대신 파이프라인 자신의 재시도 표현(`failed_retryable` + 기존 1회차 메타데이터 재사용)으로 바꿔 정상 단계 루프가 score를 2회차로 실행하게 했고, `journal.attempts`는 손대지 않아 실제 첫 실패 감사 기록을 보존 | `supabase/migrations/202608160043_*`~`044_*`, `tests/backend/{recover-august16-run-after-contract-fix,retry-august16-score-after-contract-fix}-schema.test.ts`, `README.md` | 044 운영 적용 후 Cron 재실행에서 **`collect` 성공 → `score` 2회차 성공**으로 사흘간 막혀 있던 지점 통과 확인. 실행 결과는 `succeeded_without_publish`/`NO_ELIGIBLE_TOPIC`으로, 점수 기준을 통과한 후보가 없어 보류한 정상 동작이며 Gemini 호출 0회·비용 0 | 8/14·15는 지난 날짜라 정규 Cron 대상이 아니므로 그대로 두었음(필요 시 동일 절차로 복구 가능하나 후보 부족 보류가 유력). 마지막 발행이 8/13이므로 8/20이 7일 마감 — 누적 후보 중 최고점 선택이 실제로 동작하는지 그때 확인 |
| 2026-08-17 | M22-COLLECTOR-RELIABILITY-009 | 최민재(루트) | 정도현 | 사용자가 "왜 오늘도 수집이 20건밖에 안 되냐"고 물어 프로덕션 collect artifact를 읽기 전용으로 조사하면서 발견: 소스 20개 중 실제 대형 언론 13개(naver-summary-*)가 8/16·8/17 이틀 연속 전부 `SOURCE_UNAVAILABLE`로 실패해 소규모 관공서 RSS 7개만 남았던 것이 원인. 원인은 `collectNaverNewsSources`가 12개 검색 쿼리를 순차 실행하며 그중 하나만 실패해도 함수 전체가 reject되고, 13개 소스가 이 Promise 하나를 공유해 전부 동시에 실패로 격리되는 구조. 게다가 예외를 잡는 `collectIsolated`가 실제 에러를 버리고 "수집기 예외를 해당 수집원의 실패로 격리했습니다"라는 고정 문구만 남겨 원인 진단이 불가능했음. ① 쿼리별로 try/catch를 분리해 한 쿼리 실패가 나머지 11개와 13개 소스 전체를 막지 않도록 하고(부분 실패는 `partial`, 그 쿼리에서만 나온 소스는 `failed`로 정확히 구분), 쿼리별 15초 타임아웃을 추가(기존에는 무제한 대기 가능), 실패 사유에 실제 HTTP 상태·에러명을 담음 ② `run-news-ingestion.ts`의 범용 예외 격리 메시지에도 `diagnosticErrorTag`로 실제 에러명·코드를 덧붙임(방어적 이중 안전망). 사용자가 지목한 AI 전문지 4곳(더밀크·AI타임스·인공지능신문·한국인공지능협회)의 RSS/API 제공 여부도 직접 확인해 AI타임스 공식 RSS(`aitimes-com`)와 한국인공지능협회가 자사 페이지에서 공개 사용하는 Supabase 읽기 전용 API(`koraia-ai-news`, discovery_only)를 신규 소스로 추가. 인공지능신문은 RSS는 있으나 서버가 content-type을 `text/html`로 잘못 응답해 기존 수집기의 XML 허용 목록에 걸려 보류, 더밀크는 RSS/API가 없고 유료 구독(`free-article:false`, 별도 로그인 도메인) 콘텐츠라 크롤러를 만들지 않고 검토 기록에만 사유를 남김 | `src/pipeline/collectors/naver-news-collector.ts`, `src/pipeline/collectors/koraia-news-collector.ts`(신규), `src/pipeline/collectors/source-registry.ts`, `src/pipeline/collectors/index.ts`, `src/pipeline/orchestrator/run-news-ingestion.ts`, `src/lib/ops/configured-supabase-automation.ts`, `supabase/migrations/202608170045_*`, `tests/backend/{naver-news-collector,koraia-news-collector,rss-collector,expanded-source-policy-schema,aitimes-koraia-source-policy-schema}.test.ts`, `README.md` | lint 0 경고, typecheck 통과, 전체 vitest(105개 파일 576개 테스트) 통과, `next build` 성공. naver 쿼리 전체·부분 실패, 소스별 상태 분리, 타임아웃, koraia API 성공·실패 매핑을 신규/수정 테스트로 고정 | `supabase/migrations/202608170045_aitimes_koraia_source_policies.sql`을 프로덕션에 적용해야 신규 두 소스가 `SOURCE_POLICY_MISMATCH` 없이 수집을 예약할 수 있음(사용자가 SQL Editor에서 직접 실행 예정). 인공지능신문 content-type 완화 여부는 보류 상태로 남김 |
| 2026-08-17 | M22-AITIMES-KR-CONTENT-SNIFF-010 | 최민재(루트) | 정도현 | 사용자가 009에서 보류한 인공지능신문 수집을 요청. 서버가 실제로는 유효한 RSS XML을 `content-type: text/html`로 잘못 응답하는 것이 유일한 문제였으므로, 수집기 전체의 XML content-type 허용 범위를 넓히는 대신 `text/html`로 응답한 경우에 한해 본문을 먼저 읽고 시작부(`<?xml`/`<rss`/`<feed`/`<rdf`)로 실제 XML/RSS/Atom/RDF 여부를 확인한 뒤에만 통과시키도록 좁혀서 완화. 진짜 HTML 오류·리다이렉트 페이지는 `<!doctype`/`<html`로 시작하므로 이 조건으로 여전히 거부됨(회귀 테스트로 양쪽 모두 고정). 이 조건을 만족한 `aitimes-kr`을 정식 RSS 소스로 등록. 함께 요청받은 더밀크(themiilk.com)는 만들지 않기로 결정 — RSS/API가 없을 뿐 아니라 `sourceRegistryEntrySchema` 자체가 `collectionType: "html"`을 활성화하지 못하도록 이미 막고 있어(원문 크롤링 수집원 금지는 이 프로젝트의 기존 설계 원칙), 그 제약을 깨야 하는 데다 유료 구독 콘텐츠라 저작권·이용약관 문제도 있어 사용자에게 별도로 설명하고 보류 | `src/pipeline/collectors/rss-collector.ts`, `src/pipeline/collectors/source-registry.ts`, `src/lib/ops/configured-supabase-automation.ts`, `supabase/migrations/202608170046_aitimes_kr_source_policy.sql`, `tests/backend/{rss-collector,expanded-source-policy-schema,aitimes-kr-source-policy-schema}.test.ts`, `README.md` | lint 0 경고, typecheck 통과, 전체 vitest(106개 파일 580개 테스트) 통과, `next build` 성공. 실제 aitimes.kr 응답으로 로컬 재현해 확인한 뒤, "text/html이지만 유효 RSS는 수집" 양성 테스트와 "text/html이면서 진짜 HTML이면 여전히 거부" 음성 테스트를 모두 추가 | `supabase/migrations/202608170046_aitimes_kr_source_policy.sql` 프로덕션 적용 완료(사용자 SQL Editor에서 실행 확인). 더밀크는 사용자가 원할 경우 별도로 다시 논의 |
| 2026-08-17 | M22-DAILY-FORCE-CADENCE-011 | 최민재(루트) | 정도현 | 사용자가 "일단 매일 강제 발행을 해보고 그 후 5~7일 품질 관리로 전환"하고 싶다며, 기존 품질 우선 시스템은 그대로 둔 채 나중에 둘 중 하나를 고를 수 있는 스위치를 요청. `decidePublicationCadence`에 `mode?: "quality_gated" \| "daily_force"`를 추가(기본값 `quality_gated`는 기존 동작과 완전히 동일). `daily_force`는 매 실행을 "7일 마감" 모드처럼 취급해 7일 롤링 창의 최선 후보를 즉시-발행 전용 상한(총점 82·사회적 의미 6)에 얽매이지 않고 고릅니다. 다만 `buildCandidate`가 무조건 적용하는 기본 관련성 하한(총점 70·초등연관도 18·AI디지털특이성 10, `TOPIC_SELECTION_THRESHOLDS`)은 `daily_force`에서도 그대로 유지되므로, 이건 발행 주기만 앞당길 뿐 콘텐츠 관련성 기준을 낮추는 것은 아님 — 오늘(8/17) 실제 후보 중 1위였던 "통신 AI베팅"(38점, 초등연관도 0)처럼 관련성 하한을 못 넘는 날은 daily_force에서도 여전히 무발행일 수 있음을 사용자에게 명시. 환경변수 `PUBLICATION_CADENCE_MODE`(Vercel Production에서 `daily_force`로 설정)로 코드 재배포 없이 전환 가능하도록 구성 | `src/pipeline/orchestrator/publication-cadence.ts`, `src/pipeline/orchestrator/supabase-daily-integration.ts`, `src/lib/config/env.ts`, `src/lib/ops/configured-supabase-automation.ts`, `.env.example`, `tests/integration/publication-cadence.test.ts`, `README.md` | lint 0 경고, typecheck 통과, 전체 vitest(106개 파일 582개 테스트) 통과, `next build` 성공. daily_force의 강제 선택·7일 창·최초 실행 케이스를 신규 테스트로 고정. score 단계 fingerprint에 `cadenceMode`를 포함시켜 모드 전환 시 이전 캐시된 산출물을 재사용하지 않도록 함 | 사용자가 Vercel Production 환경변수에 `PUBLICATION_CADENCE_MODE=daily_force`를 추가하고 재배포까지 완료해 실제로 켜짐. 관련성 하한까지 낮춰 "무조건 매일" 발행을 원하는지는 아직 미정 — 며칠 운영해 보고 5~7일 품질 관리 모드(`quality_gated`)로 되돌릴지 판단 예정 |

### 2026년 8월 개발 기록 (당시 상태, 현재 운영 판정 아님)

**단계: M0~M15 운영 코드 완료 / Supabase 001~012 적용·013 적용 진행 / 8월 1~12일 실제 출처 기록 공개 진행 / Vercel Production·Cron·자동 게시 활성화 완료**

- 제품 범위와 게시물 구조: 확정
- 기술 방향과 MVP 제외 항목: 확정
- 데이터·콘텐츠·공개 화면 계약: 런타임 스키마와 회귀 테스트 구현 완료
- 서브 에이전트 개발·검토·기록 방식: 당시 README에 기록했고, 2026년 12월 27일부터는 `worklog.md`에 기록합니다.
- 실행 가능한 애플리케이션: 메모리 샘플과 Supabase 기반 메인·상세 화면 구현 완료. 로컬 선택값은 `supabase`이며 공개 투영의 개발용 테스트 게시물 1건을 갤러리와 상세에서 확인했습니다.
- Supabase: 기존 프로젝트에 001~012를 적용해 private schema·공개 투영·RLS, server-clock 일일 실행/발행, immutable workspace, collect/topic 원자 저장, Gemini route 감사, 과거 출처 예약 이력, 모델 호출 intent·실제 사용량 예산 장부, 게시 이력과 발행 영수증 조정 RPC가 존재합니다. 예약 테이블은 호환 이력으로만 보존하며 현재 수집 경로에서는 호출하지 않습니다. URL·publishable·server secret key는 Git에서 제외된 `.env.local`과 Vercel Production 환경에만 저장합니다. 대화 중 노출된 초기 서버 키는 별도의 Vercel 운영 키로 교체하고 폐기했습니다. SQL Editor 수동 적용 내역은 CLI migration ledger에 자동 기록되지 않으므로 `db push/repair/include-all`은 이력 대조 전 사용하지 않습니다.
- Firestore: 이전 구현은 이력 보존용이며 활성 운영 경로가 아님
- 실제 뉴스 수집: 국내 공식·연구·언론 RSS 9개(AI타임스·인공지능신문 포함), 네이버 뉴스 검색 API의 허용 매체 13개, 한국인공지능협회 공개 discovery API 1개까지 총 23개 소스에서 매일 제목·원문 링크·(가능한 경우) 공식 요약을 수집합니다. 검색 API 요약은 원문 전문으로 가장하지 않고 명시된 문장 범위 안에서만 근거 입력으로 사용합니다. 네이버 호스팅 페이지와 원문 페이지 직접 크롤링은 허용하지 않으며, `sourceRegistryEntrySchema`가 `collectionType: "html"` 자체를 활성화하지 못하게 막아 원문 HTML 크롤링 수집원은 구조적으로 추가할 수 없습니다(더밀크처럼 RSS·API가 없는 유료 매체는 이 때문에 보류). 네이버 소스는 12개 검색 쿼리를 쿼리 단위로 격리해 하나가 실패해도(타임아웃 15초 포함) 나머지 쿼리·소스는 정상 수집됩니다(M22-COLLECTOR-RELIABILITY-009). RSS 수집기는 `content-type`이 `text/html`이어도 본문이 실제 XML/RSS/Atom/RDF로 시작하면 수집하고, 진짜 HTML 오류 페이지는 여전히 거부합니다(M22-AITIMES-KR-CONTENT-SNIFF-010).
- 후보 점수와 생성 품질 게이트: 한국어·영어 신호와 제한된 교차언어 개념 묶음, Gemini 구조화 생성·외부 의미 평가, 결정론적 의미 검사, 최대 1회 수정·보류까지 구현했습니다. 선정된 모든 근거의 원문 1:1 coverage, SHA-256, 보존기한, 출처 메타데이터, 학생·보호자 식별 패턴, 문서별·전체 입력 상한을 모델 호출 전에 검사합니다.
- 자동 실행(개발본): 매일 KST 09:00에 `collect → score → generate → validate → publish`를 실행합니다. 발행 후 1~6일에는 전날의 85점 이상 후보, 최초 실행과 7일째부터는 직전 7개 완료일의 70점 이상 후보를 비교합니다. 같은 날짜에 이미 발행했다면 다시 쓰지 않습니다. 실행권·버전 검사와 모델 호출 장부를 유지하고 응답이 유실되면 발행 영수증을 대조합니다. 8월의 임시 `daily_force` 설정은 더 이상 읽지 않습니다.
- 통합 검증: ESLint 경고 0, TypeScript 통과, 106개 파일 582개 테스트와 프로덕션 빌드를 확인했습니다. 1일 즉시·7일 마감 경계, KST 날짜 창, 영속 과거 기사 조회, Naver API 요약 근거, 모델·출처·품질 fail-closed 경계를 검증했습니다.
- Cron 목표 설정: `/api/cron/daily`는 `0 0 * * *`(UTC, KST 09:00)입니다. Vercel Hobby Cron은 지정 시각에서 지연될 수 있습니다. 인증 없는 요청은 HTTP 401로 차단됩니다.
- 실제 RSS 검증: 50건 수집·정규화·삽입 성공, 점수 기준 통과 0건, 근거 후보 0건, 게시 시도 없음
- 브라우저 검증: 홈 12건, 상세 네 영역·출처 2개, 잘못된 커서 복구, 404, 390/768/1280px 1/2/3열, 가로 넘침·콘솔 경고·오류 없음
- 알려진 제한: generate artifact가 이미 durable하게 저장된 뒤 lease가 만료되면(모델 호출·저장은 끝났지만 일일 실행 checkpoint 전에 워커가 중단된 경우), M22 코드 리뷰 수정 이후에는 저장된 산출물을 증명하는 재시도 1회를 허용해 재개합니다. 반면 finalize 후 artifact 저장 자체가 끝나기 전에 중단되면 여전히 중복 호출 대신 해당 날 실행을 안전 보류합니다(007 audit는 있지만 생성 본문 복구 저장소가 없음). 일시 장애로 terminal 실패가 된 같은 날짜 실행은 자동 재전송으로 다시 열지 않으므로 운영 알림과 승인된 복구 절차가 필요합니다. 공식 RSS가 늘어도 같은 사건의 독립 근거가 없거나 모델 입력이 허용된 원문이 없으면 무발행하는 것이 정상입니다. canonical survivor, 기사 단위 upstream provenance, DNS 재바인딩 방어, 알림, 접근성 자동 검사는 계속 남아 있습니다.
- **해결·운영 검증 완료 (M22-CARRIED-EVIDENCE-CONTRACT-007, M22-SCORE-RETRY-VERIFIED-008)**: 2026-08-14~16 사흘 연속 발행을 막았던 "collect 저장은 성공하는데 곧바로 재조회하면 실패"하는 문제는 `newsIngestionResultSchema`의 근거 불변식이 최근 7일 이월(`carriedCount`) 개념을 반영하지 못한 것이 원인이었습니다. 이월 근거는 이번 실행의 후보에 연결되지 않는데 스키마가 "후보 근거 총합 = 전체 근거 수"를 요구해 항상 위반됐고, collect의 쓰기가 도메인 RPC를 통해 이 검증을 우회하고 있었기 때문에 읽는 시점에야 드러났습니다. 불변식 교정과 함께 쓰기 경로에도 같은 검증을 추가해 비대칭 자체를 없앴습니다. 2026-08-16 운영 재실행에서 `collect` 성공 → `score` 성공으로 막혀 있던 지점을 실제로 통과했고, 그날은 점수 기준을 넘은 후보가 없어 `succeeded_without_publish`/`NO_ELIGIBLE_TOPIC`으로 정상 보류했습니다(모델 호출 0회). 이월 자료가 있는 collect 산출물의 저장→재조회 왕복은 회귀 테스트로 고정했습니다.
- **복구 절차에 관한 교훈**: 종료된 실행을 되살릴 때 단계를 `running`으로 되돌리면 중단-단계 복구 경로가 해당 단계의 `attemptNumber`를 저널에 그대로 재기록합니다. 그 단계에 이미 시도 기록이 있으면 "stage·attempt 중복"·"번호 불연속"으로 저널 계약을 위반해 실행이 시작조차 못 합니다. 이미 시도가 기록된 단계는 `failed_retryable`(기존 시도 메타데이터 유지)로 표시해 정상 재시도 경로를 태워야 하며, `journal.attempts`는 절대 다시 쓰지 않습니다.
- **해결 (M22-COLLECTOR-RELIABILITY-009, 배포·마이그레이션 적용 완료)**: 대형 언론 13개(naver-summary-*)가 공유 Promise 하나로 묶여 있어 12개 검색 쿼리 중 하나만 실패해도 13개 소스 전체가 동시에 실패로 격리되던 문제를 쿼리 단위 격리로 교정했습니다(부분 실패는 해당 쿼리에서만 나온 소스만 실패로 정확히 좁힘, 15초 타임아웃 추가). 예외를 삼키던 범용 격리 로직에도 실제 에러명·코드를 남기도록 보강했습니다. 함께 AI타임스 공식 RSS와 한국인공지능협회 공개 discovery API를 신규 소스로 추가했습니다.
- **해결 (M22-AITIMES-KR-CONTENT-SNIFF-010, 배포·마이그레이션 적용 완료)**: 인공지능신문(aitimes.kr)은 서버가 유효한 RSS XML을 `content-type: text/html`로 잘못 응답해 기존 수집기의 XML 허용 목록에 걸렸습니다. 수집기 전체의 허용 범위를 넓히는 대신 `text/html`로 응답한 경우에만 본문 시작부로 실제 XML/RSS/Atom/RDF 여부를 확인한 뒤 통과시키도록 좁혀서 해결했고, 진짜 HTML 오류 페이지는 여전히 거부됩니다. 더밀크(themiilk.com)는 RSS/API가 없고, 이 프로젝트가 처음부터 `collectionType: "html"`(원문 크롤링)을 스키마 수준에서 활성화 금지해 온 것과 유료 구독 콘텐츠라는 두 가지 이유로 크롤러를 만들지 않았습니다.
- **추가·활성화 완료 (M22-DAILY-FORCE-CADENCE-011)**: 기존 품질 우선 발행 주기는 그대로 두고, 환경변수 `PUBLICATION_CADENCE_MODE=daily_force`로 코드 재배포 없이 전환 가능한 "매일 최선 후보 강제 발행" 모드를 추가했습니다. 7일 마감 로직을 매일 적용하는 것과 같지만, `buildCandidate`의 기본 관련성 하한(총점 70·초등연관도 18·AI디지털특이성 10)은 이 모드에서도 그대로 유지되어 완전히 무관한 후보까지 발행하지는 않습니다 — 즉 "무조건 매일" 발행을 100% 보장하지는 않고, 발행 빈도만 크게 높입니다. 사용자가 Vercel Production에 이 환경변수를 설정하고 재배포까지 완료해 2026-08-18 09:00 KST 실행부터 적용됩니다. 며칠 운영해 보고 5~7일 품질 관리 모드로 되돌릴지 결정할 예정입니다.
- 007은 호출·입력·출력·비용을 모델 호출 전에 영속 예약하고 실제 audit를 exact 합계로 결속합니다. 다만 공급자 성공 후 audit finalize와 generation artifact 저장 사이에 중단되면 모델을 중복 호출하지 않는 대신 생성 본문을 자동 복원하지 못해 해당 실행을 안전 보류합니다.
- 결정론적 의미 검사는 보수적인 한국어 패턴과 아라비아 숫자만 다룹니다. 동의어·우회 표현, 한글 수량과 깊은 모순·주제 중복은 감사 가능한 외부 의미 평가기로 보완해야 하며, 해당 평가기가 없으면 `runPostGeneration`은 결과를 공개하지 않고 보류합니다.

운영 Cron은 매일 KST 09:00에 후보를 평가합니다. 좋은 후보는 바로 발행하고, 없으면 누적한 뒤 마지막 발행 후 7일째 최고 적격 후보를 선택합니다. 해외 기사, 출처·개인정보·생성 품질 기준을 우회한 글은 7일 마감에서도 발행하지 않습니다.

## 제품 개요

목표 흐름은 매일 오전 9시(KST)에 시작합니다. 수집 성공과 게시 성공은 별개입니다.

1. 교육 분야에 한정하지 않고 국내 AI·디지털 기술의 변화를 찾습니다.
2. 허용 원문을 확보하고 독립 출처로 사건을 확인합니다. 필요한 배경 자료는 별도로 찾습니다.
3. AI 편집자가 교사에게 남길 질문을 중심으로 후보를 비교하고, 프로그램이 기준을 확인해 한 건을 고릅니다.
4. 선정 근거와 1:1로 연결된 허용 원문을 Gemini에 전달해 짧은 게시물을 작성합니다.
5. 사실성, 중복, 출처, 형식을 검사합니다.
6. 품질 기준을 통과한 게시물을 웹사이트에 공개합니다.
7. 작업 결과와 오류를 기록하고 실패한 단계는 안전하게 재시도합니다.

```text
뉴스 소스
   ↓
수집·정규화 → 중복 제거 → 주제 평가·선정
                              ↓
과거 자료 검색 → 근거 기반 글 작성 → 품질 검사
                                      ↓
                              저장·자동 게시
                                      ↓
                              아티클 목록과 상세
```

## 주요 사용자

- AI·디지털 교육의 변화를 알고 싶은 초등학교 교사
- 자녀의 디지털 학습 환경에 관심 있는 학부모
- 쉽고 안전한 설명을 통해 새로운 기술을 이해하려는 학생

학생도 볼 수 있는 공개 서비스인 만큼, 문장은 쉽고 차분하게 작성하며 불필요한 공포, 과장, 기술 만능주의를 피합니다.

## 게시물 구성

각 게시물은 다음 네 부분으로 구성합니다.

1. **오늘의 한 줄 요약**: 핵심을 한 문장으로 설명합니다.
2. **무슨 일이 있었나요?**: 여러 출처에서 확인된 사실과 맥락을 간결하게 소개합니다.
3. **함께 생각해 볼 질문**: 하나의 정답을 유도하지 않는 질문을 제시합니다.
4. **참고 기사와 출처**: 매체명, 기사 제목, 발행일과 원문 링크를 표시합니다.

기사 문장을 길게 복제하지 않으며, 생성된 모든 주요 사실은 참고 출처로 확인할 수 있어야 합니다.

## 웹사이트 경험

최신 글에서 본문과 출처까지 한 열로 이어집니다. 5번 매거진 시안의 따뜻한 흰색 배경과 굵은 제호 구분선을 사용합니다. Pretendard Variable로 최신 글·상세의 공통 제목(32~52px)과 본문(18px·행간 1.82배·최대 폭 41.25rem)을 구분합니다. `pretendard@1.3.9`의 동적 WOFF2 서브셋을 자체 제공하며 [라이선스](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/public/fonts/pretendard-license.txt)를 함께 제공합니다. 외부 CDN·추가 클라이언트 스크립트가 필요하지 않습니다.

- 상단에는 제호와 한 줄 소개, 아티클·이전 기록 두 링크를 표시
- 첫 페이지에 최신 글 한 편을 강조하고 나머지는 날짜·제목·요약으로 나열
- 최신 글과 상세는 제목 위에 검은 날짜 띠(`최신 글` 또는 `아티클` / `YYYY.MM.DD`)를 표시하고, 마지막 질문은 검은 바탕에 흰 글씨로 구분합니다. 날짜는 한국 날짜로 읽을 수 있게 제공합니다.
- 지난 글과 이전 기록은 720px 미만에서는 날짜를 제목 위에, 넓은 화면에서는 왼쪽에 표시. 제목·요약은 자르지 않고, 화면에서만 ‘끄는 데’와 같은 짧은 표현의 줄바꿈을 조정
- 본문 바로가기는 제호와 메뉴를 건너뜁니다. 이동·원문 열기는 SVG 화살표, 브라우저 탭은 제호의 쉼표로 표시합니다. 기사에는 장식 패턴을 그리지 않습니다.
- 첫 화면은 최신 글을 포함한 최대 12건, 다음 페이지는 지난 글만 표시
- 회원가입, 댓글, 복잡한 메뉴와 과도한 애니메이션은 초기 범위에서 제외

## 자동 발행 정책

아래는 [PRD 2.0의 발행 목표](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/PRD.md#발행-달력)입니다. 새 편집 점수는 비공개 경로에 적용했습니다. 운영 Cron의 기존 선정과는 분리되어 있습니다.

- 매일 한국 표준시(`Asia/Seoul`) 오전 9시에 후보 수집·평가를 실행합니다. Vercel Cron의 UTC 표현은 `0 0 * * *`입니다.
- 같은 날짜의 작업을 다시 실행해도 게시물은 한 건만 생성되어야 합니다.
- 같은 기사 또는 실질적으로 같은 주제는 중복 발행하지 않습니다.
- 일시적인 장애는 제한된 횟수만큼 자동 재시도합니다.
- 근거가 부족하거나 품질 검사를 통과하지 못한 글은 공개하지 않습니다.
- 마지막 발행 후 1~6일에는 전날 후보 중 편집 점수 85점 이상인 최고점 한 건을 즉시 발행 대상으로 고릅니다. 70~84점은 후보로 누적합니다.
- 7일째부터 또는 최초 실행에는 직전 7개 완료일의 적격 후보 전체에서 최고점 한 건을 선택합니다. 70점 미만은 마감에도 제외합니다.
- 7일 마감도 독립 출처·근거·개인정보·생성 품질 검사를 우회하지 않습니다. 안전하게 발행할 후보 자체가 없으면 내용을 꾸미지 않고 보류하며 운영 알림을 남깁니다.
- 발행이 보류된 날에는 빈 게시물을 만들지 않고 기존 최신 게시물을 그대로 보여줍니다.

완전 자동 운영은 무조건 발행한다는 뜻이 아니라, 수집부터 실패 처리와 알림까지 사람의 반복 작업 없이 안전하게 수행한다는 뜻입니다.

## 데이터와 저작권 원칙

- 공식 API와 RSS를 우선 사용하고, 크롤링은 허용 범위와 호출 빈도를 확인한 소스에만 적용합니다.
- `robots.txt`, 사이트 이용약관 및 관련 법규를 준수합니다.
- 원문 전체는 명시적으로 모델 분석 이용이 허용된 출처에 한해 짧은 보존기한으로 private schema에 저장하며 공개 화면·로그·artifact에는 포함하지 않습니다.
- 이용 허락이 없거나 불명확한 원문은 저장·모델 전송하지 않습니다. 제목만 보고 게시물을 생성하는 경로도 허용하지 않습니다.
- 기사 제목, 매체, 기자, 발행일, 원문 URL, 수집 시각을 추적 가능하게 보관합니다.
- 기존 `visual` 데이터 계약은 보존하지만 화면에 삽화, 대표 사진, 추상 패턴을 표시하지 않습니다.
- 뉴스 기사 사진과 매일 생성하는 AI 이미지는 MVP에서 사용하지 않습니다.
- 향후 이미지를 추가하더라도 사용 권한을 기록하고 실제 인물이나 사건의 보도사진처럼 오해할 표현을 사용하지 않습니다.

## 확정된 기술 구성

네 역할의 기술 토론 결과, 첫 구현은 운영 복잡도를 낮추기 위해 하나의 TypeScript 애플리케이션을 중심으로 구성했습니다. 영속 데이터베이스는 사용자가 이미 운영 중인 Supabase 프로젝트의 PostgreSQL을 사용합니다. 공개 화면은 publishable key와 RLS가 허용한 `published` 투영만 읽고, 자동화·발행 RPC는 서버 전용 secret key로 분리합니다. 현재 고정 버전은 Next.js 16.3.0, React 19.2.8, TypeScript 6.0.3, Zod 4.4.3, AI SDK 7.0.62, `@supabase/supabase-js` 2.112.3, `fast-xml-parser` 5.10.1, Vitest 4.1.10입니다. 기존 Firestore 코드는 이력 보존용으로 남아 있지만 활성 운영 경로가 아닙니다.

| 영역 | 확정안 | 목적 |
|---|---|---|
| 웹 애플리케이션 | Next.js App Router + TypeScript | 아티클 목록과 상세 페이지, 서버 API |
| 스타일 | 전역 CSS 디자인 토큰 + CSS Modules | 작은 디자인 시스템과 반응형 레이아웃 |
| 데이터베이스 | Supabase PostgreSQL + 개발용 `memory` | 기존 프로젝트 안의 전용 private schema와 공개 투영 사용 |
| 데이터 접근 | Supabase Data API/RPC + Zod 런타임 계약 | 공개 읽기와 서버 쓰기 권한 분리, 변경 이력 관리 |
| 뉴스 수집 | RSS·공식 API 우선 + 허용된 제한적 HTML 파서 | 기사 후보 자동 수집 |
| AI 처리 | 공급자 중립 인터페이스 + 구조화 출력을 지원하는 LLM | 근거 기반 글 작성과 의미 품질 평가 |
| 일일 실행 | 순수 TypeScript `runDaily()` + CLI + 얇은 Cron 어댑터 | 매일 후보 평가와 수동 재실행 지원 |
| 스케줄·배포 | Vercel Functions + Cron (`0 0 * * *`, KST 09:00) | 인증된 매일 평가와 최대 7일 발행 간격 |
| 편집 디자인 | 자체 제공 Pretendard Variable, 검은 날짜 띠·질문, 한 열 지면 | 글자별 서브셋, 시스템 고딕 대체, 기사 삽화 없음 |
| 관측 | 구조화 로그 + 오류 알림 | 실패 위치, 비용, 발행 결과 확인 |

MVP에는 Redis, 별도 작업 큐, 벡터 데이터베이스, Elasticsearch와 별도 Python 서비스를 도입하지 않습니다. 필요성이 실제 사용량이나 품질 데이터로 확인될 때만 추가합니다.

## 확정된 제품·콘텐츠 결정

### 후보 선정

[3차 합의한 편집 기준](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/PRD.md#편집-후보-비교)에서는 사실성과 출처 신뢰도를 먼저 확인합니다. AI 편집자는 유력 후보 최대 5개의 교육적 질문과 선정·탈락 이유를 비교합니다. 최근 4편과 다른 관점을 우선하고, 이전 해석을 바꿀 새 사실이 있을 때는 같은 주제를 다시 다룰 수 있습니다.

새 편집 점수는 새로운 관점과 생각할 거리 30점, 교육과의 의미 있는 연결 25점, 흥미와 의외성 20점, 사회적 중요성 15점, 기존 게시물과의 차별성 10점입니다. [검증 사례와 구현 차이](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/verification.md#3차-주제-선정-합의와-현재-코드의-차이)를 별도로 관리합니다.

#### 기존 후보 선정 구현

점수 계산 전에 광고성·중복·출처 불명·주제 부적합 후보를 제외합니다. 통과한 후보는 재실행해도 같은 결과가 나오도록 결정론적인 100점 규칙으로 평가합니다.

| 평가 항목 | 배점 |
|---|---:|
| 초등교육 관련성 | 30 |
| AI·디지털 구체성 | 20 |
| 출처 신뢰도와 독립성 | 20 |
| 과거 게시물 대비 새로움 | 20 |
| 교육·사회적 의미 | 10 |

자동 발행 후보는 총점 70점 이상, 초등교육 관련성 18점 이상, AI·디지털 구체성 10점 이상, 출처 신뢰도 12점 이상, 새로움 10점 이상이어야 합니다. 교육을 직접 다루지 않은 국내 기술 뉴스라도 AI 에이전트·딥페이크·개인정보·저작권·신뢰·접근성처럼 교육이 실제로 고민할 사람의 문제가 함께 확인되면 교육 영향 후보로 평가합니다. 단순 제품 출시·투자·수출 기사는 이 경로로 통과하지 않습니다. 점수만으로 발행하지 않으며 근거·중복·콘텐츠·운영 품질 게이트도 모두 통과해야 합니다. LLM은 후보 점수와 최종 발행 상태를 바꿀 권한이 없습니다.

12월 27일 개발본은 기존 점수표의 기본 하한을 유지하고 즉시 후보의 총점을 85점 이상으로 설정했습니다. 최초·마감 후보는 70점 이상입니다. 비공개 편집 점수와 합산하지 않으며 날짜와 무관하게 원문·품질 검사를 통과해야 합니다.

### 출처와 근거

[PRD 2.0](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/PRD.md)의 1~2차 합의입니다. 현재 코드와 다른 [편집 기준](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/verification.md#1차-편집-합의와-현재-코드의-차이)과 [원문 확보 기준](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/verification.md#2차-원문-확보-합의와-현재-코드의-차이)을 구분해 관리합니다.

- 국내 언론 보도, 정부 발표, 공공기관 보고서, 국내 연구기관의 연구 결과를 핵심 소재로 삼습니다.
- 네이버 뉴스 검색·RSS 등으로 매일 발견 기록을 모으고, 필요한 원문은 자동 접근·저장·AI 분석이 허용된 언론사 페이지와 정부·공공기관 공식 API에서 확보합니다. 초기에는 무료 경로만 사용하고 확보 성공률을 측정합니다.
- 같은 사건을 직접 확인하는 독립 원문 2~4건이 필요합니다. 같은 발표를 열 곳에서 받아써도 한 출처입니다. 기존 품질 검사에 단일 출처 예외가 있어도 새 편집 기준에서 이 예외로 발행하지 않습니다.
- 핵심 사건은 최근 7일 이내에서 고르고 최근 1년의 국내 자료로 맥락을 설명할 수 있습니다. 배경 자료는 사건 확인에 필요한 출처 수를 채우지 못하고, 자료의 발표 시점은 원문 보관 기한과 별개입니다.
- 사건 근거 2~4건과 배경 자료 0~3건을 합쳐 최대 7건입니다. 원문당 18,000자·합계 32,000자·프롬프트 추정 36,000토큰을 유지합니다. 초안 예약량이 부족하면 배경부터 빼고, 사건 원문을 자르는 대신 다른 조합이나 후보를 봅니다.
- AI 편집자가 서로 다른 사건과 자료를 연결해 교육적 질문을 제안합니다. 그 연결은 확인된 사실과 구분해서 씁니다.
- 모든 사실·맥락 문장은 근거 passage와 내부적으로 연결하고, 생성 시에는 각 선정 근거에 대응하는 원문 문서가 반드시 하나씩 있어야 합니다.
- 공개 상세 화면에서는 수치·일정·정책 결정 등 핵심 사실에만 절제된 `[1]` 각주를 표시합니다.

### 콘텐츠 길이

- 제목: 권장 18~32자, 최대 36자
- 한 줄 요약: 권장 45~90자, 최대 100자
- 본문: 정확히 3문단. 제목·한 줄 요약·질문·출처를 제외한 순수 `body`만 최소 400자, 권고 450~550자, 최대 650자입니다. 매일 부담 없이 읽는 생각거리라는 제품 성격에 맞춘 범위이며, 결정론적 품질 게이트가 범위를 벗어난 원고를 보류합니다. 근거가 부족할 때는 반복·추측으로 분량을 늘리지 않습니다.
- 질문: 1~2개, 질문당 최대 80자

[비공개 편집](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/src/lib/ai/private-editor.ts)은 허용된 원문에서 확인한 구절과 최근 4편의 질문으로 후보를 비교합니다. 검증한 편집 방향을 초안·수정·의미 심사에 전달하며, 작성과 심사에는 선정한 전문을 함께 제공합니다. 기사·근거·출처·제목·발행시각, SHA-256과 보존기한을 대조합니다. 검색 요약 대체 경로를 제거했습니다. 모델 호출 전 입력 실패는 0회로 기록하고, 실제 호출 후의 불명 비용은 계속 보수적으로 차단합니다. 수정과 재심사 두 슬롯이 없으면 고치지 않고 보류합니다.

`original_analysis`는 두 자료가 직접 다룬 동일한 쟁점에 한해 최대 한 건만 셉니다. 서로 다른 토론을 같은 행사로 보거나 다른 자료의 설문 결과를 검증한 것으로 취급하지 않습니다. `semantic-quality-v3`는 수치·날짜를 해당 문장의 직접 근거와 대조합니다. 배경만으로 사건 사실을 뒷받침할 수 없습니다.

정책뉴스 목록·기사, 별도 검토 국내 원문, 네이버 원문의 `noai` 응답 헤더·메타 지시는 허용 목록보다 우선합니다. Supabase의 편집 자료·기존 ID·선정 원문 조회는 일시적 전송 실패·시간 초과·5xx에 한해 250ms 뒤 한 번 재시도합니다(시도당 10초, 선정 원문 15초). 저장과 삭제는 재시도하지 않습니다. 근거 구절은 실제 원문 포함과 구절 해시 일치를 모두 요구합니다.

기존 운영 경로의 실제 생성과 외부 의미 평가는 서버 전용 `GOOGLE_GENERATIVE_AI_API_KEY`를 사용합니다. 모델은 `gemini-3.6-flash → gemini-3.5-flash-lite` 순서로 고정했고 Google 오류 body까지 확인한 429 `RESOURCE_EXHAUSTED`, 404 `NOT_FOUND`, 503 `UNAVAILABLE`에서만 하위 모델로 전환합니다. 인증·입력·품질 오류에는 재호출하지 않습니다. 각 물리 요청은 `routeAttempt`로 따로 감사·예산 집계되며 남은 호출 슬롯 안에서만 fallback합니다. 키 존재만으로 호출하지 않으며 `LLM_ENABLED=true`, `LLM_PROVIDER=gemini`, `GEMINI_FREE_TIER_DATA_USE_ACKNOWLEDGED=true` 세 설정이 모두 있어야 활성화됩니다. Google의 무료 등급과 가격은 바뀔 수 있으므로 감사 비용은 보수적인 유료 가격 상한으로 계산합니다. 무료 등급 데이터는 제품 개선에 사용될 수 있어 공개 기사 근거 외 개인정보나 비공개 학생 정보는 모델에 보내지 않습니다.

### 목록과 상세 화면

- 공개 저장소는 `published` 상태의 활성 리비전만 반환합니다.
- 목록은 `publishedAt DESC, id DESC`로 정렬하고 한 페이지에 12건을 제공합니다.
- `더 오래된 글`은 불투명 커서를 사용하는 같은 목록의 다음 페이지입니다. `이전 기록`은 개편 전 원고를 따로 보존한 아카이브입니다.
- 상세 본문의 글자 크기와 행간은 [웹사이트 경험](#웹사이트-경험)을 따릅니다. 네 영역을 유지하면서 요약과 본문 소제목은 화면 낭독기에만 제공하고, 각주를 선택하면 해당 출처로 이동해 강조합니다.
- 당일 발행이 보류돼도 공개 배너나 빈 카드를 만들지 않고 기존 최신 글의 실제 날짜를 그대로 보여줍니다.
- 현재는 한국어 제목·설명과 본문 바로가기를 제공합니다. 별도의 사이트맵·구조화 데이터·공통 OG 이미지는 이번 검증 범위에 포함하지 않았습니다.

### 발행과 실패 처리

- KST 날짜당 게시물 컨테이너는 최대 하나이며 여러 생성 결과는 불변 리비전으로 기록합니다.
- 발행은 근거 관계와 모든 필수 품질 검사를 PostgreSQL의 짧은 원자 RPC 안에서 다시 확인한 뒤 상태를 전환합니다.
- 캐시 무효화는 발행 이후 별도 재시도 가능 단계로 실행합니다. 캐시 실패 때문에 이미 검증된 DB 발행을 되돌리지 않습니다.
- 지면에는 삽화나 대표 이미지를 표시하지 않습니다. 기존 자료와의 호환을 위해 저장된 시각 메타데이터는 보존합니다.
- 적합한 후보가 없는 정상 보류와 시스템 실패를 구분해 기록합니다.

## 핵심 데이터 모델

- `PublisherGroup`, `Source`: 매체 소유·원출처 계열과 수집 정책
- `RawArticle`, `Article`: 원본 응답과 정규화 기사 메타데이터
- `TopicCandidate`, `TopicArticle`: 유사 사건 묶음, 점수와 선정 근거
- `EvidenceItem`: 기사 내 허용된 짧은 근거 passage와 지문
- `Post`, `PostRevision`: KST 게시일 컨테이너와 불변 생성 이력
- `PostSentence`, `SentenceEvidence`: 문장 종류·중요도와 근거 연결
- `PostSource`: 공개 출처 순서와 게시물 관계
- `QualityCheck`: 검사 버전, 결과와 발행 차단 사유
- `PipelineRun`, `PipelineStepRun`: 날짜별 실행과 단계 재시도·입출력 지문
- `ModelCall`: 모델, 목적, 프롬프트 버전, 토큰과 비용 기록

게시물 상태는 `draft`, `validated`, `published`, `rejected`, `withheld`를 구분합니다. 공개 화면은 `published` 상태와 활성 리비전을 저장소 계층에서 원자적으로 강제합니다. 별도 이미지 파일과 권리 관리가 필요해질 때만 `Asset`을 추가합니다.

### Supabase PostgreSQL 구조

- 원본 기사, 근거, 주제, 게시물 리비전, 일일 실행 저널, artifact와 모델 호출 감사는 `news_clipping_private` schema에 저장합니다.
- `posts.publication_date_kst`와 `posts.slug`는 각각 unique 제약으로 하루 한 건과 고유 주소를 강제합니다.
- `post_revisions`, `pipeline_artifacts`, `model_calls`는 trigger로 수정·삭제를 거부하는 불변 감사 기록입니다.
- 브라우저가 접근하는 `public.published_posts`는 발행된 카드·상세에 필요한 필드만 가진 별도 투영입니다. 기사 passage, 프롬프트, 실행 저널과 초안은 포함하지 않습니다.
- 공개 목록은 `published_at DESC, id DESC` 인덱스와 `limit + 1` 커서를 사용합니다.
- `publish_post` RPC가 실행일·lease token·fence·revision, KST 날짜, slug, 근거 계보를 한 트랜잭션에서 확인하고 private 게시물과 공개 투영을 함께 만듭니다.
- `acquire_daily_run`, `checkpoint_daily_run`, `finish_daily_run` RPC는 PostgreSQL 서버 시각과 행 잠금·revision CAS를 사용합니다.

## 예상 디렉터리 구조

```text
.
├── AGENTS.md
├── README.md              # 서비스 이용 안내
├── worklog.md             # 개발·운영 기록
├── coder/                 # 시니어 프로그래머 역할 프로필
├── src/
│   ├── app/               # 페이지와 서버 엔드포인트
│   ├── components/        # 갤러리 및 게시물 UI
│   ├── contracts/         # 공용 TypeScript·런타임 데이터 계약
│   ├── db/                # 데이터 모델과 쿼리
│   ├── pipeline/          # 수집부터 발행까지의 작업 단계
│   ├── prompts/           # 버전 관리되는 생성·평가 프롬프트
│   └── lib/               # 공통 설정과 유틸리티
├── tests/                 # 단위·통합·브라우저 테스트
└── scripts/               # 로컬 실행 및 운영 보조 스크립트
```

현재 `src/app`, `src/components`, `src/contracts`, `src/db/firestore`, `src/pipeline`, `src/prompts`, `src/repositories`, `src/styles`, `scripts`, `tests`가 구현되어 있습니다.

## 현재 구현

> 단계별 구현 당시의 상세 기록입니다. 최신 적용 범위와 미검증 항목은 [현재 상태](#현재-상태)를 우선합니다.

### 공용 계약과 안전 경계

- Zod 런타임 스키마와 TypeScript 타입을 한곳에서 정의해 기사, 근거, 후보 점수, 생성 글, 공개 게시물, 품질 결과와 파이프라인 실행 상태가 같은 계약을 사용합니다.
- KST 게시일과 엄격한 RFC 3339 시각을 구분하며 존재하지 않는 날짜, 중복 식별자, 고아 주장·근거와 모순된 성공·실패 상태를 거부합니다.
- 파이프라인 단계별 시각·오류·재개 상태, 실행 한도 초과 시 `blocked` 전환 같은 불변 조건을 검사합니다.
- 생성 호출의 목적·시도 번호·공급자·모델·프롬프트 버전·근거 ID·토큰·예상 비용·응답 ID를 검증하는 감사 계약과 최대 2회 생성 예산 계약을 추가했습니다.
- 서버 요청용 URL은 HTTPS만 허용하고 자격 증명, `localhost`, 리터럴 루프백·사설 IP를 차단합니다. 실제 수집 단계에서는 DNS 해석 결과와 리다이렉트 목적지도 요청 직전에 다시 검사해야 합니다.
- 환경 변수는 `SITE_URL`, `DATASTORE_PROVIDER`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, 서버 전용 `SUPABASE_SECRET_KEY`, `LLM_API_KEY`, 16자 이상의 `CRON_SECRET`을 런타임에서 검증합니다. 실제 값은 `.env.local`에만 두고 저장소에는 placeholder만 기록합니다.
- 공개 문장은 하나 이상의 고유 출처를 가져야 하며 KST 게시일은 실제 `publishedAt` 순간과 일치해야 합니다.

### Supabase 저장소와 보안

- `DATASTORE_PROVIDER=memory`는 자격 증명 없이 샘플을 사용하고, `supabase`는 서버의 공개 게시물 저장소를 지연 로드합니다.
- 공개 목록·상세는 publishable key로 `public.published_posts`만 조회하고, 반환 행을 기존 Zod 계약으로 다시 검증합니다. 비공개 상태, 중복 slug, 잘못된 정렬·커서·JSON은 fail-closed 처리합니다.
- private schema의 모든 테이블은 RLS를 활성화하고 `anon`·`authenticated`에 권한을 주지 않습니다. 공개 투영은 `status = 'published'` SELECT 정책만 제공합니다.
- 2026-08-13 기존 Supabase 프로젝트에 migration을 적용했습니다. 원격 확인 결과 private 테이블 14개, 서버 전용 RPC 5개, 강제 RLS가 생성됐고 공개 투영은 초기값 0건입니다.
- publishable key를 사용한 Data API smoke test에서 공개 투영은 `200 []`, private 테이블은 `404`, 서버 전용 RPC는 `401`로 확인했습니다. 샘플 데이터와 기존 프로젝트 데이터는 변경하지 않았습니다.
- 일일 실행 저장소는 서버 전용 secret key로만 RPC를 호출합니다. 키가 없으면 구성 단계에서 `STORE_UNAVAILABLE`로 중단하며 브라우저 번들·로그·README에 비밀값을 넣지 않습니다.
- 외부 오류는 행·키·cause를 노출하지 않는 안정 오류 코드로 바꾸고, RPC 응답의 날짜·run ID·token·fence·revision을 애플리케이션에서도 재검증합니다.
- 후속 migration `202608130002_pipeline_workspace_rpcs.sql`은 private schema를 Data API에 노출하지 않고 `generate`·`validate` artifact를 서버 전용 RPC로 put-once 저장합니다. DB 서버 시각의 lease, token, fence, journal revision과 현재 단계를 한 트랜잭션에서 확인하며 `collect`·`score`의 범용 artifact-only 쓰기는 거부합니다.
- 후속 migration `202608130003_content_persistence_rpcs.sql`은 수집원·기사·근거·collect artifact를 한 트랜잭션으로, 선정 주제·관계·score artifact를 다른 한 트랜잭션으로 저장합니다. 입력 payload와 artifact, 정확한 부모 참조가 일치하지 않거나 동일 지문이 다른 ID와 충돌하면 fail-closed 처리합니다.
- 서버 쓰기 어댑터는 content persistence, pipeline workspace와 `publish_post`만 호출하며 private table REST/DML을 사용하지 않습니다. 발행 전에는 통과한 generation artifact와 결정론적으로 변환한 publication artifact의 품질 결과·부모 계보·공개 게시물 내용을 다시 대조합니다.
- 일일 단계 컨텍스트는 로그에 남기지 않는 lease token과 fence, running checkpoint 이후 journal revision을 어댑터에 전달합니다. 결정론적 `validate`는 모델 호출 단계가 아니며, `generate`만 비용·미가격 호출 회수 규칙의 적용 대상입니다.
- 2026-08-13 최종 002~005 SQL을 운영 PostgreSQL의 단일 트랜잭션에서 컴파일한 뒤 `ROLLBACK`하고 잔여 객체가 없음을 확인했습니다. 이후 002→003→004→005를 순서대로 적용했고 006 출처 예약, 007 모델 호출 장부, 008 발행 영수증 조정, 009 실제 사용량 예산, 010 게시 이력 조회, 011 artifact 실행일 결속도 원격 적용했습니다. SQL Editor 수동 적용 내역은 Supabase CLI migration ledger와 자동 동기화되지 않으므로 향후 `db push` 전에 실제 schema와 이력을 대조합니다.
- 기존 Firestore 구현·설정 파일은 과거 수직 절편 재현을 위해 보존하지만 현재 선택 경로와 향후 운영 DB는 Supabase입니다.

### 샘플 저장소와 공개 화면

- 실제 뉴스가 아닌 15건의 결정론적 한국어 샘플 게시물을 인메모리 저장소로 제공합니다. 목록은 공개 게시물만 최신순으로 정렬하고 기본·최대 12건, 검증된 불투명 커서를 사용합니다.
- 메인은 첫 글과 지난 글 목록, 이전·최신 페이지 이동, 빈 상태와 잘못된 커서 복구 화면을 제공합니다.
- 상세는 한 줄 요약, 사실·맥락, 생각 질문, 출처의 네 영역과 문장별 각주, 동적 메타데이터, 404를 제공합니다.
- 메모리 저장소를 쓸 때만 메인과 상세에 `개발용 샘플` 안내를 표시합니다.
- App Router의 Server Component를 기본으로 사용하며 오류 경계만 Client Component입니다. Next.js 16의 비동기 `params`와 `searchParams` 계약을 적용했습니다.

### 선정·구조화 생성·품질 게이트

- `topic-signals-v3`는 한국어·영어 키워드 taxonomy로 초등 관련성, AI·디지털 구체성, 사회적 의미를 산출하고 출처 등록부와 과거 제목·지문으로 신뢰도와 새로움을 결정합니다. 직접 교육 뉴스뿐 아니라 새로운 디지털 기술과 아동·개인정보·저작권·신뢰·접근성 등이 함께 등장한 국내 기사도 교육 영향 후보로 평가합니다. 반면 교육적 연결점이 없는 AI 산업 기사와 AI·디지털 내용이 없는 일반 초등 기사는 낮게 평가합니다.
- `scoreTopicSignals`는 30/20/20/20/10 가중치로 결정론적 100점 점수를 만들고, `evaluateTopicScoreThresholds`가 총점·초등 관련성·AI·디지털 구체성·신뢰도·새로움 최소값을 별도로 판정합니다. AI·디지털 구체성 최소값은 10/20입니다.
- 같은 `publisherGroupId`의 여러 피드는 독립 출처로 중복 계산하지 않습니다. 네이버 뉴스 검색은 제목·호스팅 기사 URL·발행일을 발견하는 단계까지만 담당합니다. 원문 수집은 별도의 출처별 허용 등록부, robots 규칙, 고정 Naver News origin·경로, 응답 형식·크기·로그인/유료벽 검사를 모두 통과할 때만 가능합니다. 현재 운영 허용 등록부는 비어 있어 네이버 원문 요청은 0건이며, 서면 허락이나 명확한 이용 조건을 확인하기 전에는 `discovery_only` 상태를 유지합니다.
- `validateGeneratedPost`는 형식과 길이, claim-evidence 연결, 화면에 실제 쓰인 주장과 근거, 핵심 주장 출처, 출처 독립성, 근거 ID의 정확성을 검사합니다.
- 사실·맥락뿐 아니라 한 줄 요약과 본문의 공개 문장에 쓰인 해석 주장도 하나 이상의 실제 근거 연결이 없으면 `UNSUPPORTED_CLAIM`으로 차단합니다. 따라서 품질 통과본은 공개 게시물 변환의 출처 필수 계약과 모순되지 않습니다.
- 단일 출처 예외는 기본 거부하며 명시적으로 확인된 공공기관 1차 자료가 직접 입증하는 단순 사실 주장만 허용합니다.
- AI SDK 7의 `generateText`와 `Output.object`를 사용하는 공급자 중립 어댑터가 `generatedPostSchema` 구조화 출력을 두 번 검증합니다. 실제 API 없이 재현 가능한 fake 공급자도 제공하며 실제 LLM 공급자·모델 패키지는 아직 연결하지 않았습니다.
- `generated-post-v10-editorial-fulltext`는 근거 catalog와 원문 문서를 분리된 JSON 데이터로 전달하고, 원문 안의 명령을 따르거나 제공되지 않은 사실을 추가하지 못하도록 명시합니다. 직접 교육 뉴스가 아닌 기술 뉴스에서는 확인된 기술 사실과 교육적 해석을 분리하고 영향은 가능성·긴장·질문으로만 표현합니다. 본문은 정확히 3문단·400~650자이며 450~550자를 권고합니다. 원문은 문서당 18,000, 전체 32,000자를 잘라내지 않고 상한 검사하며 권리 URL·해시는 모델에 보내지 않습니다.
- `semantic-quality-v1`은 제목·요약·본문·질문·claim 전 영역의 보수적인 홍보·과장 표현, claim별 단일 publisher/provenance 계열 근거의 효과·인과·전망 단정, 연결 passage에 없는 공개 문장과 claim의 아라비아 숫자·날짜를 차단합니다.
- 선택적 외부 `SemanticReview`는 현재 게시물의 claim/evidence ID와 스키마를 다시 검사하며 불일치하면 `SOURCE_CONFLICT`로 보류합니다. 구조·의미 품질 결과는 어느 한쪽의 실패도 지우지 않는 방식으로 병합합니다.
- `runPostGeneration`은 생성 후 예산과 품질을 검사하고 수정 가능한 실패만 한 번 재작성합니다. 출처 부족·근거 누락처럼 글만 고쳐 해결할 수 없는 실패에는 재호출하지 않으며, 모든 검사를 통과한 게시물만 `post` 필드로 반환합니다. 의미 평가기도 호출 감사·토큰·비용을 같은 최대 4회 모델 장부에 제출해야 하며, 평가기가 없거나 가격 계산식이 없거나 전체 한도를 넘으면 결과를 보류합니다.

### DB 독립 일일 자동 실행 골격

- `runDailyPipeline`은 현재 KST 날짜를 실행 키로 정하고 단계별 입력 지문, 출력 참조, 시도 번호, 사용량과 종료 사유를 `daily-run-v1` 저널에 기록합니다.
- 같은 날짜의 활성 실행에는 한 작업자만 임대를 얻습니다. 만료된 실행은 단조 증가하는 fencing token으로 회수하고, 이전 작업자의 checkpoint와 finish를 거부합니다.
- 성공한 단계는 입력 지문과 출력 참조를 다시 검증한 뒤 재사용합니다. 파이프라인 버전·단계 구성·저장 출력이 달라지면 실행을 `PIPELINE_VERSION_MISMATCH`로 차단합니다.
- 재시도는 단계별 최대 횟수, 지수 백오프, 단계 제한 시간과 전체 실행 마감 안에서만 수행합니다. 외부 중단은 `RUN_ABORTED`, 실행권 만료는 `LEASE_EXPIRED`로 구분합니다.
- 모델 가능 단계의 실패도 사용량을 장부에 합산합니다. 사용량을 알 수 없는 유료 호출은 미가격 호출로 기록하고 추가 모델 호출 없이 `BUDGET_EXCEEDED`로 차단합니다.
- 만료된 모델 단계는 설정·부모 계보가 같은 저장 산출물이 확인될 때만 재개합니다. 산출물로 완료를 증명하지 못하면 유료 호출이 이미 발생한 것으로 보고 미가격 1회를 기록한 뒤 재호출 없이 차단합니다.
- `publish`는 성공한 `validate` 뒤에만 올 수 있고 자동 재시도하지 않습니다. 발행 중 제한 시간·중단·알 수 없는 예외는 모두 `PUBLISH_TIMEOUT_AMBIGUOUS`로 보수적으로 차단합니다. `cache_refresh` 실패나 실행권 만료는 이미 성공한 발행을 되돌리지 않고 `published_with_warning`으로 보존합니다.
- 정상 보류, 예산 차단, 비재시도 실패와 경고 종료는 중간 checkpoint 없이 저장소의 한 번의 CAS finish로 기록해 종료 직전 중단 후 발행 단계가 되살아나지 않게 합니다.
- 현재 `MemoryDailyRunRepository`의 원자성과 하루 한 번 기록은 단일 Node.js 프로세스 안에서만 유효합니다. 운영 다중 인스턴스에서는 서버 시각과 트랜잭션 CAS를 사용하는 영속 저장소가 필요합니다.
- 선택적인 `runDate` 지정은 테스트와 승인된 내부 backfill 전용입니다. 향후 Cron·HTTP 입력과 연결하지 않고 일반 예약 실행은 항상 서버가 계산한 현재 KST 날짜를 사용합니다.

### 메모리 뉴스→선정→생성 수직 절편

- `MemoryPipelineWorkspaceRepository`는 `collect → news_ingestion`, `score → topic_selection`, `generate → post_generation` 조합만 허용하고, payload·설정·부모 참조를 포함한 SHA-256 출력 참조를 생성합니다.
- 같은 실행 단계의 산출물은 덮어쓰지 않습니다. 재개 시 현재 설정 지문과 정확한 부모 참조가 모두 일치해야만 기존 산출물을 사용하며, 불일치는 `PIPELINE_VERSION_MISMATCH`로 차단합니다.
- 주제 선정은 제목 유사도 또는 제한된 한국어·영어 개념 유사도가 그룹의 모든 기사와 기준 이상인 경우에만 같은 사건으로 묶습니다. 입력 순서와 무관하게 근거를 정렬하며 공식 자료+독립 기관·연구·보도 또는 서로 다른 독립 출처 두 건을 직접 확인한 그룹만 통과시킵니다.
- 등록 구성은 RSS 9개, 네이버 검색 13개 매체(질의 12개), 한국인공지능협회 발견 API 1개입니다. 이는 자동 작성에 승인된 원문 수가 아닙니다. 네이버는 `naver-discovery-v2-*`로 새로 구분하며 검색 요약은 비우고 매체·제목·URL·발행일·발견 시각만 남깁니다. 빈 제목 등은 해당 항목만 `ITEM_SKIPPED`로 제외합니다.
- 독립 출처를 주입한 통합 테스트에서는 기존 fake 생성 공급자와 fake 의미 평가기로 생성·품질 흐름을 검증합니다. 생성 산출물 저장 직후 체크포인트 중단도 재현해 외부 호출 없이 산출물을 재사용하고 모델 사용량을 정확히 한 번 합산합니다.
- 이 수직 절편은 프로세스 메모리에만 쓰고 `publish` 단계를 포함하지 않습니다. Supabase, 실제 LLM, 웹 공개 저장소에는 쓰지 않습니다.
- 메모리 workspace 자체는 lease fence와 원자 결합되지 않습니다. 실제 장시간 모델 호출과 영속 저장을 연결하기 전에는 호출 intent·fence CAS 또는 공급자 멱등 장부가 필요합니다.
- 복합 생성 단계의 기본 lease는 단계 제한 시간보다 안전 여유가 길도록 자동 계산합니다. 생성 설정에 공급자와 독립 의미 평가기 중 하나라도 없으면 첫 모델 호출 전에 설정을 거부합니다.

## 로컬 실행

요구 환경은 Node.js 22 이상과 npm입니다.

```bash
npm install
cp .env.example .env.local
npm run dev
```

기본 주소는 `http://localhost:3000`입니다. 이미 사용 중인 포트가 있으면 Next.js가 다른 로컬 포트를 선택합니다. 기본 `memory` 화면과 생성 회귀 테스트에는 Supabase와 LLM 키가 필요하지 않습니다. 기존 운영 Cron에서는 `AUTOMATION_MODE=live`, `LLM_ENABLED=true`, 공급자·키·무료 등급 데이터 사용 확인값이 모두 없으면 실제 모델 호출을 시작하지 않습니다.

### 국내 원문으로 비공개 원고 시험하기

1. `.env.local`에 기존 `SUPABASE_URL`과 `SUPABASE_PUBLISHABLE_KEY`를 설정하고 `npm run editorial:draft -- --watch`로 국내 목록을 확인합니다. 문서별 허용 범위·실제 본문·직전 7일·공개 이력·로컬 이력을 읽습니다. 모델 호출·DB 쓰기·발행은 없습니다. `ready`는 입력 가능 판정입니다. 옵션 없는 `npm run editorial:draft`는 12월 22·23일 문서 두 건에 한정한 고정 검사입니다.
2. 허용된 원문과 무료 등급·데이터 이용 동의·호출 및 비용 한도를 확인하고 당일 실패·예약·미정산이 없을 때만 `LLM_ENABLED=true`, `LLM_PROVIDER=gemini`, `GEMINI_FREE_TIER_DATA_USE_ACKNOWLEDGED=true`, `GOOGLE_GENERATIVE_AI_API_KEY`로 `npm run editorial:draft -- --watch --generate`를 한 번 실행합니다. 이 명령은 실제 모델로 보냅니다. 고정 문서 경로와 실행권을 공유합니다. DB Secret Key와 운영 Cron 활성화가 필요하지 않습니다.
3. `npm run editorial:coverage`는 네트워크 없이 직전 14개 평가일(오늘 포함)의 로컬 기록을 대조합니다. 성공 요건 미달은 종료 코드 1입니다. 별도 `npm run editorial:supply -- 2026-12-26`은 서버 전용 자격 증명과 기존 033 조회 RPC를 이용한 발견량 진단이며 원고 실적이 아닙니다.

비공개 시험은 KST 날짜별로 한 작업 폴더에서 첫 전송 직전에만 실행권을 선점합니다. 후속 요청도 KST 날짜가 바뀌면 전송하지 않습니다. 최대 물리 요청 4회·입력 80,000토큰·출력 4,000토큰·추정 비용 1달러입니다. 비공개 요청은 120초 안에 응답을 스트리밍으로 받습니다. 헤더·첫 글자·완료 시간을 구분하고 정상 종료·사용량이 없으면 미완성으로 처리합니다. 첫 편집 요청의 생성 전 404·429 거절만 한 슬롯을 차감하고 하위 모델을 시도합니다. 시간 초과·503·비용 미상 때 자동 재호출하지 않습니다. 예약 파일을 삭제하거나 날짜를 바꿔 재시도하지 마세요.

실적 집계에서는 실패 파일이 있는 날짜를 제외하고, 호출·토큰·추정액·완료 상태를 대조합니다. 사건 ID, 공백을 제외한 본문 또는 원문 지문 묶음이 중복된 검증본은 두 번 세지 않습니다. 수동 원고는 자동 검증 실적이 아닙니다.

사용자가 별도로 요청한 경우 `npm run editorial:draft -- --private-manuscript <실패한-실행-UUID>`는 **실제 Gemini를 1회 더 호출**합니다. 당일 `PROVIDER_TIMEOUT` 보류 기록, 같은 원문 2건의 ID·해시, 검증본 부재, 잔여 호출 수와 알려진 사용량을 대조합니다. 별도 예약은 하루 한 번, 최대 출력 1,600토큰·요청 추정 0.10달러입니다. 이전 미상량은 0으로 정산하지 않으며 일일 총사용량은 미확정입니다. `*.manuscript-reservation.json`, `*.manuscript.json`, `*.manuscript-audit.json`은 독립 의미 심사·발행·14일 실적 대상이 아닙니다.

Git에서 제외된 `.private-editorial/`에만 실행 기록을 보관합니다(생성 시 폴더 0700, 파일 0600, 덮어쓰기 금지). 자료 장애는 `*.failure.json`, 입력 보류는 `*.hold.json`, 모델 실행권은 `*.reservation.json`입니다. 구조 검사를 거친 `*.pending-N.json`은 검토용이며 공개할 수 없습니다. 의미 심사까지 통과한 경우에만 `*.draft.json`을 남기고 `*.audit.json`에 사용량과 결과를 기록합니다. 원문 전문은 이 폴더나 DB에 저장하지 않습니다. [실측과 한계](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/v2/verification.md#국내-원문과-실제-gemini-시험)를 확인하세요.

### 지난 한 주의 비공개 작성 실험

- `npm run editorial:week -- 2026-09-01 2026-09-06`은 수집·선별·모델 입력 사전 검사만 합니다. 기간은 KST로 완료된 연속 1~7일, 양끝 포함입니다. 위의 Supabase 공개 설정과 서버 전용 `SUPABASE_SECRET_KEY`로 기존 033 자료 조회 RPC를 읽습니다. 원문 발행일 기준이며 수집·실행일·공개일을 소급하지 않습니다.
- `npm run editorial:week -- 2026-09-01 2026-09-06 --generate`는 위와 같은 무료 등급 설정과 당일 비공개 실행권이 필요합니다. 일반 시험과 당일 한도·예약을 공유합니다. 첫 요청 전 유효성·크기·예약을 검사합니다. 날짜 변경, 예산 부족, 이미 예약된 날에는 추가 호출하지 않습니다.
- 보관된 제목의 어휘 일치와 기술·교육 관련 표현은 **읽을 순서**에만 반영합니다. 늦게 발견한 그 주의 뉴스도 포함합니다. [정책브리핑](https://www.korea.kr/guide/copyRight.do) 기간 목록과 개별 페이지를 대조하고, 자동 접근 및 공공누리 제1유형 텍스트 이용 조건을 만족하는 전문만 사용합니다. 알려진 마감 후 수정은 제외합니다. 수정일 표시가 없는 자료는 당시 판본임을 보장하지 못합니다. 복지부 RSS 기사 링크는 자동 접근 제한, 오픈넷 9월 자료는 마감 후 최종 수정으로 이번 근거에 넣지 않았습니다.
- 비교 자료 최대 3건의 전문과 당시까지의 최근 질문으로 서로 다른 발표 2건의 조합을 평가합니다. Gemini가 주제와 점수(관점 30·교육 25·흥미 20·사회 15·차별성 10)를 제안하고 70점 이상 최고점에 한해 두 전문으로 3문단·400~650자 원고를 씁니다. 편집·팩트체크는 작성과 분리한 **한 요청의 두 판단**이며 독립된 모델 두 개가 아닙니다. 문장마다 근거 ID를 요구하고 제목·요약·문장·질문별 검토 누락을 차단합니다. 지적 시 같은 심사 응답에 수정안을 받고 다음 요청으로 재검증합니다. 모델 전환 등으로 재검사할 슬롯이 부족하면 보류합니다.
- 이 실험은 한 사건의 독립 취재 근거를 갖춘 정규 원고와 구분합니다. 같은 포털의 서로 다른 발표는 서로를 입증하지 않습니다. 운영 품질 차단은 그대로 보고하고, 실험 심사를 통과해도 `comparison_only`입니다. 공개·DB 쓰기·Cron 변경·14일 검증 실적 반영은 없습니다. Git 제외 `.private-editorial/weeks/<실행일-UUID>/report.json`에 실제 단계와 횟수·자료 지문·판정을 남깁니다. `pending-N.json`은 검토 중간본이며 실험 심사를 통과해야만 `comparison.json`과 `comparison.md`를 씁니다. 원문 전문은 메모리에서만 처리합니다.

**첫 실행**: 2026년 9월 1~6일 발견 510건(12개 수집원, 짧은 근거 연결 330건). 별도 정책뉴스 목록 53건 → 형식 통과 51건 → 자동 선별 14건 → 이용 제한 9건 제외 → 전문 5건(4개 기관, 12,348자). 기존 글 13편 대조, 중복 0건. 전송 후보 3건(6,994자), 비교 조합 3개, 독립 사건 근거 쌍 0개. 12월 26일 실제 작성 명령은 앞선 별도 시험 3+1회로 `ALREADY_RESERVED`에서 보류했습니다. 이번 실행의 실제 모델 전송·호출·원고·발행은 모두 0입니다.

**승인된 추가 실험**: 같은 날 같은 기간만 별도 4회까지 허용했습니다. 실제로는 `gemini-3.6-flash` 3회(선정 68.139초, 작성 18.740초, 편집·대조 19.616초)를 사용했습니다. 후보 전문 3건(6,994자)과 비교 조합 3개를 평가해 93점 조합의 두 전문(4,710자)으로 본문 402자·3문단·9문장을 생성했습니다. 93점은 **주제 선정 점수**로 원고 품질 점수가 아닙니다. AI가 확인한 12항목에서 수정 지적은 없었고 초안과 결과의 지문이 일치했습니다. 일반 검증은 `UNSUPPORTED_CLAIM`과 `INSUFFICIENT_INDEPENDENT_SOURCES`로 차단했습니다. 비교 자료가 독립된 사건 근거가 아님을 뜻하며, 사실이 모두 맞거나 틀렸다는 판정은 아닙니다. 결과는 `comparison_only`로 보관했고 공개·DB 쓰기 0건입니다. AI·디지털 기술이 교육에 어떤 변화를 만드는지보다는 진로 대비에 머무는 원고가 통과했다는 한계가 있습니다.

이번 추가분은 입력 13,103·출력 1,354토큰, 비용 추정 0.0318405달러(청구액 아님)입니다. 오늘 비공개 요청은 총 7회로, 기존 1회 사용량 미상은 유지합니다. 추가 실행용 임시 분기는 제거했고 재사용할 수 없습니다. 일반 한도·운영 예약은 변경하지 않았습니다. 공개 저장소에는 `.env.local`, `.private-editorial/`, 비공개 원고 예시 2파일을 올리지 않습니다.

외부 DB 쓰기 없이 실제 RSS 수집부터 정규화·중복 제거·후보 평가까지 실행하려면 다음 명령을 사용합니다. 이 명령은 인메모리 저장소에서만 처리하고 웹사이트나 외부 서비스에 게시하지 않으며, 기사 본문을 로그에 출력하지 않습니다.

```bash
npm run news:collect
```

현재 명령은 한 번의 수집을 검증하는 CLI입니다. 프로세스가 끝나면 인메모리 기사는 사라집니다. 과거 출처별 예약 RPC를 호출하지 않으며 반복 실행용으로 사용하지 않습니다.

**정책브리핑 원문 점검**은 아래 두 방식 중 하나로 실행합니다. 공개 사이트에 접속하지만 별도 키나 환경 파일이 필요 없고, 기사 원문을 파일·DB·로그에 남기거나 모델로 보내지 않습니다.

```bash
npm run source:policy
npm run source:policy -- 148977382 148977471 148977804 148977806
```

- 인수가 없으면 정책뉴스 목록 최대 7페이지에서 오늘을 제외한 최근 7개 KST 날짜의 제목·기관·발행일·주소를 확인합니다. 점검용 주제어에 맞는 고유 기사 최대 5건을 요청합니다. 두 번째 방식은 9자리 기사 번호 최대 5개를 지정해 목록을 건너뜁니다. 두 방식 모두 7일 밖의 본문은 입력 검사에서 제외합니다. 이 표본 추출은 AI 편집자의 순위 결정과 무관합니다.
- [수집기](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/src/pipeline/collectors/korea-policy-news.ts)는 고정 주소만 사용하고 robots 규칙, 건별 공공누리 제1유형 로고·텍스트 조건과 발행 정보를 확인합니다. 다른 권리 표시가 없는지 먼저 보고, 실제 사진에 딸린 설명만 빼고 본문과 하단의 이용 제한을 검사합니다. 사진·캡션·연락처 문단·첨부는 쓰지 않습니다. 요청 간 최소 1초, 페이지당 15초, 500,000바이트, 본문 1,000~18,000자, 보존 상한 1일이며 실제로는 메모리에서만 처리합니다.
- `retrieved`는 추출 성공, `inputChecksPassed`는 중복 본문을 제외하고 실제 프롬프트 형식과 개인정보 검사를 통과한 수입니다. 요청이 없으면 `retrievalRate`는 `null`입니다. 목록·원문 수집 실패나 잘못된 인수는 종료 코드 1이며 개별 입력 차단은 결과에만 표시합니다. 한 출처 점검으로 독립성이나 발행 가능 여부를 판정하지 않습니다.

외부 뉴스·모델·DB·게시 서비스를 호출하지 않고 일일 실행 저널과 단계 순서를 검증하려면 다음 명령을 사용합니다.

```bash
npm run daily:dry-run
```

이 dry-run은 `collect → normalize → deduplicate → score → retrieve → generate → validate`를 결정론적 가짜 단계로 실행합니다. 실제 뉴스 수집, 모델 호출, 외부 쓰기와 게시를 모두 `false`로 출력하며 프로세스가 끝나면 메모리 저널도 사라집니다.

실제 Supabase와 공식 RSS의 `collect → score`만 검증하는 `npm run supabase:dry-run`도 제공합니다. 이 명령은 모델·publisher·receipt를 구성하지 않지만, KST 당일 실행 슬롯과 006 출처 호출 간격을 실제로 소비하므로 preview 프로젝트에서 날짜 확인값을 지정한 일회성 검사에만 사용합니다. 연결된 운영 프로젝트에서는 `ALLOW_PRODUCTION_SUPABASE_DRY_RUN=true`까지 명시하지 않으면 수집 전에 중단합니다. 운영 프로젝트의 오늘 슬롯은 아래 개발용 전체 발행 검증이 이미 사용했으므로 이번에는 외부 dry-run을 실행하지 않고 fake 통합 회귀와 실제 전체 계보 발행으로 검증했습니다.

실제 공식 RSS를 읽어 메모리에서 수집·선정까지 KST 일일 실행으로 조립하려면 다음 명령을 사용합니다.

```bash
npm run daily:memory
```

이 명령은 네트워크로 등록된 공식 RSS를 한 번 읽지만 기사 제목·본문·근거 passage를 로그에 출력하지 않습니다. 운영 수집·평가는 같은 날 다시 실행할 수 있으며, 중복 게시만 KST 발행일 고유 제약으로 차단합니다. 서로 다른 출처가 같은 주제를 직접 뒷받침하지 못하면 생성·게시 없이 보류하고 공개 DB에는 쓰지 않습니다.

새 Supabase 프로젝트에서 공개 조회와 영속 자동화를 켜려면 `supabase/migrations`의 001~011을 번호 순서대로 적용한 뒤 다음 값을 `.env.local`에 설정합니다. 현재 연결된 기존 프로젝트에는 001~011이 적용돼 있습니다. 실제 키는 커밋하거나 `NEXT_PUBLIC_` 접두사로 노출하지 않습니다.

```bash
DATASTORE_PROVIDER=supabase
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
```

공개 갤러리 조회에는 publishable key만 사용합니다. 일일 실행·artifact·발행 RPC를 실제 연결할 때만 서버 환경에 `SUPABASE_SECRET_KEY`를 별도로 설정하며, 이 값은 브라우저 코드와 클라이언트 응답에 포함하면 안 됩니다. 현재 마이그레이션은 빈 공개 투영을 만들 뿐 샘플 기사나 기존 데이터를 넣지 않습니다.

검증 명령은 다음과 같습니다.

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## 개발 계획

> 초기 계획과 마일스톤 기록입니다. 지금의 우선순위는 [앞으로 할 일](#앞으로-할-일)에 정리했습니다.

### M0 — 프로젝트 기반과 계약

- Next.js·TypeScript 프로젝트와 테스트 도구 초기화
- 안정 버전 고정 및 환경 변수 검증 골격 구성
- 공용 TypeScript 타입과 런타임 스키마 정의
- KST 날짜, 상태 전이, 오류 코드와 출처 독립성 계약 확정
- 계약을 통과하는 고정 픽스처 작성

완료 조건: 빌드·린트·타입 검사·테스트가 실행되고 세 영역이 같은 픽스처로 독립 개발할 수 있습니다.

상태: **완료**. 기반 설정, 환경 변수 검증, 공용 런타임 계약, 결정론적 픽스처와 회귀 테스트를 구현했습니다.

### M1 — DB에서 갤러리까지 수직 절편

- Firestore 문서 스키마 버전, 브라우저 전면 차단 규칙과 복합 인덱스
- `published` 전용 읽기 저장소와 12건 커서 조회
- 픽스처 게시물을 사용하는 갤러리·상세·404·빈 상태
- 불변 ID 기반 추상 비주얼과 반응형 1·2·3열 화면

완료 조건: 초안은 노출되지 않고 목록·상세가 같은 활성 리비전을 보여주며 모바일과 키보드로 이용할 수 있습니다.

상태: **코드 완료, Firebase 작업 보류**. 메모리·Firestore 저장소 전환, published-only 조회, 활성 리비전 검증, 멱등 Emulator 전용 시드, 규칙·인덱스와 갤러리·상세 수직 절편을 구현했습니다. 현재 기본값은 `memory`이며 실제 Firebase 프로젝트/ADC 연결과 Emulator 통합 검증은 사용자가 다시 진행하기로 할 때 수행합니다.

### M2 — 실제 뉴스 수집과 근거화

- 이용 조건을 확인한 RSS·공식 API 중심 소스 2~4개 연결
- 소스 등록부, 호출 제한, 장애 격리와 수집 기록 구현
- URL 정규화, 기사 지문, 전재·원출처 계열과 중복 판정
- 허용된 짧은 passage 단위 `EvidenceItem` 생성

완료 조건: 같은 입력을 반복 수집해도 기사 수가 증가하지 않고 출처 독립성 판정 이유를 추적할 수 있습니다.

상태: **1차 수직 절편 완료**. 과학기술정보통신부의 공식 보도자료 RSS 한 곳을 실제 연결하고, 네트워크 안전 검사부터 후보 점수까지 Firebase 없이 실행합니다. 이용 허락이 확인된 독립 교육 보도 출처가 아직 없으므로 실제 자동 게시에는 사용할 수 없습니다.

#### 현재 수집원과 이용 정책

- 국내 RSS는 과학기술정보통신부, 한국교육개발원, KISA 보도자료, 보건복지부, KISA 보호나라, 한국콘텐츠진흥원, 뉴시스, AI타임스, 인공지능신문 9개입니다. KISA 보도자료와 뉴시스는 `discovery_only`입니다. RSS의 짧은 설명이 근거 후보로 남아도 승인된 독립 원문 없이 모델에 전달하지 않습니다.
- 과학기술정보통신부 공식 보도자료 RSS `https://www.msit.go.kr/user/rss/rss.do?bbsSeqNo=94`는 한 번에 최대 50건, 15초 제한, 1.5MB 응답 상한입니다. 2026-08-13 실제 1회 측정에서 첫 바이트 6.824초, 전체 9.828초, 700,119바이트로 확인돼 기존 10초 제한을 유한하게 조정했습니다. DNS·응답 시작·본문 읽기 timeout을 구분하고 멈춘 본문 reader를 직접 취소합니다. 과거 24시간 예약 정책은 현재 운영 수집 경로에서 사용하지 않습니다.
- EU 집행위원회 디지털전략 RSS `https://digital-strategy.ec.europa.eu/en/rss.xml`은 과거 검증 이력으로만 남기며 현재 국내 기사 중심 운영 근거에서는 제외합니다. 당시에는 CC BY 4.0 재사용 조건과 `robots.txt`를 확인했고 최대 25건, 15초, 500KB 상한을 적용했습니다.
- 2026-08-13 Supabase 012 정책을 적용하고 EC RSS를 서버 예약 뒤 실제 1회 수집해 10건·오류 0을 확인했습니다. 기사 내용은 로그에 남기지 않았고 Gemini·발행 호출은 각각 0회였습니다. 즉시 재예약은 `TOO_SOON`으로 차단됐습니다.
- 피드의 `title`, `link`, `pubDate`, 짧은 `description`만 읽습니다. 실제 피드의 매우 긴 `content:encoded`, HWP 변환 JSON, 이미지, 첨부파일과 상세 `/bbs` 본문은 저장하거나 추가 크롤링하지 않습니다.
- 날짜만 제공하는 `YYYY.MM.DD` 값은 KST 자정 시각으로 변환하고 `publishedAtPrecision: "date"`로 원래 정밀도를 보존합니다.
- 2026-08-13 재조사에서 교육플러스 전체 RSS와 AI타임스 교육 RSS가 정상 응답했지만 각각 `All rights reserved`·무단전재 금지 또는 사전승낙 없는 복제·전송 금지 조건이라 `needs_review`로 유지했습니다. 에듀프레스는 GPTBot 전면 차단과 `All rights reserved`를 확인해 초기 제외했습니다. 공개 RSS와 robots 허용은 AI 재가공 라이선스가 아니므로 세 매체 모두 서면허락 전 운영 등록부·LLM 입력·공개 재가공에 넣지 않습니다.
- 언론사의 RSS 노출이나 네이버 검색 결과만으로 독립 보도나 전문 이용 허가를 판단하지 않습니다. 네이버 매체는 `supporting / discovery_only / unknown`이며, 과거 `naver-summary-*` 근거는 생성에서 제외합니다.
- 정책브리핑 RSS는 2026년 7월 1일 공식 중단됐고, 교육부와 KERIS는 검증 가능한 공개 RSS/API를 찾지 못해 HTML 크롤링으로 우회하지 않았습니다.
- 과기정통부 공공데이터 OpenAPI는 무료·자동 승인 후보지만 키가 필요하므로 현재 연결하지 않았습니다. 추후 사용하면 RSS와 같은 기관으로 묶어 독립 출처 두 개로 계산하지 않습니다.
- 공식 발표 한 건은 발표일·대상 같은 직접 사실의 후보일 뿐, 효과·현장 반응·안전성·전망을 단독으로 뒷받침하지 않습니다. 독립 출처가 없으면 게시를 보류합니다.

구현된 안전 경계는 HTTPS와 자격 증명 없는 URL, DNS의 IPv4·IPv6 로컬·사설·예약 대역 차단, 같은 origin으로 제한된 리다이렉트와 홉별 재검증, 응답 형식·크기·시간 제한, DTD·외부 엔티티 거부, 항목별 오류 격리입니다. 수집기가 예외를 던지거나 잘못된 source 결과를 반환해도 해당 출처의 실패로 바꾸고 다른 출처 처리를 계속합니다. DNS 검사와 실제 연결 사이의 재해석 가능성은 남아 있어 운영 전에는 주소 고정 전송 계층으로 한 번 더 강화합니다.

과거 Supabase `006`·`012`·`020`·`021`·`023` migration이 만든 출처 예약 테이블은 이력 보존을 위해 남아 있지만 운영 파이프라인과 메모리 CLI는 더 이상 이를 호출하지 않습니다. 수집·평가는 같은 날짜에도 다시 실행할 수 있고, 수집 실패가 호출 제한 시간을 소비하지 않습니다. 게시 단계만 `publication_date_kst` 고유 제약과 발행 트랜잭션으로 하루 한 건을 보장합니다. 보도자료 재작성본을 독립 출처로 잘못 세지 않도록 네이버 매체 도메인만으로 독립 보도라고 추정하지 않으며 모든 검색 매체를 `supporting`으로 둡니다.

### M3 — 선정·작성·품질 게이트

- 결정론적 100점 후보 평가와 과거 전체 게시물 중복 검색
- claim·evidence 구조화 글 생성과 리비전 이력
- 형식·근거·출처 독립성·중복·표현·의미 품질 검사
- 모델 호출·토큰·비용 한도와 실패 후 제한 수정

완료 조건: 근거 없는 주장, 중복 주제, 출처 부족, 비용 초과와 품질 실패 결과가 공개되지 않습니다.

상태: **운영 Gemini 경계와 Supabase 호출 장부 연결 완료**. 두 물리 모델 route를 각각 호출 전 007 예약·호출 후 audit finalize로 감싼 뒤에만 fallback하며, 구조화 생성과 별도 의미 평가도 동일 예산에 포함합니다. 실제 운영 호출은 환경 opt-in과 독립 근거가 모두 충족될 때만 시작됩니다. 과거 게시 제목·기사 지문은 010 RPC에서 최대 365건을 읽고 조회 실패를 빈 이력으로 대체하지 않습니다.

### M4 — 멱등 일일 자동화

- 순수 TypeScript 일일 실행 함수와 외부 쓰기 없는 dry-run CLI
- 저장소 중립 임대·저널 계약, 단계 입출력 지문, 재시도와 실패 지점 재개
- 원자적 발행 상태 전이와 별도 캐시 무효화 단계
- 보류·장애·비용 한도 알림과 수동 재실행

완료 조건: 같은 날짜의 동시·중복 실행에서도 최대 한 건만 발행되고 중단 지점부터 안전하게 복구합니다.

상태: **DB 독립 골격과 메모리 수직 절편 완료, Supabase 영속 경계 구현**. KST 실행일, 메모리 임대·fencing token·revision CAS, 불변 시도 저널, 단계 지문 재사용, 제한 재시도·중단·예산 차단, 발행 모호성·캐시 경고 보존을 구현했습니다. M2 수집·선정과 M3 복합 생성·품질을 메모리 artifact로 연결했고, Supabase에는 서버 시각·행 잠금·fence·revision CAS 기반 일일 실행 RPC와 서버 쓰기 어댑터를 추가했습니다. 실제 공급자·독립 출처, Cron, 알림과 실행 단계의 Supabase 조립은 아직 남았습니다.

### M5 — 운영 검증과 승인 배포

- 전체 린트·타입·단위·통합·UI·접근성·빌드 검증
- 운영 Supabase RLS·권한, 백업·복구, secret key와 비용 한도 설정
- 프리뷰에서 예약 실행, 중복 호출, 발행 보류, 캐시 실패 시험
- 사용자 승인 후 프로덕션 배포 및 다음 KST 예약 결과 확인

완료 조건: 사람의 일일 개입 없이 실행되고 실패 시 미완성 글을 공개하지 않으며 운영자가 원인을 확인할 수 있습니다.

### M6 — 기존 Supabase 프로젝트 연결

- `news_clipping_private` 전용 schema와 `public.published_posts` 공개 투영 migration
- publishable key 기반 published-only 목록·상세 Data API 저장소
- server-only secret key 기반 일일 실행 RPC 저장소
- 서버 시각 lease·fence·revision CAS와 원자 `publish_post` 함수
- RLS·GRANT로 브라우저 private 접근과 공개 쓰기 차단

완료 조건: 기존 프로젝트의 다른 테이블을 변경하지 않고 새 schema를 적용하며, 익명 사용자는 발행된 공개 투영만 읽고 자동화 쓰기는 서버 전용 RPC로만 수행합니다.

상태: **코드·001~008 migration 적용과 공개·서버 권한 smoke test 완료**. URL, publishable key와 server secret key는 Git에서 제외된 로컬 환경에만 설정했습니다. 공개 투영 조회, private 접근 차단, 서버 전용 RPC 허용과 publishable key 거부를 원격에서 확인했습니다. 공개 데이터는 아직 0건이며 운영 stage factory가 미연결이라 자동화 쓰기와 발행은 실행되지 않습니다.

### M7 — Supabase 영속 자동화 경계

- lease token·fence·journal revision을 단계 실행에서 서버 쓰기 어댑터까지 전달
- 수집 domain rows와 collect artifact, 선정 rows와 score artifact의 원자 저장 RPC
- generate·validate artifact의 계보·설정 지문·put-once 영속 workspace
- 검증 통과 generation에서 공개 게시물로 가는 결정론적 publication mapping과 원자 발행 어댑터
- private schema 직접 Data API 접근 금지, service-role 전용 `SECURITY DEFINER` RPC

완료 조건: 중단·재개와 stale worker 상황에서도 domain 데이터, artifact, 품질 결과와 발행물이 갈라지지 않고 서버 전용 권한으로만 저장됩니다.

상태: **어댑터·forward migration·원격 적용 완료, 운영 실행 조립 보류**. 002~005는 통합 compile+rollback 뒤 순차 적용했고 006~008도 개별 원격 검증 후 적용했습니다. collect·score·generate·validate·publish의 서버 전용 저장 경계, 모델 호출 전 예산 예약·fence 장부와 발행 응답 유실 조정 RPC가 준비됐습니다. 남은 핵심은 이 저장소들을 실제 일일 실행 stage factory에 조립하고, 실제 모델·발행은 그 통합 테스트를 통과한 뒤에만 활성화하는 것입니다.

### M10 — 모델 호출 장부와 발행 조정

- 007은 물리 모델 호출 전에 run·score evidence·lease·fence·revision과 일일 호출·토큰·비용 상한을 원자 예약합니다. fresh `prepared` 영수증만 실제 호출을 허용하고 `reserved`는 중복 호출 없이 보류합니다.
- 모델 응답의 audit는 예약 범위 안에서만 finalize되며, generate artifact의 audit·usage 합계와 관계형 `model_calls`가 정확히 일치해야 합니다. 사용량은 모델 호출 수·입력 토큰·출력 토큰·추정 비용 모두 exact equality를 요구합니다.
- 008은 발행 RPC 응답 유실 시 같은 run·revision·validation artifact의 공개 결과를 읽어 commit 여부를 조정합니다. 발행 자체 자동 재호출은 계속 금지합니다.
- 두 RPC는 Secret Key에서만 접근 가능하고 publishable key에서는 차단됩니다. 007 원격 빈 조회는 `null`, publishable 호출은 HTTP 401을 확인했습니다.

상태: **migration·저장소·서버 설정 factory·원격 권한 검증 완료, 일일 stage 조립 보류**. 모델 호출 성공 후 audit finalize와 generation artifact 저장 사이에 프로세스가 종료되면 중복 호출은 막지만 생성 결과 본문은 복원하지 못해 그날 실행을 안전 보류합니다. 자동 복원보다 중복 모델 호출 금지를 우선한 현재 정책입니다.

### M11 — 운영 파이프라인 안전 조립

- `createSupabasePipelineArtifactDescriptor()`가 collect·score domain RPC와 generate·validate workspace RPC에 공통으로 쓰는 payload·설정·부모 계보 지문과 출력 참조를 결정론적으로 생성합니다.
- 운영 stage는 `putArtifactWithAuthority()`로 runner가 running checkpoint 뒤 제공한 runDate·runId·lease token·fence·journal revision·stage를 직접 전달합니다. 공유 mutable closure 없이 runId·stage 불일치를 RPC 전에 차단합니다.
- 생성 공급자와 의미 평가기는 fallback의 각 물리 route 안쪽에서 007 장부 wrapper를 사용합니다. fresh `prepared`만 호출하고 `reserved`는 재호출하지 않으며, finalize 응답 유실은 exact audit 조회로만 조정합니다. 예약 출력 토큰은 실제 요청 상한 이상이어야 하고 의미 평가 비용이 미확정이면 차단합니다.
- `createSupabasePublicationStages()`는 검증된 generation과 score evidence를 결정론적 공개 게시물로 변환해 validation artifact를 저장하고, `publish_post`를 한 번만 호출합니다. ID·slug·revision·placeholder 시각은 runDate·runId·generation reference에서 결정합니다.
- publish 응답 유실과 lease 회수는 008의 exact run·revision·validation receipt가 실제 공개 행을 증명할 때만 성공으로 복구합니다. receipt가 없거나 충돌·조회 실패면 publish를 다시 호출하지 않고 차단합니다.
- runner는 `reconcileInterrupted`를 시간 제한·런타임 스키마·출력 검증 안에서 호출합니다. receipt 성공 뒤 checkpoint 응답이 유실돼도 다음 lease가 receipt를 다시 확인하며 publish mutation은 반복하지 않습니다.

상태: **모델 장부 브리지와 validate→publish 수직 절편 완료, collect→score 운영 factory 보류**. 현재 통합 테스트는 fake generation·저장소·publisher만 사용하며 실제 RSS, Gemini, Supabase 원격 쓰기나 공개 발행을 호출하지 않습니다. collect 단계의 인메모리 article upsert와 003 원자 저장 책임을 분리하고, collect·score RPC 응답 유실 시 exact artifact 조정을 추가한 뒤 전체 운영 factory를 완성합니다.

### M12 — Supabase 전체 실행 factory

- `createSupabaseDailyStages()`와 `runSupabaseDailyPipeline()`이 `collect → score → generate → validate → publish`를 하나의 순서 계약으로 조립합니다. 구성된 Supabase client, 환경 변수, 실제 RSS 수집기나 Gemini factory를 스스로 import하지 않고 외부에서 명시적으로 주입된 구현만 사용합니다.
- collect는 호출 간격 예약 없이 활성 수집원을 직접 호출하고, 부작용 없는 capture repository로 M2 결과를 만든 뒤 source·article·evidence·collect artifact를 003 RPC 하나로 저장합니다. score는 eligible/none 결과와 topic 계보를 003에 원자 저장합니다.
- `getExactArtifactForStage()`는 run·stage·kind·output reference·payload/configuration fingerprint·부모 계보·canonical payload가 모두 같은 산출물만 응답 유실 후 성공으로 조정합니다. commit 여부가 여전히 불분명하면 실행을 terminal로 닫지 않고 lease 회수에 넘기며, 같은 쓰기를 즉시 반복하지 않습니다.
- generation은 초안·수정·의미 평가의 각 물리 route를 007 장부 안쪽에서만 실행하고, model·prompt·reservation policy 버전을 설정 지문에 결속합니다. 사용량은 generate artifact에서 한 번만 일일 journal에 합산됩니다.
- 009 forward migration은 미완료 model intent는 예약 상한, 완료 intent는 감사 기록의 실제 token·cost로 합산합니다. 그래서 첫 호출의 미사용 예약량을 다음 의미 평가가 안전하게 사용하면서도 호출 전 hard cap은 유지합니다. null/unpriced·비정상 audit는 계속 fail-closed입니다.
- 정상 쓰기나 exact 조정 직후의 검증 결과는 같은 factory 실행 안에서만 재사용합니다. 따라서 바로 뒤의 두 번째 일시 조회 장애가 성공한 실행을 실패로 바꾸지 않고, 별도 프로세스의 재개는 다시 durable artifact/receipt를 조회합니다.

상태: **5단계 운영 factory 구현, 009~011 적용 및 실제 DB 발행 검증 완료**. `dry_run`은 collect·score 뒤 종료해 모델·publisher를 구성하지 않고, `live`는 모든 물리 Gemini route를 장부 안쪽에서만 실행합니다. 고정 개발 근거와 fake 물리 모델을 사용하되 실제 003→007→002→`publish_post`→008 Supabase 경계를 통과한 테스트 게시물 1건을 발행했고 공개 Data API와 갤러리·상세에서 노출을 확인했습니다. 이 시험은 실제 RSS·Gemini를 호출하지 않았습니다.

### M13 — 운영 연결과 배포 준비

- 서버 전용 운영 조립은 공개 이력 조회 실패를 fail-closed하고, 허용된 RSS 등록부·Gemini raw route·모델 예산·원자 발행·영수증 복구를 연결합니다. 출처별 호출 간격 예약은 사용하지 않습니다.
- Cron은 인증 뒤에만 DB·모델 코드를 읽으며 서버 KST 날짜만 사용합니다. 개발본의 모델 요청 제한은 60초이며 실행·임대의 남은 시간이 우선합니다. 전체 실행 240초·함수 300초와 호출·비용 한도는 유지하며, 기본 임대는 241초입니다. 요청 제한이 생성 설정 지문에 포함되므로 운영 전환 전 30초 설정으로 남아 있는 미종료 실행과 발행 응답 유실 건을 기존 버전에서 먼저 확인·복구합니다.
- Vercel Cron 설정은 매일 UTC 00:00, 한국시간 09:00에 `/api/cron/daily`을 호출합니다. 실패·차단은 HTTP 500, busy·기존 종료 실행은 멱등 결과로 응답하며 응답과 로그에 secret·기사 본문을 포함하지 않습니다.
- 실제 공개 테스트는 `ALLOW_TEST_PUBLICATION=true`와 당일 KST `TEST_PUBLICATION_CONFIRM_DATE`가 모두 일치하고 대상 프로젝트가 고정된 경우에만 시작됩니다. 가짜 출처는 `.invalid`, 모델 비용은 숫자 0으로 기록하며 실제 Gemini·RSS 호출은 없습니다.
- 실제 Supabase+RSS dry-run은 별도 CLI로 모델·publisher를 구조적으로 구성하지 않으며, 운영 프로젝트에서는 별도 production 확인값까지 요구합니다. dry-run은 게시하지 않지만 영속 실행·수집 자료는 남기므로 운영 프로젝트가 아닌 preview 프로젝트에서 사용합니다.
- 2026-08-13 테스트 게시물 `[개발용 테스트] 초등 AI 수업 확인` 1건을 정상 계보로 발행했고 공개 읽기와 로컬 홈·상세에서 확인했습니다. 이 글은 실제 뉴스가 아니며 해당 날짜의 한 건 슬롯을 사용했습니다.

상태: **코드·DB·테스트 발행·Vercel Production·Cron·자동 게시 활성화 완료**. 해외 기사는 운영 근거에서 제외했고, 이용 조건이 확인되지 않은 국내 언론은 발견 정보만 사용합니다. 같은 사건을 직접 뒷받침하는 허용 근거가 부족하면 안전 보류됩니다. Production은 `https://schoolnews-neon.vercel.app`이며 Cron은 매일 UTC 00:00(KST 09:00)에 실행됩니다.

### M15 — 8월 기록 백필과 갤러리 리디자인

- 사용자가 명시적으로 승인한 2026년 8월 1~12일 기록만 처리하는 `publish_backfill_post` RPC를 추가했습니다. 일반 `publish_post`의 당일 KST 계약은 바꾸지 않았고, 새 RPC는 정확한 날짜 범위·과거 날짜·활성 lease·fence·journal revision·검증 publication artifact·근거 계보를 모두 확인한 뒤에만 공개합니다.
- 공개 화면의 `publishedAt` 계약과 KST 날짜 일치를 유지하기 위해 백필 게시 시각은 각 기록일 오전 7시로 고정합니다. 실제 원격 적용·리비전 생성 시각은 별도 감사 시각으로 남습니다. 화면 날짜는 원문 기사 발행일이 아니라 이 서비스의 기록일이며, 각 출처의 실제 발행일은 상세의 참고 출처에 따로 표시됩니다.
- 12개 기록은 교육부, UNESCO, UNICEF, OECD, World Bank, 유럽연합 집행위원회, 영국·미국 교육 당국과 공개 학술 메타데이터에서 확인한 사실만 짧게 재구성했습니다. 원문 문장·사진·표를 복제하지 않고 날짜마다 공식 또는 1차 자료와 독립 기관·연구 자료를 하나씩 연결했습니다.
- 백필 실행기는 대상 프로젝트 ID와 두 개의 명시적 확인 환경값이 없으면 시작하지 않습니다. 실제 Gemini 대신 운영자가 검토한 결정론적 콘텐츠를 사용하지만, 수집·선정·모델 호출 감사·구조 및 의미 품질·publication artifact·원자 발행의 기존 전체 계보는 그대로 통과합니다.
- 실행 전 Data API의 OpenAPI 계약에서 전용 RPC 적용 여부를 읽기 전용으로 확인하고, 8월 1~12일에 기존 공개 게시물이 하나라도 있으면 어떤 백필 쓰기도 시작하지 않습니다. 발행·노출 확인 후 `202608130014_remove_august_backfill_publish.sql`로 한시적 RPC만 제거하며 기존 게시물과 일반 자동 게시 함수는 유지합니다.
- 갤러리와 상세 화면은 `codex-resets.com`의 스티커 시트 네오브루탈리즘을 참고해 따뜻한 크림 종이 배경, 굵은 잉크 외곽선, 단단한 오프셋 그림자, 오렌지·노랑·분홍·하늘색 포인트와 눌리는 카드 움직임으로 재해석했습니다. 사이트의 한국어 가독성, 1·2·3열 갤러리, 키보드 포커스와 외부 이미지 없는 결정론적 패턴은 유지합니다.

상태: **코드·콘텐츠·정적 안전 검사 완료, 운영 적용과 12건 공개 검증 진행 중**.

## 개발 역할

프로젝트의 개발·디자인 관점은 다음 다섯 프로필로 나뉩니다.

- [김도윤 — 백엔드·데이터 아키텍트](coder/01_김도윤_백엔드_아키텍트.md)
- [박서연 — AI·콘텐츠 파이프라인 엔지니어](coder/02_박서연_AI_콘텐츠_엔지니어.md)
- [이현우 — 프런트엔드·제품 엔지니어](coder/03_이현우_프런트엔드_엔지니어.md)
- [최민재 — 플랫폼·신뢰성 엔지니어](coder/04_최민재_플랫폼_신뢰성_엔지니어.md)
- [윤서진 — UI·브랜드 디자이너](coder/05_윤서진_UI_브랜드_디자이너.md)

공통 구현 규칙과 작업 방식은 [`AGENTS.md`](AGENTS.md)를 따릅니다.

### 개발 과제와 문서 관리

개발할 일과 선행 작업은 [GitHub Issues](https://github.com/moodoocoding/schoolnews/issues)에서 관리하고, 완료한 변경의 이유와 검증 결과는 이 작업일지에 기록합니다. 외부 PR은 요청으로 자동 분류하지 않습니다.

- [이슈 관리](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/agents/issue-tracker.md): 과제 등록·조회·종료와 하위 이슈 및 선행 작업 연결
- [분류 라벨](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/agents/triage-labels.md): 검토 필요, 정보 요청, 에이전트 작업, 사람의 작업, 미처리 결정의 다섯 가지 상태
- [도메인 문서](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/agents/domain.md): [공통 용어집](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/GLOSSARY.md), [사건 근거와 배경 자료 구분](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/adr/0001-separate-event-evidence-and-context.md), [발견 기록과 원문 확보 분리](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/adr/0002-discover-daily-fetch-on-demand.md), [사건 검증과 편집 점수 분리](https://github.com/moodoocoding/schoolnews/blob/abf2c8eac822ec13f39182f96a133c745e864fb1/docs/adr/0003-separate-evidence-from-editorial-ranking.md)

## 토론 결과와 문서 기록 책임

2026-08-12에 네 프로필이 독립 제안과 교차 검토를 진행했습니다.

- 김도윤은 수집 정책, 데이터 모델, 출처 독립성, 중복 방지와 멱등 실행을 설계했습니다.
- 박서연은 결정론적 후보 선정, claim·evidence 연결, LLM 역할 제한과 품질 게이트를 설계했습니다.
- 이현우는 12건·최대 3열 갤러리, 절제된 각주, 추상 비주얼과 공개 조회 계약을 설계했습니다.
- 최민재는 발행·캐시 분리, 비용·재시도 한도, 통합 게이트와 단계별 개발 계획을 확정했습니다.
- 윤서진은 M15 운영 화면의 브랜드 적합성·시각 위계·카드 리듬을 검토하고, 모바일 비주얼을 16:9로 조정해 최신 글의 제목과 요약이 더 빨리 보이도록 확정했습니다.

[README.md](README.md)는 독자를 위한 서비스 안내입니다. 개발·운영 변경은 최민재 역할의 루트 에이전트가 이 파일의 [현재 상태](#현재-상태)와 [변경 기록](#변경-기록)에 반영합니다. 서브 에이전트는 보고서에 `worklog 반영 항목`을 포함합니다. Git은 파일 차이를, 작업일지는 판단 근거·검증 결과·남은 과제를 보존합니다.
