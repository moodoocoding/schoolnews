import { describe, expect, it } from "vitest";

import {
  formatHeadline,
  formatPublicationDate,
  getCitationNumbers,
} from "../../src/components/presentation";

describe("UI presentation helpers", () => {
  it("제목에서 의존 명사만 다음 줄로 밀리지 않도록 띄어쓰기를 유지한다", () => {
    expect(formatHeadline("앱을 쓰는 데 필요한 것")).toBe("앱을 쓰는\u00a0데 필요한 것");
    expect(formatHeadline("멈출 수 있을까")).toBe("멈출\u00a0수 있을까");
    expect(formatHeadline("배우는 데이터와 수학")).toBe("배우는 데이터와 수학");
  });

  it("formats a KST publication day without shifting the date", () => {
    expect(formatPublicationDate("2026-08-02")).toBe("2026년 8월 2일");
    expect(formatPublicationDate("not-a-date")).toBe("not-a-date");
  });

  it("maps citations to source order, removes duplicates, and ignores unknown IDs", () => {
    expect(
      getCitationNumbers(
        ["source-b", "missing", "source-a", "source-b"],
        ["source-a", "source-b"],
      ),
    ).toEqual([1, 2]);
    expect(getCitationNumbers([], ["source-a"])).toEqual([]);
  });
});
