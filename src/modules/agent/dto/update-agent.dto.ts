import { PartialType } from '@nestjs/mapped-types';
import { CreateAgentDto } from './create-agent.dto';

/** 更新 Agent 请求 */
export class UpdateAgentDto extends PartialType(CreateAgentDto) {}
