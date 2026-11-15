import type { InvestmentInputs } from './calc';

export function scenarioToInputs<T extends { name: string }>(scenario: T) {
  const { name, ...inputs } = scenario;
  return { ...inputs, projectName: name } satisfies InvestmentInputs;
}
