import { IsOptional, IsString, IsUUID } from 'class-validator';

/** 创建会话请求 */
export class CreateConversationDto {
  @IsUUID()
  agentId: string;

  @IsOptional()
  @IsString()
  title?: string;
}
