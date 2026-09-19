import { ApiProperty } from '@nestjs/swagger';
import { ApartmentImportOutcome } from '../types/apartment-row.type';
import { ImportRowOutcome } from '../types/history-row.type';

/** 合并迁入提交结果：公寓落地统计 + 租约新建/更新/不变计数，各附逐行结果 */
export class MigrationConfirmResultDto {
  @ApiProperty()
  batchId: string;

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
