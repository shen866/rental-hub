import { IsString, Matches, MaxLength } from 'class-validator';

export class VoidBillDto {
  /** 作废原因，随费用变更记录保存。 */
  @IsString()
  @Matches(/\S/, { message: '请填写作废原因' })
  @MaxLength(500)
  reason: string;
}
