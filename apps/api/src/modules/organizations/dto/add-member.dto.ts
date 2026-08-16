import { IsMobilePhone, IsUUID } from 'class-validator';

/** 添加成员请求 */
export class AddMemberDto {
  @IsMobilePhone('zh-CN')
  phone: string;

  @IsUUID()
  roleId: string;
}
