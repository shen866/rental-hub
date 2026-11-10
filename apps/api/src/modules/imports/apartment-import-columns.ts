import { ImportColumnDescriptor } from './types/history-row.type';

/**
 * 「公寓台账」列定义（顺序即模板列顺序），模板下载、解析与在线编辑字段白名单共用。
 * 一行 = 一套公寓 + 一份拿房合同：公寓按编号优先查找（其次按名称），编号在批内唯一，
 * 复用已有公寓时回填编号；房东按名称匹配或建档，拿房合同按在约接管（结束日期须晚于今天），
 * 押金按已付登记，总表基线接续水电。不支持递增档位与免租月数换算，需要这些的走拿房签约流程。
 */
export const APARTMENT_IMPORT_COLUMNS: ImportColumnDescriptor[] = [
  { header: '公寓编号', field: 'apartmentCode', required: true },
  { header: '公寓名称', field: 'apartmentName', required: true },
  { header: '公寓地址', field: 'address' },
  { header: '计费模式', field: 'pricingMode', required: true },
  { header: '房东姓名', field: 'landlordName', required: true },
  { header: '房东手机号', field: 'landlordPhone' },
  { header: '合同开始日期', field: 'startDate', date: true, required: true },
  { header: '合同结束日期', field: 'endDate', date: true, required: true },
  { header: '整租租金', field: 'rentAmount', numeric: true, required: true },
  { header: '付款周期', field: 'rentCycle' },
  { header: '每期付款日', field: 'paymentDay', numeric: true },
  { header: '起收租日期', field: 'rentStartDate', date: true },
  { header: '递增规则JSON', field: 'escalations' },
  { header: '付房东押金', field: 'depositAmount', numeric: true },
  { header: '房东押金实际余额', field: 'depositPaidAmount', numeric: true },
  { header: '水电结算方式', field: 'utilityBillingMode' },
  { header: '总表水费单价', field: 'waterUnitPrice', numeric: true },
  { header: '总表电费单价', field: 'powerUnitPrice', numeric: true },
  { header: '总表水表读数', field: 'waterBaseline', numeric: true },
  { header: '总表电表读数', field: 'powerBaseline', numeric: true },
  { header: '备注', field: 'note' },
];
