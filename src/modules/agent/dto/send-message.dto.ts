import { IsNotEmpty, IsString } from 'class-validator';

/** 发送消息请求 */
export class SendMessageDto {
  @IsString()
  @IsNotEmpty()
  content: string;
}
