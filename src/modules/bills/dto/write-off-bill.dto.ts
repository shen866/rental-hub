import { IsNotEmpty, IsString } from 'class-validator';

/** 核销请求：确认收不回的尾账转 WRITTEN_OFF（保留应收事实，note 作审计留痕） */
export class WriteOffBillDto {
  /** 核销原因（审计 note，必填） */
  @IsString()
  @IsNotEmpty()
  note: string;
}
