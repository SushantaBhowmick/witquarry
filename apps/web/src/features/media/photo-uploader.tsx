'use client';

import { ImagePlus, Trash2, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest, uploadFile } from '@/lib/api/client';
import type { MediaPurpose, UploadedMedia } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { Alert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { useApiErrorMessage } from '@/features/auth/use-api-error';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MB = 1024 * 1024;

export const AVATAR_MAX_BYTES = 2 * MB;
export const CATEGORY_IMAGE_MAX_BYTES = 5 * MB;

type Phase = 'idle' | 'uploading' | 'saving';

/** Best effort: anything left behind is removed by the orphan cleanup after its grace period. */
export function discardUpload(id: string): void {
  apiRequest(`/media/${id}`, { method: 'DELETE', csrf: true }).catch(() => undefined);
}

export function PhotoUploader({
  name,
  currentUrl,
  purpose,
  maxBytes,
  variant = 'avatar',
  disabled,
  removeBody,
  onUploaded,
  onRemove,
  extra,
}: {
  /** Used for the initials fallback. */
  name: string;
  currentUrl: string | null;
  purpose: MediaPurpose;
  maxBytes: number;
  variant?: 'avatar' | 'banner';
  disabled?: boolean;
  removeBody?: string;
  /** Attach the uploaded asset; throw to keep the preview and show the error. */
  onUploaded: (media: UploadedMedia) => Promise<void> | void;
  onRemove?: () => Promise<void> | void;
  extra?: ReactNode;
}) {
  const t = useTranslations('media');
  const common = useTranslations('common');
  const messageFor = useApiErrorMessage();
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const sizeLabel = `${Math.round(maxBytes / MB)} MB`;
  const busy = phase !== 'idle' || removing;

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function choose(next: File | undefined) {
    if (!next || busy) {
      return;
    }
    setError(null);
    if (!ACCEPTED_TYPES.includes(next.type)) {
      setError(t('invalidType'));
      return;
    }
    if (next.size > maxBytes) {
      setError(t('tooLarge', { size: sizeLabel }));
      return;
    }
    setFile(next);
    setPreviewUrl(URL.createObjectURL(next));
  }

  function reset() {
    setFile(null);
    setPreviewUrl(null);
    setProgress(0);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }

  async function save() {
    if (!file) {
      return;
    }
    setError(null);
    setPhase('uploading');
    setProgress(0);
    let uploaded: UploadedMedia | null = null;
    try {
      uploaded = await uploadFile<UploadedMedia>(`/media?purpose=${purpose}`, file, {
        onProgress: setProgress,
      });
      setPhase('saving');
      await onUploaded(uploaded);
      reset();
    } catch (err) {
      if (uploaded) {
        discardUpload(uploaded.id);
      }
      setError(messageFor(err));
    } finally {
      setPhase('idle');
    }
  }

  async function remove() {
    if (!onRemove) {
      return;
    }
    setRemoving(true);
    setError(null);
    try {
      await onRemove();
      setConfirmRemove(false);
    } catch (err) {
      setError(messageFor(err));
      setConfirmRemove(false);
    } finally {
      setRemoving(false);
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!disabled) {
      choose(event.dataTransfer.files[0]);
    }
  }

  const shown = previewUrl ?? currentUrl;
  const status =
    phase === 'uploading' ? t('uploading', { percent: progress }) : phase === 'saving' ? t('processing') : null;

  return (
    <div className="@container space-y-3">
      <div
        className={cn(
          'flex flex-col gap-4 rounded-md border border-dashed p-4 transition-colors @md:flex-row @md:items-center',
          dragging ? 'border-primary bg-primary-soft/40' : 'border-border-strong bg-surface-muted/30',
        )}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled && !busy) {
            setDragging(true);
          }
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        {variant === 'avatar' ? (
          <Avatar name={name} src={shown} size="2xl" className="self-center @md:self-auto" />
        ) : (
          <div className="grid aspect-[16/9] w-full shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface @md:w-48">
            {shown ? (
              // eslint-disable-next-line @next/next/no-img-element -- private media is served by the API with session cookies, which the image optimizer can't forward
              <img src={shown} alt={previewUrl ? t('preview') : ''} className="size-full object-cover" />
            ) : (
              <ImagePlus className="size-6 text-subtle" aria-hidden />
            )}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-2">
          <p id={hintId} className="text-[0.8125rem] text-muted">
            {previewUrl ? t('previewHint') : t('dropHint')} {t('formats', { size: sizeLabel })}
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_TYPES.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => choose(event.target.files?.[0])}
          />
          {file ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" loading={busy} onClick={() => void save()}>
                <Upload aria-hidden />
                {common('save')}
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={reset}>
                {common('cancel')}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={disabled || busy}
                aria-describedby={hintId}
                onClick={() => inputRef.current?.click()}
              >
                <ImagePlus aria-hidden />
                {currentUrl ? t('replace') : t('choose')}
              </Button>
              {currentUrl && onRemove ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-error hover:bg-error-soft"
                  disabled={disabled || busy}
                  onClick={() => setConfirmRemove(true)}
                >
                  <Trash2 aria-hidden />
                  {t('remove')}
                </Button>
              ) : null}
              {extra}
            </div>
          )}
          <div aria-live="polite" className="space-y-1.5">
            {status ? (
              <>
                <p className="text-[0.8125rem] text-muted">{status}</p>
                <Progress value={phase === 'saving' ? 100 : progress} label={status} />
              </>
            ) : null}
          </div>
        </div>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <Dialog
        open={confirmRemove}
        onOpenChange={(open) => !removing && setConfirmRemove(open)}
        title={t('removeTitle')}
        description={removeBody ?? t('removeBody')}
        confirmLabel={t('remove')}
        cancelLabel={common('cancel')}
        danger
        keepOpen
        loading={removing}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
