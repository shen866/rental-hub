import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** 收款冲正请求：冲正原因必填，作为红冲流水备注一并留痕 */
export class ReversePaymentDto {
  @IsString()
  @IsNotEmpty({ message: '请填写冲正原因' })
  @MaxLength(200)
  note: string;
}
