import { ApiProperty } from '@nestjs/swagger';
import { ApartmentImportOutcome } from '../types/apartment-row.type';
import { ImportRowOutcome } from '../types/history-row.type';

/** 合并迁入提交结果：公寓落地统计 + 租约新建/更新/不变计数，各附逐行结果 */
export class MigrationConfirmResultDto {
  @ApiProperty()
  batchId: string;

  /** 本次接管的公寓，补录明细时可能为空。 */
  apartmentId?: string;

  /** 实际迁入的出租单元行数 */
  rooms: number;
  /** 实际迁入的历史账单行数 */
  openingBills: number;

  @ApiProperty()
  apartments: {
    imported: number;
    outcomes: ApartmentImportOutcome[];
  };

  @ApiProperty()
  leases: {
    created: number;
    updated: number;
    unchanged: number;
    outcomes: ImportRowOutcome[];
  };
}
