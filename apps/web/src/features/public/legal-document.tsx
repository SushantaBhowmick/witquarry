import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { DRAFT_NOTICE } from '@/content/en/legal';
import { pageMetadata, withSiteName } from '@/features/public/metadata';
import { DraftBanner, InfoPage, InfoSection, type TocItem } from '@/features/public/info-page';

type Section = { id: string; title: string; body: readonly string[] };

export async function legalMetadata(titleKey: string, descriptionKey: string, path: string): Promise<Metadata> {
  const t = await getTranslations('info');
  return pageMetadata({
    title: withSiteName(t(titleKey)),
    description: t(descriptionKey),
    path,
    noindex: true,
  });
}

export async function LegalDocument({
  title,
  description,
  sections,
  extra,
  extraToc,
}: {
  title: string;
  description: string;
  sections: readonly Section[];
  extra?: ReactNode;
  extraToc?: TocItem[];
}) {
  const t = await getTranslations('info');
  const toc: TocItem[] = [
    ...sections.map((section) => ({ id: section.id, label: section.title })),
    ...(extraToc ?? []),
  ];

  return (
    <InfoPage
      eyebrow={t('legalEyebrow')}
      title={title}
      description={description}
      toc={toc}
      tocLabel={t('toc')}
      banner={<DraftBanner>{DRAFT_NOTICE}</DraftBanner>}
    >
      {sections.map((section) => (
        <InfoSection key={section.id} id={section.id} title={section.title}>
          {section.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </InfoSection>
      ))}
      {extra}
    </InfoPage>
  );
}
