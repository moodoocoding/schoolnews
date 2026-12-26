import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import HomePage from "../../src/app/page";
import { JournalPage } from "../../src/components/site-header";
import { publishedPostDetailFixture as post } from "../fixtures/contracts";

const { list } = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/repositories/published-post.repository", () => ({
  listPublishedPosts: list,
  isUsingSamplePublishedPosts: () => false,
}));
vi.mock("@/styles/gallery.module.css", () => ({ default: {} }));
vi.mock("@/components/site-header", () => import("../../src/components/site-header"));
vi.mock("@/components/news-card", () => import("../../src/components/news-card"));
vi.mock("@/components/reading-arrow", () => import("../../src/components/reading-arrow"));
vi.mock("@/components/sample-content-notice", () => import("../../src/components/sample-content-notice"));

async function render(items: typeof post[], after?: string) {
  list.mockResolvedValueOnce({ items, nextCursor: null });
  return renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({ after }) }));
}

describe("텍스트 중심 첫 화면", () => {
  it("본문 바로가기는 제호와 메뉴를 건너뛰고 첫 글로 이어진다", async () => {
    const home = await render([post]);
    expect(home).toMatch(/<header[^>]*>.*주요 탐색.*<\/header><main[^>]*id="main-content"[^>]*tabindex="-1"/);
    expect(home.match(/<h1\b/g)).toHaveLength(1);
  });

  it.each([
    ["article", "/", "아티클 목록"],
    ["archiveArticle", "/archive", "이전 기록 목록"],
  ] as const)("상세(%s)에서는 해당 목록으로 돌아가는 길만 둔다", (view, path, label) => {
    const detail = renderToStaticMarkup(JournalPage({ view, children: "본문" }));
    expect(detail.match(/<nav\b/g)).toHaveLength(1);
    expect(detail).toContain(`href="${path}"`);
    expect(detail).toContain(label);
    expect(detail).not.toContain("주요 탐색");
    expect(detail).not.toContain("<h1");
  });

  it("최신 글만 있는 경우 빈 목록과 삽화를 만들지 않는다", async () => {
    const home = await render([post]);
    expect(home).toContain('aria-labelledby="cover-title cover-action"');
    expect(home).toContain("본문 읽기");
    expect(home).toMatch(/<svg aria-hidden="true" focusable="false"/);
    expect(home).toContain(post.title);
    expect(home).not.toMatch(/지난 글|<img|매일 한 편/);
  });

  it("표제는 한국 발행일을 옮기지 않고 월·일을 두 자리로 표기한다", async () => {
    const home = await render([{ ...post, publicationDateKst: "2026-01-02" }]);
    expect(home).toContain('최신 글</span><span aria-hidden="true">/</span>');
    expect(home).toContain('dateTime="2026-01-02" aria-label="2026년 1월 2일">2026.01.02</time>');
  });

  it("첫 페이지는 최신 글을 한 번만, 다음 페이지는 목록만 보여 준다", async () => {
    const older = { ...post, id: "older", title: "지난주 이야기", slug: "older" };
    const home = await render([post, older]);
    expect(home.split(`href="/news/${post.slug}"`)).toHaveLength(2);
    expect(home).toContain("지난 글");
    expect(home).toContain('<ol role="list">');
    expect(home).toContain("지난주 이야기");
    const page = await render([older], "next");
    expect(page).not.toContain("cover-title");
    expect(page).not.toContain("최신 글");
    expect(page).toContain("2026년 8월 12일");
    expect(page).not.toContain("2026.08.12");
    expect(page).toContain('href="/news/older"');
    expect(page).toContain("최신 아티클");
  });

  it("첫 발행 전과 잘못된 페이지 링크를 구별한다", async () => {
    expect(await render([])).toContain("아직 게시된 기록이 없어요");
    expect(await render([], "invalid")).toContain("최신 아티클 보기");
  });
});
