'use client';

import type { ReactNode } from 'react';

/** Dense table cells shared by the trading, performance and world views. */

export function Th({ children, left }: { children?: ReactNode; left?: boolean }) {
  return (
    <th
      scope="col"
      className={`whitespace-nowrap px-2 py-1 text-[0.625rem] font-semibold uppercase tracking-[0.04em] text-text-3 ${
        left ? 'text-left' : 'text-right'
      }`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  left,
  className = '',
}: {
  children?: ReactNode;
  left?: boolean;
  className?: string;
}) {
  return (
    <td
      className={`px-2 py-1 ${left ? 'text-left' : 'tabular whitespace-nowrap text-right font-mono'} ${className}`}
    >
      {children}
    </td>
  );
}

/** Scrolls sideways inside its panel; the header row stays in view. */
export function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[0.75rem]">
        <thead className="border-b border-line bg-surface">
          <tr>{head}</tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line/60">{children}</tbody>
      </table>
    </div>
  );
}

/** A name that opens something. */
export function Open({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className="text-left font-semibold text-blue-600 hover:underline">
      {children}
    </button>
  );
}

export const FIELD =
  'h-6 rounded-sm border border-line bg-surface-2 px-1.5 text-[0.75rem] text-text focus:border-amber-500 focus:outline-none';

export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-3 py-1.5 text-[0.75rem]">
      {children}
    </div>
  );
}

export const Kpis = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-2 border-l border-line @xl:grid-cols-4">{children}</div>
);

export const Note = ({ children }: { children: ReactNode }) => (
  <p className="max-w-[80ch] px-3 py-2 text-[0.75rem] leading-relaxed text-text-2">{children}</p>
);
