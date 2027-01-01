import { ImportColumnDescriptor } from '../types/history-row.type';

/**
 * 「租约台账」列定义（顺序即模板列顺序），模板下载、导出、解析与在线编辑字段白名单共用。
 * 租约编号留空表示新增租约（系统自动生成编号），填写表示按编号更新已迁入租约。
 * 公寓编号优先匹配同文件「公寓台账」行（同事务先落公寓），其次数据库已迁入公寓的编号。
 */
export const IMPORT_COLUMNS: ImportColumnDescriptor[] = [
  { header: '房间号', field: 'roomNo', required: true },
  { header: '租客姓名', field: 'tenantName' },
  { header: '租客手机号', field: 'tenantPhone' },
  { header: '租约开始日期', field: 'startDate', date: true, required: true },
  { header: '租约结束日期', field: 'endDate', date: true },
  {
    header: '到期自动续租',
    field: 'autoRenew',
    note: '新增时填写是或否，留空默认是。',
  },
  { header: '租金', field: 'rentAmount', numeric: true, required: true },
  {
    header: '付款周期',
    field: 'rentCycle',
    note: '月付，新增时默认月付。',
  },
  { header: '每期付款日', field: 'paymentDay', numeric: true },
  {
    header: '账单已结清月份',
    field: 'settledThroughMonth',
    note: '填写所有账单均已结清的最后一个月（YYYY-MM），从次月按合同出账。填「尚未结清」从首期开始，留空按迁入日接续。',
  },
  { header: '房租押金', field: 'depositAmount', numeric: true },
  {
    header: '当前钥匙押金',
    field: 'keyDepositAmount',
    numeric: true,
    note: '截至迁入日仍应持有的钥匙押金，已扣除已退及已扣部分。实际收取不足时另填实际余额。',
  },
  {
    header: '持有钥匙数',
    field: 'keyHolding',
    numeric: true,
    note: '填当前把数，0 表示已全部退还，留空表示未知。',
  },
  {
    header: '水费单价',
    field: 'waterUnitPrice',
    numeric: true,
    note: '留空使用公寓通用单价。',
  },
  {
    header: '水表上期读数',
    field: 'waterBaseline',
    numeric: true,
    required: true,
  },
  {
    header: '电费单价',
    field: 'powerUnitPrice',
    numeric: true,
    note: '留空使用公寓通用单价。',
  },
  {
    header: '电表上期读数',
    field: 'powerBaseline',
    numeric: true,
    required: true,
  },
  { header: '管理费（元/月）', field: 'monthlyManagementFee', numeric: true },
  { header: '卫生费（元/月）', field: 'monthlySanitationFee', numeric: true },
  {
    header: '网费（元/月）',
    field: 'monthlyNetworkFee',
    numeric: true,
    note: '填写每月金额，按租金周期出账。',
  },
  {
    header: '租约编号',
    field: 'leaseRef',
    systemManaged: true,
    note: '更新已迁入租约时填写。',
  },
  {
    header: '新建租约编号',
    field: 'newLeaseRef',
    systemManaged: true,
    note: '新增时可保留来源编号，留空由系统分配。期初应收按此编号关联。',
  },
  {
    header: '公寓编号',
    field: 'apartmentCode',
    systemManaged: true,
    note: '默认使用本文件的公寓编号。',
  },
  {
    header: '下次出账日',
    field: 'nextBillingDate',
    date: true,
    systemManaged: true,
  },
  {
    header: '押金实际余额',
    field: 'depositPaidAmount',
    systemManaged: true,
    numeric: true,
  },
  {
    header: '钥匙押金实际余额',
    field: 'keyDepositPaidAmount',
    systemManaged: true,
    numeric: true,
  },
  { header: '来源租客标识', field: 'sourceTenantId', systemManaged: true },
  { header: '已结算租约状态', field: 'settledStatus', systemManaged: true },
  { header: '租约交接状态', field: 'handoverState', systemManaged: true },
  { header: '换房预约JSON', field: 'transferPlan', systemManaged: true },
  { header: '退租意向JSON', field: 'checkoutPlan', systemManaged: true },
];

/** 读取旧工作簿与系统导出中的历史约定。空白模板不展示这些列。 */
export const legacyLeaseColumns: ImportColumnDescriptor[] = [
  {
    header: '卫生费',
    field: 'sanitationFee',
    numeric: true,
    systemManaged: true,
  },
  { header: '网费', field: 'networkFee', numeric: true, systemManaged: true },
  {
    header: '管理费',
    field: 'managementFee',
    numeric: true,
    systemManaged: true,
  },
  { header: '紧急联系人', field: 'emergencyContact', systemManaged: true },
  { header: '其他周期费用JSON', field: 'additionalFees', systemManaged: true },
  {
    header: '合同外月费约定JSON',
    field: 'serviceAgreements',
    systemManaged: true,
  },
  {
    header: '网费最后使用日',
    field: 'networkStopDate',
    systemManaged: true,
    date: true,
  },
  {
    header: '网费已出账至日期',
    field: 'networkPrepaidThrough',
    systemManaged: true,
    date: true,
  },
];
