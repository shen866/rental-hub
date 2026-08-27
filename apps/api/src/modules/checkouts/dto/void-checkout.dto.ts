import { IsNotEmpty, IsString } from 'class-validator';

/** 作废结算请求（必填原因，留痕） */
export class VoidCheckoutDto {
  @IsString()
  @IsNotEmpty()
  reason: string;
}
