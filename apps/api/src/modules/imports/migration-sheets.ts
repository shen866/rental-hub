import { openingBillChoices } from '../../shared/opening-bill-categories';
import { detailFormSections } from './detail-form-sections';
import { choicesForField } from './import-choices';
import { rentCycleLabels } from './rent-cycle';
import { apartmentFormSections } from './apartment-form-sections';
import { APARTMENT_IMPORT_COLUMNS } from './apartment-import-columns';
import { IMPORT_COLUMNS } from './history-columns';
import {
  ROOM_IMPORT_COLUMNS,
  OPENING_BILL_IMPORT_COLUMNS,
} from './types/operation-import-row.type';

import type { ImportColumnDescriptor } from './types/history-row.type';

const editableColumns = (columns: ImportColumnDescriptor[]) =>
  columns
    .filter((column) => !column.systemManaged)
    .map((column) => ({
      ...column,
      choices: choicesForField(column.field),
      choicesByDirection:
        column.field === 'billType' ? openingBillChoices : undefined,
      aliases: column.field === 'rentCycle' ? rentCycleLabels : undefined,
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
    title: '出租单元',
    rowLabel: '房间',
    columns: editableColumns(ROOM_IMPORT_COLUMNS),
    sections: detailFormSections('出租单元', ROOM_IMPORT_COLUMNS),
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
