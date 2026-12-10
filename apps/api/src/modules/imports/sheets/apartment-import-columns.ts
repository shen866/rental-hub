import {
  apartmentLeaseDefaults,
  legacyFeeDefaults,
} from '../billing/apartment-lease-defaults';
import { ImportColumnDescriptor } from '../types/history-row.type';

/**
 * 「公寓台账」列定义（顺序即模板列顺序），模板下载、解析与在线编辑字段白名单共用。
 * 一行 = 一套公寓 + 一份拿房合同：公寓按编号优先查找（其次按名称），编号在批内唯一，
 * 复用已有公寓时回填编号；房东按名称匹配或建档，拿房合同按在约接管（结束日期须晚于今天），
 * 押金按已付登记。不支持递增档位与免租月数换算，需要这些的走拿房签约流程。
 */
export const APARTMENT_IMPORT_COLUMNS: ImportColumnDescriptor[] = [
  { header: '公寓编号', field: 'apartmentCode', systemManaged: true },
  { header: '公寓名称', field: 'apartmentName', required: true },
  { header: '公寓地址', field: 'address', note: '新建公寓时必填。' },
  { header: '房东姓名', field: 'landlordName', required: true },
  { header: '房东手机号', field: 'landlordPhone' },
  { header: '合同开始日期', field: 'startDate', date: true, required: true },
  { header: '合同结束日期', field: 'endDate', date: true, required: true },
  {
    header: '实际接管日',
    field: 'takenOverOn',
    date: true,
    note: '留空时按确认迁入日登记。',
  },
  { header: '整租租金', field: 'rentAmount', numeric: true, required: true },
  { header: '付款周期', field: 'rentCycle' },
  {
    header: '下次出账日',
    field: 'nextBillingDate',
    date: true,
    systemManaged: true,
  },
  {
    header: '账单已结清月份',
    field: 'settledThroughMonth',
    note: '填写所有账单均已结清的最后一个月（YYYY-MM），从次月按合同出账。填「尚未结清」从首期开始，留空按迁入日接续。',
  },
  { header: '每期付款日', field: 'paymentDay', numeric: true },
  { header: '起收租日期', field: 'rentStartDate', date: true },
  { header: '递增规则JSON', field: 'escalations' },
  { header: '付房东押金', field: 'depositAmount', numeric: true },
  { header: '房东押金实际余额', field: 'depositPaidAmount', numeric: true },
  ...legacyFeeDefaults.map(([field, , label]) => ({
    field,
    header: '租客通用' + label,
    numeric: true,
    systemManaged: true,
  })),
  ...apartmentLeaseDefaults.map(([field, , label]) => ({
    header: '租客通用' + label,
    field,
    numeric: true,
    note: '同公寓租约留空时使用，租约可单独填写。',
  })),
];
