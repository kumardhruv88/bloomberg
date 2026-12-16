'use client';

import Link from 'next/link';
import { useCountriesAll } from '@/features/site/hooks';
import { Flag, Skeleton } from '@/features/site/ui';
import { getIndicator } from '@/lib/indicators';

/** The numbers a reader wants beside a country's headlines. */
const KEYS = ['gdp_growth', 'inflation', 'unemployment', 'govt_debt'] as const;

/**
 * The picked country's latest economy, so a headline about rates or jobs can be read against
 * the numbers. Renders nothing when the country is not in KUBER's data.
 */
export function CountryGlance({ iso2 }: { iso2: string }) {
  const q = useCountriesAll();
  const country = q.data?.data.find((c) => c.iso2?.toLowerCase() === iso2.toLowerCase());

  if (q.isPending) return <Skeleton className="h-[220px] w-full" style={{ borderRadius: 28 }} />;
  if (!country) return null;

  return (
    <section
      aria-labelledby="news-glance-h"
      className="rounded-card border border-white/90 bg-white/[0.84] p-5 shadow-card sm:p-6"
    >
      <div className="flex items-center gap-3">
        <Flag iso2={country.iso2} name={country.name} size={30} />
        <h2 id="news-glance-h" className="font-serif text-[1.35rem] leading-tight text-site-ink">
          {country.name} at a glance
        </h2>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
        {KEYS.map((k) => {
          const ind = getIndicator(k);
          const v = country.latest?.[k];
          return (
            <div key={k} className="min-w-0">
              <dt className="truncate text-[12px] text-site-ink-faint">{ind.short}</dt>
              <dd className="tabular text-[17px] font-semibold text-site-ink">
                {ind.format(v?.value)}
                {v && (
                  <span className="ml-1.5 text-[11.5px] font-normal text-site-ink-faint">
                    {v.year}
                  </span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[14px] font-medium">
        <Link href={`/countries/${country.iso3}`} className="link-slide text-site-tide">
          Full profile
        </Link>
        <Link
          href={`/countries/compare?c=${country.iso3 === 'IND' ? 'IND,CHN,USA' : `${country.iso3},IND`}`}
          className="link-slide text-site-tide"
        >
          Compare
        </Link>
      </div>
      <p className="mt-4 text-[11.5px] leading-relaxed text-site-ink-faint">
        Latest yearly figures from the World Bank. Inflation is consumer prices; debt is central
        government, as a share of GDP.
      </p>
    </section>
  );
}
