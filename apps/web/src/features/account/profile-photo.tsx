'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { apiRequest } from '@/lib/api/client';
import type { PublicUser } from '@/lib/api/types';
import { displayName } from '@/lib/auth/types';
import { useAuth } from '@/lib/auth/provider';
import { SectionCard } from '@/components/ui/card';
import { AVATAR_MAX_BYTES, PhotoUploader } from '@/features/media/photo-uploader';

export function ProfilePhoto() {
  const t = useTranslations('account');
  const session = useAuth();
  const user = session.user;
  if (!user) {
    return null;
  }

  return (
    <SectionCard id="photo" title={t('photoTitle')} description={t('photoSubtitle')}>
      <div className="max-w-xl">
        <PhotoUploader
          name={displayName(user)}
          currentUrl={user.avatarUrl}
          purpose="USER_AVATAR"
          maxBytes={AVATAR_MAX_BYTES}
          onUploaded={async (media) => {
            await apiRequest<PublicUser>('/auth/me/avatar', {
              method: 'PUT',
              body: { assetId: media.id },
              csrf: true,
            });
            await session.refresh();
            toast.success(t('photoSaved'));
          }}
          onRemove={async () => {
            await apiRequest<PublicUser>('/auth/me/avatar', { method: 'DELETE', csrf: true });
            await session.refresh();
            toast.success(t('photoRemoved'));
          }}
        />
      </div>
    </SectionCard>
  );
}
