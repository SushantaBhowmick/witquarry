'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

type BrandLogoProps = {
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
  showWordmark?: boolean;
};

export function BrandLogo({
  className,
  markClassName,
  wordmarkClassName,
  showWordmark = true,
}: BrandLogoProps) {
  const brand = useTranslations('common');

  return (
    <Link
      href="/"
      aria-label={brand('brand')}
      className={cn(
        'group inline-flex items-center gap-2.5 text-foreground no-underline outline-offset-4',
        className,
      )}
    >
      <span
        className={cn(
          'relative grid size-9 place-items-center overflow-hidden rounded-[0.7rem] bg-primary text-white shadow-[inset_0_1px_0_rgb(255_255_255_/18%)] transition duration-300 ease-out',
          'group-hover:-translate-y-0.5 group-hover:rotate-[-4deg] group-hover:scale-105 group-hover:bg-primary-hover',
          'group-focus-visible:-translate-y-0.5 group-focus-visible:rotate-[-4deg] group-focus-visible:scale-105',
          markClassName,
        )}
      >
        <svg
          viewBox="0 0 32 32"
          aria-hidden
          className="size-[1.35rem] transition duration-300 ease-out group-hover:translate-y-px"
        >
          <path
            d="M6.5 8.2 10.8 23h3.1l2.1-8.4 2.1 8.4h3.1L25.5 8.2h-3.05l-2.35 9.55L17.8 8.2h-3.6l-2.3 9.55L9.55 8.2H6.5Z"
            fill="currentColor"
            className="origin-center transition duration-500 group-hover:opacity-95"
          />
          <path
            d="M8.2 25.2h15.6"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            className="opacity-70 transition duration-300 group-hover:opacity-100"
          />
          <circle
            cx="16"
            cy="6.2"
            r="1.35"
            fill="currentColor"
            className="origin-center transition duration-500 group-hover:translate-y-0.5 group-hover:scale-110"
          />
        </svg>
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgb(255_255_255_/22%),transparent_42%)] opacity-80 transition duration-300 group-hover:opacity-100"
        />
      </span>
      {showWordmark ? (
        <span
          className={cn(
            'font-serif text-2xl tracking-tight transition duration-300 group-hover:tracking-normal',
            wordmarkClassName,
          )}
        >
          {brand('brand')}
        </span>
      ) : null}
    </Link>
  );
}
