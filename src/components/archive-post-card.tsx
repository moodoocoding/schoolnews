import Link from "next/link";

import type { PublishedPostCard } from "@/contracts";
import styles from "@/styles/gallery.module.css";

import { ReadingArrow } from "./reading-arrow";
import { formatHeadline, formatPublicationDate } from "./presentation";

export function ArchivePostCard({ post }: { post: PublishedPostCard }) {
  return (
    <article>
      <Link
        aria-label={`${post.title} 이전 기록 읽기`}
        className={styles.cardLink}
        href={`/archive/${post.slug}`}
      >
        <time
          className={styles.cardDate}
          dateTime={post.publicationDateKst}
        >
          {formatPublicationDate(post.publicationDateKst)}
        </time>
        <div>
          <h2 className={styles.cardTitle}>{formatHeadline(post.title)}</h2>
          <p className={styles.cardSummary}>{post.summary}</p>
        </div>
        <span className={styles.rowArrow}><ReadingArrow /></span>
      </Link>
    </article>
  );
}
