import type { Metadata } from 'next';
import { TerminalClient } from './terminal-client';

export const metadata: Metadata = { title: 'Terminal' };

export default function TerminalPage() {
  return <TerminalClient />;
}
