import type { ImportColumnDescriptor } from './types/history-row.type';

/** 每组从指定字段开始，分组顺序沿用业务表列序，自定义月费紧跟标准月费。 */
export const detailSections: Record<string, Record<string, string>> = {
  租约台账: {
    roomNo: '房间与租客\n每份在住租约填一行，房间号保留前导零',
    startDate: '租期与租金\n按合同填写起止日、每期租金及付款周期',
    settledThroughMonth:
      '账务与钥匙交接\n填最后全部收齐的月份、押金和持有钥匙数，从次月接续出账',
    waterUnitPrice: '水电计费\n逐表核对单价和上期读数，单价留空沿用公寓标准',
    monthlyManagementFee: '附加月费\n按月填金额。新增费用在右侧第 2 行填费用名',
  },
  出租单元: {
    roomNo: '房间与户型\n每间房一行，按实际户型填数量',
    status: '房态交接\n按接管时的房态填写相关日期',
  },
  账单: {
    direction: '账单归属\n应收填房间号，应付留空',
    sourceBillName: '费用与账期\n按原账单填写费用和所属账期',
    amount: '结清记录\n仅录入已全额收付的账单，可补录当月',
  },
};

/** 从模板的分组起始列和可编辑列生成在线表单；月费提示使用对应的线上操作。 */
export function detailFormSections(
  sheet: string,
  columns: ImportColumnDescriptor[],
) {
  const groups: { title: string; note: string; fields: string[] }[] = [];
  for (const column of columns) {
    if (column.systemManaged) continue;
    const caption = detailSections[sheet][column.field];
    if (caption) {
      const [title, hint] = caption.split('\n');
      const note =
        column.field === 'monthlyManagementFee'
          ? '按月填金额。其他费用点「添加自定义月费」，填写费用名称和每月金额。'
          : hint;
      groups.push({ title, note, fields: [] });
    }
    groups.at(-1)!.fields.push(column.field);
  }
  return groups;
}
