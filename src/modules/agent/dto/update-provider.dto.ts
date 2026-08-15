import { PartialType } from '@nestjs/mapped-types';
import { CreateProviderDto } from './create-provider.dto';

/** 更新 LLM 提供商请求 */
export class UpdateProviderDto extends PartialType(CreateProviderDto) {}
