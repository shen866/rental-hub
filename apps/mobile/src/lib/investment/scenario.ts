import type { InvestmentScenarioDto } from '@rental-hub/api-client';
import type { InvestmentInputs } from './calc';

export function scenarioToInputs(scenario: InvestmentScenarioDto) {
  const { name, ...inputs } = scenario;
  return { ...inputs, projectName: name } satisfies InvestmentInputs;
}
