import type {
  ApartmentImportOutcome,
  ApartmentImportRow,
} from './apartment-row.type';
import type { ImportBatchRow, ImportRowOutcome } from './history-row.type';
import type {
  OpeningBillImportRow,
  RoomImportRow,
} from './operation-import-row.type';

/** 合并迁入批次行结构：一个 Excel 两个工作表，各表行号独立（与 Excel 行号一致） */
export interface MigrationBatchRows {
  apartments: ApartmentImportRow[];
  rooms?: RoomImportRow[];
  leases: ImportBatchRow[];
  openingBills?: OpeningBillImportRow[];
}

/** 提交迁入后两个工作表各自的逐行落地结果 */
export interface MigrationBatchResult {
  apartments: ApartmentImportOutcome[];
  leases: ImportRowOutcome[];
}

/** 提交迁入结果口径：公寓落地统计 + 租约新建/更新/不变计数，各附逐行结果 */
export interface MigrationConfirmResult {
  batchId: string;
  apartments: {
    imported: number;
    outcomes: ApartmentImportOutcome[];
  };
  leases: {
    created: number;
    updated: number;
    unchanged: number;
    outcomes: ImportRowOutcome[];
  };
}
