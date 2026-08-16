/** 按租约生成到期账单的结果 */
export class GenerateBillsResultDto {
  /** 参与生成的租约数 */
  leaseCount: number;

  /** 新生成的账单 id 列表 */
  billIds: string[];
}
