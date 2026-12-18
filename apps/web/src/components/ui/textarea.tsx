import type { TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { inputClassName } from './input';

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(inputClassName, 'h-auto min-h-24 resize-y py-2.5 leading-6', className)}
      {...props}
    />
  );
}
