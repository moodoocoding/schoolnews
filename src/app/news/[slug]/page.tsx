import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { PublishedPostArticle } from "@/components/published-post-article";
import { SampleContentNotice } from "@/components/sample-content-notice";
import { JournalPage } from "@/components/site-header";
import {
  getPublishedPostBySlug,
  isUsingSamplePublishedPosts,
} from "@/repositories/published-post.repository";

type NewsDetailPageProps = {
  params: Promise<{ slug: string }>;
};

const getPost = cache(getPublishedPostBySlug);

export async function generateMetadata({
  params,
}: NewsDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);

  if (!post) {
    return { title: "아티클을 찾을 수 없습니다" };
  }

  return {
    title: post.title,
    description: post.summary,
  };
}

export default async function NewsDetailPage({ params }: NewsDetailPageProps) {
  const { slug } = await params;
  const post = await getPost(slug);
  const showSampleNotice = isUsingSamplePublishedPosts();

  if (!post) {
    notFound();
  }

  return (
    <JournalPage view="article">
      {showSampleNotice ? <SampleContentNotice /> : null}
      <PublishedPostArticle post={post} />
    </JournalPage>
  );
}
