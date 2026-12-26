import Link from "next/link";

import type { PublishedPostCard } from "@/contracts";
import styles from "@/styles/gallery.module.css";

import { EditionLabel } from "./edition-label";
import { ReadingArrow } from "./reading-arrow";
import { formatHeadline, formatPublicationDate } from "./presentation";

export function CoverStory({ post }: { post: PublishedPostCard }) {
  return (
    <article>
      <Link
        className={styles.cover}
        href={`/news/${post.slug}`}
        aria-labelledby="cover-title cover-action"
      >
        <EditionLabel label="최신 글" publicationDateKst={post.publicationDateKst} />
        <h2 id="cover-title" className={styles.coverTitle}>{formatHeadline(post.title)}</h2>
        <p className={styles.coverSummary}>{post.summary}</p>
        <span className={styles.readMore} id="cover-action">
          본문 읽기
          <ReadingArrow size={20} />
        </span>
      </Link>
    </article>
  );
}

export function NewsCard({ post }: { post: PublishedPostCard }) {
  return (
    <article>
      <Link
        aria-label={`${post.title} 글 읽기`}
        className={styles.cardLink}
        href={`/news/${post.slug}`}
      >
        <time className={styles.cardDate} dateTime={post.publicationDateKst}>
          {formatPublicationDate(post.publicationDateKst)}
        </time>
        <div>
          <h3 className={styles.cardTitle}>{formatHeadline(post.title)}</h3>
          <p className={styles.cardSummary}>{post.summary}</p>
        </div>
        <span className={styles.rowArrow}><ReadingArrow /></span>
      </Link>
    </article>
  );
}
