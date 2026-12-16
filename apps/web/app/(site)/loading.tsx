import { Container, LoadingStatus, Skeleton } from '@/features/site/ui';

/** Route-level loading state: a skeleton in the shape of a typical site page (header + card grid). */
export default function SiteLoading() {
  return (
    <div aria-busy="true">
      <LoadingStatus label="Loading page" />
      <div className="mx-[clamp(8px,1.4vw,20px)] -mt-[var(--site-header-space)] rounded-t-[clamp(20px,2.6vw,34px)] bg-sky-wash pt-[calc(var(--site-header-space)+clamp(40px,6vw,80px))] pb-[clamp(48px,6vw,84px)]">
        <Container size="content" className="flex flex-col items-center">
          <Skeleton className="h-8 w-40 rounded-full" />
          <Skeleton className="mt-6 h-[clamp(40px,6vw,72px)] w-[min(640px,90%)] rounded-[12px]" />
          <Skeleton className="mt-3 h-[clamp(40px,6vw,72px)] w-[min(420px,70%)] rounded-[12px]" />
          <Skeleton className="mt-6 h-4 w-[min(520px,85%)]" />
        </Container>
      </div>
      <Container size="content" className="grid gap-3 pt-10 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[180px] rounded-[18px]" />
        ))}
      </Container>
    </div>
  );
}
