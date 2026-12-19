'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { useState } from 'react';
import { cn } from '@/lib/utils';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  const first = [...parts[0]][0] ?? '';
  const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? '') : '';
  return `${first}${last}`.toLocaleUpperCase();
}

const avatarVariants = cva(
  'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft font-semibold tracking-wide text-primary ring-1 ring-primary/10',
  {
    variants: {
      size: {
        sm: 'size-8 text-[0.6875rem]',
        md: 'size-10 text-xs',
        lg: 'size-14 text-base',
        xl: 'size-16 text-lg',
        '2xl': 'size-24 text-2xl',
      },
    },
    defaultVariants: { size: 'md' },
  },
);

export function Avatar({
  name,
  src,
  size,
  className,
}: VariantProps<typeof avatarVariants> & {
  name: string;
  src?: string | null;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  return (
    <span aria-hidden className={cn(avatarVariants({ size }), className)}>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- private media is served by the API with session cookies, which the image optimizer can't forward
        <img
          src={src ?? undefined}
          alt=""
          className="size-full object-cover"
          decoding="async"
          onError={() => setFailedSrc(src ?? null)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
