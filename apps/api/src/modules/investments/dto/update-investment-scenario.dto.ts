import { PartialType } from '@nestjs/swagger';
import { CreateInvestmentScenarioDto } from './create-investment-scenario.dto';

/** 更新投资测算方案请求（全部字段可选） */
export class UpdateInvestmentScenarioDto extends PartialType(
  CreateInvestmentScenarioDto,
) {}
