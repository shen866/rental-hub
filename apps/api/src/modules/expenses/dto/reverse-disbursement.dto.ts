import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** 付款冲正请求：冲正原因必填，作为红冲流水备注一并留痕 */
export class ReverseDisbursementDto {
  @IsString()
  @IsNotEmpty({ message: '请填写冲正原因' })
  @MaxLength(200)
  note: string;
}
