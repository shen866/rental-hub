import { BadRequestException } from '@nestjs/common';
import { addMoney, mulMoney, subMoney } from '../../../common/utils/money.util';
import {
  MeterTransitionDto,
  MeterTransitionKind,
} from '../dto/meter-transition.dto';

type Reading = { value: number; usageOffset?: number };

/** 累计计量读数：保留原始表盘值，通过衔接量跨越换表/回零。 */
export const billingValue = (reading: Reading) =>
  addMoney(reading.value, reading.usageOffset ?? 0);

/** 水电统一按实际读数差乘单价，拒绝未登记的倒表。 */
export function utilityAmount(
  previous: number | null,
  current: number,
  unitPrice: number,
) {
  if (previous == null)
    throw new BadRequestException('缺少起始读数，请先补录上期或入住读数');
  const usage = subMoney(current, previous);
  if (usage < 0)
    throw new BadRequestException(
      '本期读数不能小于上期读数，请先登记换表或回零',
    );
  return mulMoney(usage, unitPrice);
}

/** 计算本次衔接量，不改写历史表盘读数。 */
export function nextUsageOffset(
  previous: Reading | null,
  value: number,
  transition?: MeterTransitionDto,
) {
  if (!transition) {
    if (previous) utilityAmount(previous.value, value, 1);
    return previous?.usageOffset ?? 0;
  }
  if (!transition.reason.trim())
    throw new BadRequestException('换表或回零必须填写原因');
  if (previous) utilityAmount(previous.value, transition.oldFinalValue, 1);
  utilityAmount(transition.newInitialValue, value, 1);
  if (
    transition.kind === MeterTransitionKind.RESET &&
    transition.newInitialValue !== 0
  ) {
    throw new BadRequestException('回零后的起始读数必须为 0');
  }
  return addMoney(
    previous?.usageOffset ?? 0,
    subMoney(transition.oldFinalValue, transition.newInitialValue),
  );
}
