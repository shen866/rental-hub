/** 固定支出（房租）汇总：应付 / 已付 */
export class RentExpenseSummaryDto {
  /** 应付合计（元，两位小数） */
  payable: string;

  /** 已付合计（元，两位小数） */
  paid: string;
}

/** 实际支付汇总（水电 / 其他支出） */
export class PaidExpenseSummaryDto {
  /** 实际支付合计（元，两位小数） */
  paid: string;
}

/** 支出汇总（按类别，某账期） */
export class ExpenseSummaryResponseDto {
  /** 账期（YYYY-MM） */
  period: string;

  /** 固定支出（房租）：应付 / 已付 */
  rent: RentExpenseSummaryDto;

  /** 水电支出：实际支付（账期内付款且未被红冲的流水） */
  utility: PaidExpenseSummaryDto;

  /** 其他支出（手工支出）：实际支付（账期内付款且未被红冲的流水） */
  other: PaidExpenseSummaryDto;
}
