import { Transform } from 'class-transformer';
import { IsMobilePhone, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ContactPhoneDto {
  /** 联系手机号，传 null 或空字符串可清除 */
  @ApiPropertyOptional({ type: String, nullable: true })
  @Transform(({ value }: { value: unknown }) => (value === '' ? null : value))
  @IsOptional()
  @IsMobilePhone('zh-CN')
  phone?: string | null;
}
