import {
  ArrayNotEmpty,
  IsArray,
  IsOptional,
  IsString,
} from 'class-validator';

/** 从模板克隆角色请求（均可选，缺省继承模板） */
export class CloneRoleTemplateDto {
  /** 新角色名称（缺省「模板名（克隆）」） */
  @IsOptional()
  @IsString()
  name?: string;

  /** 新角色描述 */
  @IsOptional()
  @IsString()
  description?: string;

  /** 权限串数组（缺省继承模板权限组合） */
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  permissions?: string[];
}
