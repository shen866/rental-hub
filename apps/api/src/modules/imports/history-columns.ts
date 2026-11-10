import { ImportColumnDescriptor } from './types/history-row.type';

/**
 * 「租约台账」列定义（顺序即模板列顺序），模板下载、导出、解析与在线编辑字段白名单共用。
 * 租约编号留空表示新增租约（系统自动生成编号），填写表示按编号更新已迁入租约。
 * 公寓编号优先匹配同文件「公寓台账」行（同事务先落公寓），其次数据库已迁入公寓的编号。
 */
export const IMPORT_COLUMNS: ImportColumnDescriptor[] = [
  { header: '租约编号', field: 'leaseRef' },
  { header: '公寓编号', field: 'apartmentCode', required: true },
  { header: '房间号', field: 'roomNo', required: true },
  { header: '租客姓名', field: 'tenantName' },
  { header: '租客手机号', field: 'tenantPhone' },
  { header: '紧急联系人', field: 'emergencyContact' },
  { header: '每期付款日', field: 'paymentDay', numeric: true },
  { header: '租约开始日期', field: 'startDate', date: true, required: true },
  { header: '租约结束日期', field: 'endDate', date: true },
  { header: '租金', field: 'rentAmount', numeric: true, required: true },
  { header: '管理费', field: 'managementFee', numeric: true },
  { header: '网费', field: 'networkFee', numeric: true },
  { header: '卫生费', field: 'sanitationFee', numeric: true },
  { header: '押金', field: 'depositAmount', numeric: true },
  { header: '押金实际余额', field: 'depositPaidAmount', numeric: true },
  { header: '钥匙押金', field: 'keyDepositAmount', numeric: true },
  { header: '钥匙押金实际余额', field: 'keyDepositPaidAmount', numeric: true },
  {
    header: '水费单价',
    field: 'waterUnitPrice',
    numeric: true,
    required: true,
  },
  {
    header: '电费单价',
    field: 'powerUnitPrice',
    numeric: true,
    required: true,
  },
  {
    header: '水表上期读数',
    field: 'waterBaseline',
    numeric: true,
    required: true,
  },
  {
    header: '电表上期读数',
    field: 'powerBaseline',
    numeric: true,
    required: true,
  },
  { header: '备注', field: 'note' },
];
