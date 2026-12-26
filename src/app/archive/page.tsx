import type { Metadata } from "next";
import Link from "next/link";

import { ArchivePostCard } from "@/components/archive-post-card";
import { JournalPage } from "@/components/site-header";
import { listArchivedPosts } from "@/repositories/archived-post.repository";
import archiveStyles from "@/styles/archive.module.css";
import galleryStyles from "@/styles/gallery.module.css";

export const metadata: Metadata = {
  title: "이전 기록",
  description: "개편 전에 발행한 AI·디지털 교육 기록을 보존한 아카이브입니다.",
};

type ArchivePageProps = {
  searchParams: Promise<{ after?: string | string[] }>;
};

export default async function ArchivePage({ searchParams }: ArchivePageProps) {
  const parameters = await searchParams;
  const requestedAfter =
    typeof parameters.after === "string" ? parameters.after : undefined;
  const page = await listArchivedPosts({ limit: 12, after: requestedAfter });
  const hasUnusableCursor = parameters.after !== undefined && page.items.length === 0;

  return (
    <JournalPage view="archive">
      <header className={archiveStyles.archiveIntro}>
        <h1>이전 기록</h1>
        <p>개편 전에 발행한 글을 그대로 보존했습니다. 지금의 편집 기준과 다를 수 있습니다.</p>
      </header>

      {page.items.length > 0 ? (
        <>
          <section aria-label="개편 전 발행 기록">
            <ol className={galleryStyles.storyList} role="list">
              {page.items.map((post) => (
                <li key={post.id}>
                  <ArchivePostCard post={post} />
                </li>
              ))}
            </ol>
          </section>

          {requestedAfter !== undefined || page.nextCursor ? (
            <nav aria-label="이전 기록 페이지" className={galleryStyles.pagination}>
              {requestedAfter !== undefined ? (
                <Link href="/archive">최신 기록 보기</Link>
              ) : null}
              {page.nextCursor ? (
                <Link
                  href={{ pathname: "/archive", query: { after: page.nextCursor } }}
                >
                  더 오래된 기록 보기
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      ) : (
        <section className={archiveStyles.emptyArchive}>
          <h2>
            {hasUnusableCursor
              ? "해당 기록을 찾을 수 없습니다"
              : "아직 보존된 기록이 없습니다"}
          </h2>
          {hasUnusableCursor ? (
            <Link href="/archive">이전 기록 목록으로</Link>
          ) : (
            <Link href="/">아티클 목록으로</Link>
          )}
        </section>
      )}
    </JournalPage>
  );
}
