import { cva, type VariantProps } from 'class-variance-authority';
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
  'inline-flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold tracking-wide text-primary ring-1 ring-primary/10',
  {
    variants: {
      size: {
        sm: 'size-8 text-[0.6875rem]',
        md: 'size-10 text-xs',
        lg: 'size-14 text-base',
        xl: 'size-16 text-lg',
      },
    },
    defaultVariants: { size: 'md' },
  },
);

export function Avatar({
  name,
  size,
  className,
}: VariantProps<typeof avatarVariants> & {
  name: string;
  className?: string;
}) {
  return (
    <span aria-hidden className={cn(avatarVariants({ size }), className)}>
      {initials(name)}
    </span>
  );
}
