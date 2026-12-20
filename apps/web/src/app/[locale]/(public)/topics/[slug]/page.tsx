import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { getTopic, listArticles, pageParam } from '@/lib/public/api';
import { CollectionPage } from '@/features/public/collection-page';
import { pageMetadata, withSiteName } from '@/features/public/metadata';

export const instant = false;

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = pageParam((await searchParams).page);
  const [t, topic] = await Promise.all([getTranslations('public'), getTopic(slug)]);
  return pageMetadata({
    title: withSiteName(topic.name),
    description: topic.description || t('articlesDescription'),
    path: `/topics/${topic.slug}${page > 1 ? `?page=${page}` : ''}`,
    noindex: topic.articleCount === 0,
  });
}

export default async function TopicPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const page = pageParam((await searchParams).page);
  const [t, topic, list] = await Promise.all([
    getTranslations('public'),
    getTopic(slug),
    listArticles({ topic: slug, page }),
  ]);
  return (
    <CollectionPage
      eyebrow={t('topicEyebrow')}
      name={topic.name}
      description={topic.description}
      articleCount={topic.articleCount}
      path={`/topics/${topic.slug}`}
      list={list}
    />
  );
}
