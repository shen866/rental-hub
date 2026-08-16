/** 生成到期应付的结果 */
export class GenerateExpensesResultDto {
  /** 参与生成的拿房合同数 */
  masterLeaseCount: number;

  /** 新生成的应付 id 列表 */
  expenseIds: string[];
}
