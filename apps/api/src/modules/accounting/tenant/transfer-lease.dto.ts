import {
  ApiProperty,
  IntersectionType,
  OmitType,
  PickType,
} from '@nestjs/swagger';
import { IsDateString, IsNumber, IsOptional, Min } from 'class-validator';
import { TerminateLeaseDto } from '../../checkouts';
import { RenewLeaseDto, LeaseTransferPlanDto } from '../../leases';

export class TransferLeaseDto extends IntersectionType(
  OmitType(TerminateLeaseDto, [
    'terminateDate',
    'terminationReason',
    'finalWaterReading',
    'finalPowerReading',
  ] as const),
  OmitType(RenewLeaseDto, ['endDate'] as const),
  LeaseTransferPlanDto,
) {
  @ApiProperty({
    description: '原房水表终读数（吨），用于尾期水费结算',
    minimum: 0,
  })
  @IsNumber()
  @Min(0)
  finalWaterReading: number;

  @ApiProperty({
    description: '原房电表终读数（度），用于尾期电费结算',
    minimum: 0,
  })
  @IsNumber()
  @Min(0)
  finalPowerReading: number;

  @ApiProperty({ description: '新房水表起始读数（吨）', minimum: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialWaterReading: number;

  @ApiProperty({ description: '新房电表起始读数（度）', minimum: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  initialPowerReading: number;

  @IsDateString()
  newEndDate: string;

  /** 经办人已核对的原房结算净额，正数补收，负数退付。 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  expectedNetAmount?: number;

  /** 新约房租押金，和原房可用押金的差额计入本次收退。 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  roomDepositAmount?: number;

  /** 双方协商的换房费用（元），计入原房结算。缺省或为零时不收费。 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  transferFeeAmount?: number;
}

export class TransferSettlementPreviewDto extends PickType(TransferLeaseDto, [
  'handoverDate',
  'finalWaterReading',
  'finalPowerReading',
  'damageDeduction',
  'extraFees',
  'keyRefundAmount',
  'roomDepositAmount',
  'transferFeeAmount',
] as const) {}

export class TransferSettlementQuoteDto {
  /** 新约押金减去原房可用押金，正数补收、负数退回。 */
  roomDepositDifference: number;

  /** 原房租金按退租日折算的差额。 */
  rentAdjustmentAmount: number;

  /** 正数向租客补收，负数退给租客，零表示两清。 */
  netAmount: number;
}
