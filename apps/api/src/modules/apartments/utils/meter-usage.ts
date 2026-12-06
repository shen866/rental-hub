import { BadRequestException } from '@nestjs/common';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import {
  MeterTransitionDto,
  MeterTransitionKind,
} from '../dto/meter-transition.dto';

type Reading = { value: number; usageOffset?: number };

/** 累计计量读数：保留原始表盘值，通过衔接量跨越换表/回零。 */
export const billingValue = (reading: Reading) =>
  addMoney(reading.value, reading.usageOffset ?? 0);

/** 计算连续用量，倒表须有对应的换表或回零记录。 */
export function meterUsage(previous: number | null, current: number) {
  if (previous == null)
    throw new BadRequestException('缺少起始读数，请先补录上期或入住读数');
  const usage = subMoney(current, previous);
  if (usage < 0)
    throw new BadRequestException(
      '本期读数不能小于上期读数，请先登记换表或回零',
    );
  return usage;
}

/** 计算本次衔接量，不改写历史表盘读数。 */
export function nextUsageOffset(
  previous: Reading | null,
  value: number,
  transition?: MeterTransitionDto,
) {
  if (!transition) {
    if (previous) meterUsage(previous.value, value);
    return previous?.usageOffset ?? 0;
  }
  if (!transition.reason.trim())
    throw new BadRequestException('换表或回零必须填写原因');
  if (previous) meterUsage(previous.value, transition.oldFinalValue);
  meterUsage(transition.newInitialValue, value);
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
