'use client';

import { UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api/client';
import type { AuthorProfile, Topic } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SectionCard } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useApiErrorMessage } from '@/features/auth/use-api-error';
import { AVATAR_MAX_BYTES, PhotoUploader } from '@/features/media/photo-uploader';
import { TopicPicker } from '@/features/topics/topic-picker';
import { useAuthorProfile } from './use-author-profile';

const MAX_TOPICS = 5;
const BIO_MAX = 280;

export function CreatorProfile() {
  const t = useTranslations('creator');
  const common = useTranslations('common');
  const session = useAuth();
  const messageFor = useApiErrorMessage();
  const { author, setAuthor, error, reload } = useAuthorProfile();
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [pending, setPending] = useState<'profile' | 'topics' | 'photo' | 'deactivate' | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    apiRequest<Topic[]>('/topics')
      .then(setTopics)
      .catch(() => setTopics([]));
  }, []);

  useEffect(() => {
    if (author) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync the form with the loaded profile
      setDisplayName(author.displayName);
      setBio(author.bio ?? '');
      setTopicIds(author.interests.map((topic) => topic.id));
    }
  }, [author]);

  async function save(kind: 'profile' | 'topics' | 'deactivate', path: string, method: string, body: object, message: string) {
    setPending(kind);
    setProfileError(null);
    try {
      setAuthor(await apiRequest<AuthorProfile>(path, { method, body, csrf: true }));
      if (kind === 'deactivate') {
        await session.refresh();
        setConfirmOpen(false);
      }
      toast.success(message);
    } catch (err) {
      if (kind === 'profile') {
        setProfileError(messageFor(err));
      } else {
        toast.error(messageFor(err));
      }
    } finally {
      setPending(null);
    }
  }

  const accountPhotoUrl = session.user?.avatarUrl ?? null;

  function setAuthorPhoto(body: { assetId: string } | { useAccountPhoto: true }) {
    return apiRequest<AuthorProfile>('/authors/me/avatar', { method: 'PUT', body, csrf: true });
  }

  async function reuseAccountPhoto() {
    setPending('photo');
    try {
      setAuthor(await setAuthorPhoto({ useAccountPhoto: true }));
      toast.success(t('photoSaved'));
    } catch (err) {
      toast.error(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  if (error) {
    return <ErrorState message={messageFor(null)} onRetry={() => void reload()} />;
  }
  if (author === undefined || topics === null) {
    return (
      <div className="space-y-4" aria-busy>
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (author === null || (author.status !== 'DRAFT_ONLY' && author.status !== 'ACTIVE')) {
    return (
      <div>
        <PageHeader title={t('profileTitle')} />
        <Alert tone="warning">
          {author === null ? t('noProfileBody') : t(`statusHint.${author.status}`)}{' '}
          <Link href={author === null ? '/me/become-author' : '/creator'} className="font-medium text-primary hover:underline">
            {author === null ? t('becomeAuthor') : t('backToDashboard')}
          </Link>
        </Alert>
      </div>
    );
  }

  const profileDirty = displayName.trim() !== author.displayName || bio.trim() !== (author.bio ?? '');
  const savedTopics = author.interests.map((topic) => topic.id).sort().join();
  const topicsDirty = [...topicIds].sort().join() !== savedTopics;

  return (
    <div className="space-y-6">
      <PageHeader title={t('profileTitle')} description={t('profileSubtitle')} />

      <SectionCard
        title={t('profileTitle')}
        footer={
          <Button
            type="submit"
            form="author-profile-form"
            loading={pending === 'profile'}
            disabled={!profileDirty || (pending !== null && pending !== 'profile')}
          >
            {t('saveProfile')}
          </Button>
        }
      >
        <form
          id="author-profile-form"
          className="max-w-xl space-y-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save(
              'profile',
              '/authors/me',
              'PATCH',
              { displayName: displayName.trim(), bio: bio.trim() },
              t('profileSaved'),
            );
          }}
        >
          <FormField id="displayName" label={t('displayName')}>
            <Input
              id="displayName"
              maxLength={80}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </FormField>
          <FormField id="username" label={t('username')} hint={t('usernameLocked')}>
            <Input id="username" value={`@${author.username}`} disabled readOnly />
          </FormField>
          <FormField id="bio" label={t('bio')} hint={t('bioHint', { count: bio.trim().length, max: BIO_MAX })}>
            <Textarea id="bio" rows={3} maxLength={BIO_MAX + 20} value={bio} onChange={(event) => setBio(event.target.value)} />
          </FormField>
          {profileError ? <Alert tone="error">{profileError}</Alert> : null}
        </form>
      </SectionCard>

      <SectionCard id="photo" title={t('photoTitle')} description={t('photoSubtitle')}>
        <div className="max-w-xl">
          <PhotoUploader
            name={author.displayName}
            currentUrl={author.avatarUrl}
            purpose="AUTHOR_AVATAR"
            maxBytes={AVATAR_MAX_BYTES}
            disabled={pending !== null}
            onUploaded={async (media) => {
              setAuthor(await setAuthorPhoto({ assetId: media.id }));
              toast.success(t('photoSaved'));
            }}
            onRemove={async () => {
              setAuthor(await apiRequest<AuthorProfile>('/authors/me/avatar', { method: 'DELETE', csrf: true }));
              toast.success(t('photoRemoved'));
            }}
            extra={
              accountPhotoUrl && accountPhotoUrl !== author.avatarUrl ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  loading={pending === 'photo'}
                  disabled={pending !== null && pending !== 'photo'}
                  onClick={() => void reuseAccountPhoto()}
                >
                  <UserRound aria-hidden />
                  {t('useAccountPhoto')}
                </Button>
              ) : null
            }
          />
        </div>
      </SectionCard>

      <SectionCard
        id="topics"
        title={t('topicsTitle')}
        description={t('writingTopicsSubtitle', { max: MAX_TOPICS })}
        footer={
          <Button
            loading={pending === 'topics'}
            disabled={!topicsDirty || (pending !== null && pending !== 'topics')}
            onClick={() =>
              void save('topics', '/authors/me/interests', 'PUT', { topicIds }, t('topicsSaved'))
            }
          >
            {t('saveTopics')}
          </Button>
        }
      >
        <TopicPicker
          topics={topics}
          selected={topicIds}
          onChange={setTopicIds}
          max={MAX_TOPICS}
          label={t('topicsTitle')}
          disabled={pending !== null}
          compact
        />
      </SectionCard>

      <section className="rounded-lg border border-error/25 bg-surface p-5 shadow-xs md:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground">{t('deactivateTitle')}</h2>
            <p className="mt-0.5 max-w-xl text-sm text-muted">{t('deactivateBody')}</p>
          </div>
          <Button variant="danger-outline" className="self-start sm:self-center" onClick={() => setConfirmOpen(true)}>
            {t('deactivate')}
          </Button>
        </div>
      </section>

      <Dialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('deactivateConfirm')}
        description={t('deactivateConfirmBody')}
        confirmLabel={t('deactivate')}
        cancelLabel={common('cancel')}
        danger
        keepOpen
        loading={pending === 'deactivate'}
        onConfirm={() => void save('deactivate', '/authors/me/deactivate', 'POST', {}, t('deactivated'))}
      />
    </div>
  );
}
