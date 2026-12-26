import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PublishedPostArticle } from "@/components/published-post-article";
import { JournalPage } from "@/components/site-header";
import { getArchivedPostBySlug } from "@/repositories/archived-post.repository";
import archiveStyles from "@/styles/archive.module.css";

type ArchiveDetailPageProps = {
  params: Promise<{ slug: string }>;
};

const getArchivedPost = cache(getArchivedPostBySlug);

export async function generateMetadata({
  params,
}: ArchiveDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getArchivedPost(slug);

  if (!post) {
    return { title: "이전 기록을 찾을 수 없습니다" };
  }

  return {
    title: `${post.title} — 이전 기록`,
    description: post.summary,
  };
}

export default async function ArchiveDetailPage({
  params,
}: ArchiveDetailPageProps) {
  const { slug } = await params;
  const post = await getArchivedPost(slug);

  if (!post) {
    notFound();
  }

  return (
    <JournalPage view="archiveArticle">
      <p className={archiveStyles.archiveContext}>
        <strong>개편 전 발행본입니다.</strong> 당시의 글과 출처를 그대로
        보존했으며, 현재 편집 기준으로 다시 쓰지 않았습니다.
      </p>
      <PublishedPostArticle post={post} />
    </JournalPage>
  );
}
