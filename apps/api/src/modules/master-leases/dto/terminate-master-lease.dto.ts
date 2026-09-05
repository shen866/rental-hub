import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
} from 'class-validator';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/**
 * 退房请求（masterLease.terminate）：
 * 验收信息 + 可选的现场补付；结不清的应付差额转入 Settlement.outstandingAmount。
 */
export class TerminateMasterLeaseDto {
  /** 验收说明 */
  @IsOptional()
  @IsString()
  inspectionNote?: string;

  /** 房东验收确认的损坏扣款（从押金中扣减） */
  @IsOptional()
  @IsNumber()
  @Min(0)
  damageDeduction?: number;

  /** 现场结清应付的付款金额（按账期从旧到新分摊） */
  @IsOptional()
  @IsNumber()
  @IsPositive({ message: '付款金额必须大于 0' })
  paymentAmount?: number;

  /** 付款方式（paymentAmount 必填） */
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  /** 押金回收方式（有押金可回收时缺省为 BANK_TRANSFER） */
  @IsOptional()
  @IsEnum(PaymentMethod)
  recoverMethod?: PaymentMethod;
}
