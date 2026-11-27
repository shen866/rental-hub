import { rentCycleLabels } from './rent-cycle';
import { ROOM_IMPORT_STATUSES } from './types/operation-import-row.type';

export const importChoices = {
  rentCycle: Object.values(rentCycleLabels),
  status: [...ROOM_IMPORT_STATUSES.keys()],
  direction: ['应收', '应付'],
  autoRenew: ['是', '否'],
};

export function choicesForField(field: string) {
  return Object.hasOwn(importChoices, field)
    ? importChoices[field as keyof typeof importChoices]
    : undefined;
}
