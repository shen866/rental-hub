import { openingBillChoices } from '../../../shared/opening-bill-categories';
import { detailFormSections } from './detail-form-sections';
import { choicesForField } from './import-choices';
import { apartmentFormSections } from './apartment-form-sections';
import { APARTMENT_IMPORT_COLUMNS } from './apartment-import-columns';
import { IMPORT_COLUMNS } from './lease-import-columns';
import {
  ROOM_IMPORT_COLUMNS,
  OPENING_BILL_IMPORT_COLUMNS,
} from './operation-import-columns';

import type { ImportColumnDescriptor } from '../types/history-row.type';

const editableColumns = (columns: ImportColumnDescriptor[]) =>
  columns
    .filter((column) => !column.systemManaged)
    .map((column) => ({
      ...column,
      choices: choicesForField(column.field),
      choicesByDirection:
        column.field === 'billType' ? openingBillChoices : undefined,
      aliases: column.field === 'rentCycle' ? { MONTHLY: '月付' } : undefined,
    }));

export const migrationSheets = [
  {
    key: 'apartments',
    title: '公寓台账',
    rowLabel: '公寓',
    columns: editableColumns(APARTMENT_IMPORT_COLUMNS),
    sections: apartmentFormSections.map(({ title, note, fields }) => ({
      title,
      note,
      fields: fields.flat(),
    })),
  },
  {
    key: 'rooms',
    title: '房间',
    rowLabel: '房间',
    columns: editableColumns(ROOM_IMPORT_COLUMNS),
    sections: detailFormSections('房间', ROOM_IMPORT_COLUMNS),
  },
  {
    key: 'leases',
    title: '租约台账',
    rowLabel: '租约',
    columns: editableColumns(IMPORT_COLUMNS),
    sections: detailFormSections('租约台账', IMPORT_COLUMNS),
  },
  {
    key: 'openingBills',
    title: '账单',
    rowLabel: '账单',
    columns: editableColumns(OPENING_BILL_IMPORT_COLUMNS),
    sections: detailFormSections('账单', OPENING_BILL_IMPORT_COLUMNS),
  },
] as const;
