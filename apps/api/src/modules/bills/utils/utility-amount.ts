import { mulMoney } from '../../../common/utils/money.util';
import { meterUsage } from '../../apartments';

/** 应收金额按累计读数差与租约单价计算。 */
export function utilityAmount(
  previous: number | null,
  current: number,
  unitPrice: number,
) {
  return mulMoney(meterUsage(previous, current), unitPrice);
}
