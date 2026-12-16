'use client';

import { Container, PageHeader } from '@/features/site/ui';
import { AffordTool, ConverterTool, LoanTool, SalaryTool } from './calculators';
import { InvestedTool } from './invested';

const TOOLS = [
  { id: 'loan', label: 'Loan and EMI' },
  { id: 'afford', label: 'Home affordability' },
  { id: 'salary', label: 'Salary abroad' },
  { id: 'invested', label: 'What if I had invested' },
  { id: 'convert', label: 'Currency converter' },
] as const;

export function ToolsView() {
  return (
    <>
      <PageHeader
        eyebrow="Tools"
        title="Calculators for money across borders"
        lede="Loans at each country’s own rates, whether a home is affordable, what a salary is worth abroad, what an investment in a country’s market would have made, and currency conversion. Every sum shows its working and its source."
      />
      <Container size="nav" className="pb-24">
        <nav
          aria-label="Calculators"
          className="sticky top-[calc(var(--site-header-space)+8px)] z-20 -mt-6 overflow-x-auto rounded-full border border-site-hairline bg-white/90 p-1.5 shadow-soft-md backdrop-blur [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <ul className="flex w-max gap-1">
            {TOOLS.map((t) => (
              <li key={t.id}>
                <a
                  href={`#${t.id}`}
                  className="block rounded-full px-4 py-2 text-[14px] whitespace-nowrap text-site-ink-muted transition-colors hover:bg-site-tint hover:text-site-ink focus-visible:outline-2 focus-visible:outline-site-tide"
                >
                  {t.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <LoanTool />
        <AffordTool />
        <SalaryTool />
        <InvestedTool />
        <ConverterTool />
      </Container>
    </>
  );
}
