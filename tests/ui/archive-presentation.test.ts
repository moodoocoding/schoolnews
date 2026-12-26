import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { PublishedPostArticle } from "../../src/components/published-post-article";
import { publishedPostDetailFixture as post } from "../fixtures/contracts";

vi.mock("@/styles/article.module.css", () => ({ default: {} }));
vi.mock("@/styles/gallery.module.css", () => ({ default: {} }));

const renderArticle = () =>
  renderToStaticMarkup(createElement(PublishedPostArticle, { post }));

const readSource = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8");

describe("아카이브 표현", () => {
  it("이전 발행본을 현재 글과 혼동하지 않게 설명한다", () => {
    const listPage = readSource("src/app/archive/page.tsx");
    const detailPage = readSource("src/app/archive/[slug]/page.tsx");

    expect(listPage).toContain("개편 전에 발행한 글을 그대로 보존했습니다");
    expect(listPage).toContain('role="list"');
    expect(detailPage).toContain("개편 전 발행본입니다");
    expect(detailPage).toContain("현재 편집 기준으로 다시 쓰지 않았습니다");
  });

  it("메인 헤더에 최소한의 이전 기록 동선을 제공한다", () => {
    const header = readSource("src/components/site-header.tsx");

    expect(header).toContain('aria-label="주요 탐색"');
    expect(header).toContain('href="/archive"');
    expect(header).toContain("이전 기록");
  });

  it("아카이브 카드는 날짜·제목·요약만 표시한다", () => {
    const card = readSource("src/components/archive-post-card.tsx");

    expect(card).toContain("formatPublicationDate");
    expect(card).toContain("post.title");
    expect(card).toContain("post.summary");
    expect(card).not.toContain("PatternVisual");
  });

  it("아티클과 이전 기록에서 같은 읽기 화면과 네 영역의 제목을 유지한다", () => {
    const article = renderArticle();
    expect(article).toContain('<ul role="list">');
    for (const route of ["news", "archive"]) {
      const page = readSource(`src/app/${route}/[slug]/page.tsx`);
      expect(page).toContain("<PublishedPostArticle post={post}");
    }
    for (const id of ["one-line-summary", "what-happened", "questions", "sources"]) {
      expect(article).toContain(`aria-labelledby="${id}"`);
      expect(article).toMatch(new RegExp(`<h2[^>]+id="${id}"`));
    }
  });

  it("상세 표제는 최신 여부를 추정하지 않고 실제 발행일과 아티클만 표시한다", () => {
    const article = renderArticle();
    expect(article).toContain('아티클</span><span aria-hidden="true">/</span>');
    expect(article).toContain('dateTime="2026-08-12" aria-label="2026년 8월 12일">2026.08.12</time>');
    expect(article).not.toContain("최신 글");
  });

  it("각주에서 원문으로 이동할 수 있고 새 창을 안내한다", () => {
    const article = renderArticle();
    for (const [index, source] of post.sources.entries()) {
      expect(article).toContain(`href="#source-${index + 1}"`);
      expect(article).toContain(`id="source-${index + 1}"`);
      expect(article).toContain(`href="${source.originalUrl}"`);
      expect(article).toContain(source.publisher);
    }
    expect(article).toContain('tabindex="-1"');
    expect(article).toContain("(새 창)");
    expect(article).toContain('rel="noopener noreferrer"');
  });
});
