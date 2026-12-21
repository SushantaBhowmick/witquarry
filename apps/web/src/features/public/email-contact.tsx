'use client';

import { Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function EmailContact({ email, label }: { email: string; label: string }) {
  const t = useTranslations('info');

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(email);
      toast.success(t('copied'));
    } catch {
      toast.error(t('copyError'));
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <a href={`mailto:${email}`} className="font-medium text-primary no-underline hover:underline">
        {email}
      </a>
      <Button type="button" variant="secondary" size="sm" onClick={() => void copyEmail()} aria-label={t('copyEmail', { label })}>
        <Copy aria-hidden className="size-4" />
        {t('copy')}
      </Button>
    </div>
  );
}
