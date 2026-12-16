'use client';

import { useEffect } from 'react';
import { ButtonLink, Container, ErrorState } from '@/features/site/ui';

/** Route-level error boundary for the public site: the chrome stays, the page offers a retry. */
export default function SiteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Container size="content" className="py-[clamp(56px,8vw,112px)]">
      <ErrorState
        title="This page hit a problem"
        error={error.digest ? `Reference ${error.digest}` : error}
        onRetry={reset}
      >
        Something went wrong while showing this page. Try again; if it keeps happening, the rest of
        KUBER still works.
      </ErrorState>
      <div className="mt-6 flex justify-center">
        <ButtonLink href="/" variant="ghost" size="sm">
          Go to the homepage
        </ButtonLink>
      </div>
    </Container>
  );
}
