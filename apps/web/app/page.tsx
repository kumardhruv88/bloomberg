import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col">
      <header className="bg-ink-900 text-white">
        <div className="mx-auto flex h-[72px] max-w-[1280px] items-center justify-between px-6">
          <span className="font-display text-xl font-bold tracking-tight">KUBER</span>
          <Link
            href="/design"
            className="rounded bg-blue-600 px-5 py-2.5 text-sm font-semibold hover:bg-blue-700"
          >
            Design system
          </Link>
        </div>
      </header>
      <section className="bg-slate-700 text-white">
        <div className="mx-auto max-w-[1280px] px-6 py-24">
          <div className="rule-tape mb-10 w-80" />
          <h1 className="font-display text-6xl font-bold tracking-tight">
            The terminal, opened up.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-white/80">
            Scaffold in progress. The marketing site and terminal land in the next steps.
          </p>
        </div>
      </section>
    </main>
  );
}
