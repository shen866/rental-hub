import { IsObject } from 'class-validator';

/** 在线编辑行：字段 → 新值；值为 null 或空串表示清空该列 */
export class ImportRowSetDto {
  /** 列字段与 新值（字段白名单由服务端按模板列校验） */
  @IsObject()
  set: Record<string, unknown>;
}
