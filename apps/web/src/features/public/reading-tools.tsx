'use client';

import { Link2, Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

const noopSubscribe = () => () => {};

/** A thin bar under the header that fills as the article body scrolls past. */
export function ReadingProgress({ targetId }: { targetId: string }) {
  const t = useTranslations('public');
  const bar = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(0);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = target.getBoundingClientRect();
      const span = rect.height - window.innerHeight;
      const progress = span <= 0 ? (rect.top <= 0 ? 1 : 0) : Math.min(1, Math.max(0, -rect.top / span));
      bar.current?.style.setProperty('transform', `scaleX(${progress})`);
      setValue(Math.round(progress * 100));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [targetId]);

  return (
    <div
      role="progressbar"
      aria-label={t('readingProgress')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="pointer-events-none fixed inset-x-0 top-0 z-40 h-0.5"
    >
      <div ref={bar} className="h-full origin-left scale-x-0 bg-primary" />
    </div>
  );
}

/** Copy link everywhere; the native share sheet where the browser offers one. */
export function ShareActions({ url, title }: { url: string; title: string }) {
  const t = useTranslations('public');
  const canShare = useSyncExternalStore(
    noopSubscribe,
    () => typeof navigator.share === 'function',
    () => false,
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t('linkCopied'));
    } catch {
      toast.error(t('copyFailed'));
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title, url });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copy();
    }
  };

  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant="ghost" size="sm" onClick={() => void copy()}>
        <Link2 aria-hidden />
        {t('copyLink')}
      </Button>
      {canShare ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => void share()}>
          <Share2 aria-hidden />
          {t('share')}
        </Button>
      ) : null}
    </div>
  );
}
