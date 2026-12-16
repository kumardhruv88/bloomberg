'use client';

import { formatSecurity, type PanelState } from '@kuber/core';
import { useSecurityData } from '../data/hooks';
import { ViewLoading, ViewMessage } from './ui';

/** Shared guard for single-security views: loading / not found / error / no data. */
export function useSecurityView(panel: PanelState) {
  const data = useSecurityData(panel.security);
  let fallback: React.ReactNode = null;
  if (!panel.security) fallback = <ViewMessage>Load a security first, e.g. AAPL US.</ViewMessage>;
  else if (data.isLoading) fallback = <ViewLoading />;
  else if (data.error)
    fallback = <ViewMessage tone="error">Could not load data: {String(data.error)}</ViewMessage>;
  else if (data.notFound || !data.info)
    fallback = (
      <ViewMessage tone="error">
        {formatSecurity(panel.security)} — no matching security. Try searching by name with Ctrl+K.
      </ViewMessage>
    );
  return { ...data, fallback };
}
