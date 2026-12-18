import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/brand/logo';
import { Container } from '@/components/ui/container';

export const instant = false;

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <Container className="flex h-14 items-center">
          <BrandLogo wordmarkClassName="text-xl" />
        </Container>
      </header>
      <main id="main" className="flex flex-1 items-start justify-center px-4 py-12">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
