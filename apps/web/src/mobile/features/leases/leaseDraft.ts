import type { CreateLeaseDto } from '@rental-hub/api-client';

const numericFields = [
  'rentAmount',
  'managementFee',
  'roomDepositAmount',
  'keyDepositAmount',
  'waterUnitPrice',
  'powerUnitPrice',
  'initialWaterReading',
  'initialPowerReading',
] as const;

export function createInitialDraft(initialRoomId = '') {
  return {
    roomId: initialRoomId,
    tenantId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    rentAmount: null as number | null,
    managementFee: 0,
    paymentDay: 1,
    roomDepositAmount: null as number | null,
    keyDepositAmount: null as number | null,
    waterUnitPrice: null as number | null,
    powerUnitPrice: null as number | null,
    initialWaterReading: null as number | null,
    initialPowerReading: null as number | null,
    rentCycle: 'MONTHLY' as CreateLeaseDto['rentCycle'],
  };
}

export type LeaseDraft = ReturnType<typeof createInitialDraft>;

export function suggestedEndDate(startDate: string) {
  const value = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(value.getTime())) return '';
  value.setFullYear(value.getFullYear() + 1);
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

export function parseLeaseDraft(raw: string | null, initialRoomId = '') {
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as Record<string, unknown>;
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      return null;
    }
    const draft = createInitialDraft(initialRoomId);
    for (const key of ['roomId', 'tenantId', 'startDate', 'endDate'] as const) {
      if (typeof stored[key] === 'string') draft[key] = stored[key];
    }
    for (const key of numericFields) {
      const value = stored[key];
      if (value === null) draft[key] = null;
      if (typeof value === 'number' && Number.isFinite(value)) {
        draft[key] = value;
      }
    }
    if (typeof stored.paymentDay === 'number') {
      draft.paymentDay = stored.paymentDay;
    }
    if (
      typeof stored.rentCycle === 'string' &&
      ['MONTHLY', 'QUARTERLY', 'YEARLY'].includes(stored.rentCycle)
    ) {
      draft.rentCycle = stored.rentCycle as LeaseDraft['rentCycle'];
    }
    return draft;
  } catch {
    return null;
  }
}
