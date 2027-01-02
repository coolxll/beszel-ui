/**
 * Country flag lookup — thin compatibility wrapper over `src/lib/meta.ts`.
 * Supports both `VITE_SYSTEM_META` (preferred) and legacy `VITE_SYSTEM_FLAGS`.
 */

import {
  countryCodeToFlag,
  flagFromMeta,
  type SystemLookupLike,
  type SystemMetaEntry,
} from './meta'
import type { SystemDetails } from './types'

export { countryCodeToFlag }

export function flagForSystem(
  sys: SystemLookupLike,
  details?: Pick<SystemDetails, 'hostname'> | null,
  fallback?: SystemMetaEntry,
): string | null {
  return flagFromMeta(sys, details, fallback)
}
