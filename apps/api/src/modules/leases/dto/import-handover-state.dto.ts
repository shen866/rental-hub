import { ApiProperty } from '@nestjs/swagger';
import type { ImportHandover } from '../entities/import-handover';

/** 导入租约的事实与收费边界；null 表示尚未确认，不能使用默认值计费。 */
export class ImportHandoverStateDto implements ImportHandover {
  @ApiProperty({ required: false, description: '资料版本' })
  revision?: number;

  @ApiProperty({ description: '来源台账名称' })
  sourceName: string;

  @ApiProperty({ description: '来源台账中的租约编号' })
  leaseRef: string;

  @ApiProperty({ description: '导入批次 ID' })
  batchId: string;

  @ApiProperty({
    description: '数据截止日：旧台账收款快照锚点与计费接续默认起点',
  })
  cutoffDate: string;

  @ApiProperty({ description: '合同期限：固定期限 / 不定期 / 待核实' })
  termType: string;

  @ApiProperty({ description: '居住情况：在住 / 已退租 / 待核实' })
  occupancy: string;

  @ApiProperty({ description: '每期租金已确认' })
  rentKnown: boolean;

  @ApiProperty({ description: '付款周期已确认' })
  cycleKnown: boolean;

  @ApiProperty({ description: '水费单价已确认' })
  waterPriceKnown: boolean;

  @ApiProperty({ description: '电费单价已确认' })
  powerPriceKnown: boolean;

  @ApiProperty({ description: '房租押金余额已确认' })
  depositKnown: boolean;

  @ApiProperty({ description: '钥匙押金余额已确认' })
  keyDepositKnown: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '首个未由旧账覆盖的租金账期开始日；null 待确认',
  })
  rentFrom: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '最后已结算水表读数 ID；null 待确认',
  })
  waterReadingId: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '最后已结算电表读数 ID；null 待确认',
  })
  powerReadingId: string | null;

  @ApiProperty({
    enum: ['METERED', 'FIXED', 'INCLUDED'],
    nullable: true,
    description: '水费计费方式；null 待确认',
  })
  waterBillingMode: ImportHandover['waterBillingMode'];

  @ApiProperty({
    enum: ['METERED', 'FIXED', 'INCLUDED'],
    nullable: true,
    description: '电费计费方式；null 待确认',
  })
  powerBillingMode: ImportHandover['powerBillingMode'];

  @ApiProperty({ enum: ['STAGED', 'MANAGED'], description: '经营域发布状态' })
  managementStatus: 'STAGED' | 'MANAGED';

  @ApiProperty({
    type: String,
    nullable: true,
    description: '完成迁入确认并启用经营的时间',
  })
  managedAt: string | null;
}
