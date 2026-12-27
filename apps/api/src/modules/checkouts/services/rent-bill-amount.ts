import { addMoney } from '../../../common/utils/money.util';
import { Bill } from '../../bills/entities/bill.entity';
import { requireBillAmount } from '../../bills';

/** 差额单沿用原费用周期；退租按调整后的周期总额折算，避免重复退还。 */
export const rentBillAmount = (bill: Bill, bills: Bill[]): number =>
  addMoney(
    requireBillAmount(bill),
    ...bills
      .filter(
        (item) =>
          item.adjustmentType &&
          item.category === bill.category &&
          item.adjustsBillId === bill.id,
      )
      .map((item) => rentBillAmount(item, bills)),
  );
