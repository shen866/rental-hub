import type { Lease } from '../entities/lease.entity';

export function presentLease<
  T extends Pick<Lease, 'legacyStage' | 'openingUsageFrom' | 'occupiesRoom'>,
>(lease: T) {
  const {
    legacyStage,
    openingUsageFrom: _openingUsageFrom,
    ...contract
  } = lease;
  return { ...contract, canSettle: !!lease.occupiesRoom && !legacyStage };
}
