import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/**
 * 退租请求（lease.terminate，§5.3）：
 * 验收信息 + 终表读数；尾期租金按天折算、尾期水电按读数实算、损坏扣款落尾期账单。
 */
export class TerminateLeaseDto {
  /** 验收说明 */
  @IsOptional()
  @IsString()
  inspectionNote?: string;

  /** 验收确认的损坏扣款（以 BillItem(OTHER) 落尾期账单，随账单参与押金抵扣） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  damageDeduction?: number;

  /** 退租日（缺省今天，YYYY-MM-DD） */
  @IsOptional()
  @IsDateString()
  terminateDate?: string;

  /** 终表水表读数（尾期水电实算依据） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  finalWaterReading?: number;

  /** 终表电表读数 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  finalPowerReading?: number;

  /** 押金余款退回方式（有余款可退时缺省为 BANK_TRANSFER） */
  @IsOptional()
  @IsEnum(PaymentMethod)
  refundMethod?: PaymentMethod;
}
