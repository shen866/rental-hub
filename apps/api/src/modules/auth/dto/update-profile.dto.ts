import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateProfileDto {
  @IsString() @Matches(/\S/) @MaxLength(100) username: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '仅用于联系，留空可清除，不改变已验证账号',
  })
  @IsOptional()
  @Matches(/^1[3-9]\d{9}$/)
  phone?: string | null;
}
