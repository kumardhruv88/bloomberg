import { ButtonLink, Container, EmptyState } from '@/features/site/ui';

/** Shown when a site page calls notFound(), e.g. an unknown country code. */
export default function SiteNotFound() {
  return (
    <Container size="content" className="py-[clamp(56px,8vw,112px)]">
      <EmptyState
        title="There’s no page here"
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <ButtonLink href="/countries">Browse countries</ButtonLink>
            <ButtonLink href="/" variant="white">
              Go home
            </ButtonLink>
          </div>
        }
      >
        The link may be old, or the country code may be wrong. Search with Ctrl K, or start from the
        country list.
      </EmptyState>
    </Container>
  );
}
