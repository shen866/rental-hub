import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';

/** 结算时租约下未完成账单（UNPAID/PENDING）的处理方式 */
export enum UnfinishedBillHandling {
  /** 逐个结算：先对每笔未完成账单直接收款（账单正常结算 PAID），结算时校验已全部结清 */
  INDIVIDUAL = 'INDIVIDUAL',
  /** 统一结算：结算时所有未完成账单统一核销（WRITTEN_OFF），备注「退租统一结算」 */
  UNIFIED = 'UNIFIED',
}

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

  /**
   * 结算时未完成账单处理方式（缺省 UNIFIED）：
   * - INDIVIDUAL：逐个结算——用户已对未完成账单逐笔收款，结算时校验无未完成账单，否则 400；
   * - UNIFIED：统一结算——结算时所有未完成账单核销 WRITTEN_OFF，备注「退租统一结算」。
   */
  @IsOptional()
  @IsEnum(UnfinishedBillHandling)
  unfinishedBillHandling?: UnfinishedBillHandling;
}
