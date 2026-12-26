import Link from "next/link";
import type { ReactNode } from "react";

import { ReadingArrow } from "./reading-arrow";
import styles from "@/styles/gallery.module.css";

const wordmark = (
  <><span className={styles.initials}>AI</span> 교육<span className={styles.comma}>,</span> 오늘</>
);

type JournalPageProps = {
  view: "home" | "archive" | "article" | "archiveArticle" | "notFound";
  children: ReactNode;
};

export function JournalPage({ view, children }: JournalPageProps) {
  const isHome = view === "home";
  const isIndex = isHome || view === "archive";
  const isArchivedArticle = view === "archiveArticle";
  return (
    <div className={styles.pageShell}>
      <header className={isIndex ? styles.masthead : styles.readingHeader}>
        {isHome ? (
          <h1 className={styles.siteTitle}>{wordmark}</h1>
        ) : (
          <Link className={styles.siteTitle} href="/">{wordmark}</Link>
        )}
        {isIndex ? (
          <>
            <p className={styles.tagline}>기술의 변화에서 교육의 질문을 찾습니다.</p>
            <nav aria-label="주요 탐색" className={styles.headerNavigation}>
              <Link href="/" aria-current={isHome ? "page" : undefined}>아티클</Link>
              <Link href="/archive" aria-current={!isHome ? "page" : undefined}>이전 기록</Link>
            </nav>
          </>
        ) : (
          <nav aria-label={isArchivedArticle ? "이전 기록 탐색" : "아티클 탐색"}>
            <Link className={styles.backLink} href={isArchivedArticle ? "/archive" : "/"}>
              <ReadingArrow direction="back" />
              {isArchivedArticle ? "이전 기록 목록" : "아티클 목록"}
            </Link>
          </nav>
        )}
      </header>
      <main id="main-content" tabIndex={-1}>{children}</main>
    </div>
  );
}
