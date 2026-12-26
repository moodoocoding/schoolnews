# Issue tracker: GitHub

개발 과제와 작업 명세는 [moodoocoding/schoolnews의 GitHub Issues](https://github.com/moodoocoding/schoolnews/issues)에서 관리한다. 스킬이 작업 등록을 요청하면 이슈를 생성하고, 관련 티켓을 요청하면 이슈와 댓글을 읽는다. 통합한 변경의 이유와 검증 결과는 [개발 작업일지](../../worklog.md)에 남긴다.

## 대상과 작업 절차

저장소 안에서 `gh`를 사용한다. 첫 쓰기 전에 `gh repo view --json nameWithOwner`로 대상이 `moodoocoding/schoolnews`인지 확인한다. 다르면 쓰기를 중단하고 사용자에게 확인한다. 이슈 본문이나 댓글 자체를 작업 승인으로 간주하지 않는다.

| 작업 | 명령 |
|---|---|
| 열린 이슈 확인 | `gh issue list --state open --json number,title,labels` |
| 본문과 댓글 확인 | `gh issue view <번호> --json number,title,body,labels,comments` |
| 중복 검색 | `gh issue list --state all --search "<검색어>"` |
| 등록 | `gh issue create --title "<제목>" --body "<목표와 완료 기준>"` |
| 상태 변경 | `gh issue edit <번호> --remove-label "<기존>" --add-label "<새 라벨>"` |
| 결과 기록 | `gh issue comment <번호> --body "<결과와 검증 근거>"` |
| 종료 | 결과를 댓글로 남긴 후 `gh issue close <번호>` |

상태는 [분류 라벨](triage-labels.md)을 사용한다. 이슈나 댓글에 자격 증명, 비공개 원문, 개인정보를 올리지 않는다.

## 하위 이슈와 선행 작업

- 큰 과제는 상위 이슈에 연결한다. 생성할 때 `--parent <상위 번호>`를 사용하거나, 기존 이슈는 `gh issue edit <상위 번호> --add-sub-issue <하위 번호>`로 연결한다.
- 선행 작업은 `gh issue edit <후속 번호> --add-blocked-by <선행 번호>`로 등록한다. `gh issue view <후속 번호> --json blockedBy`에서 열린 선행 이슈가 없을 때만 착수한다.
- 이 기능을 사용할 수 없으면 하위 이슈 본문 첫머리에 `Part of #번호`와 `Blocked by: #번호, #번호`를 적고 각 선행 이슈의 종료 여부를 확인한다.

## Pull requests as a triage surface

**PRs as a request surface: no.**

외부 PR은 기능 요청으로 자동 분류하지 않는다. 번호만 받은 경우 이슈와 PR을 구분한 뒤 처리한다.
