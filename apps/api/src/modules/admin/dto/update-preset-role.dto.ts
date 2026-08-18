import { IsArray, IsNotEmpty, IsOptional, IsString } from 'class-validator';

/** 更新系统预置角色请求 */
export class UpdatePresetRoleDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @IsString({ each: true })
  permissions: string[];
}
