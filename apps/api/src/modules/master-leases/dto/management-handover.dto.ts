import { IsString, IsOptional, MaxLength, Matches } from 'class-validator';

export class ManagementHandoverDto {
  /** 实际接手房东姓名。 */
  @IsString() @Matches(/\S/) @MaxLength(100) recipient: string;
  /** 欠租、预收及押金的交割约定。 */
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}
