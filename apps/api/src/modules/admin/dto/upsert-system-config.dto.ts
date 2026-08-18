import { IsDefined, IsOptional, IsString } from 'class-validator';

/** 设置系统配置请求（key 在路径中，不存在则创建） */
export class UpsertSystemConfigDto {
  /** 配置值（任意 JSON） */
  @IsDefined()
  value: unknown;

  @IsOptional()
  @IsString()
  description?: string;
}
