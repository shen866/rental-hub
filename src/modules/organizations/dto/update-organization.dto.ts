import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

/** 更新组织请求 */
export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;
}
