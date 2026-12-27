# Triage Labels

스킬이 분류 역할을 지정하면 아래 GitHub 라벨을 사용한다. 상태를 바꿀 때 기존 분류 라벨만 교체하고 `bug`, `documentation` 같은 유형 라벨은 유지한다.

| 스킬 역할 | GitHub 라벨 | 적용 기준 |
|---|---|---|
| `needs-triage` | `needs-triage` | 관리자가 요청의 내용과 처리 방향을 검토해야 한다. |
| `needs-info` | `needs-info` | 요청자의 추가 정보가 필요하다. |
| `ready-for-agent` | `ready-for-agent` | 요구사항과 완료 기준이 명확해 에이전트가 진행할 수 있다. |
| `ready-for-human` | `ready-for-human` | 사람이 직접 구현하거나 처리해야 한다. |
| `wontfix` | `wontfix` | 처리하지 않기로 결정했다. 사유를 댓글로 남긴다. |

담당 가능 상태와 선행 작업의 완료 여부는 별개다. 착수 전 [선행 작업](issue-tracker.md#하위-이슈와-선행-작업)을 확인한다. 라벨이 배포나 운영 데이터 변경 권한을 부여하지는 않는다.
