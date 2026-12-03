import { ImportColumnDescriptor } from './types/history-row.type';

/**
 * 「租约台账」列定义（顺序即模板列顺序），模板下载、导出、解析与在线编辑字段白名单共用。
 * 租约编号留空表示新增租约（系统自动生成编号），填写表示按编号更新已迁入租约。
 * 公寓编号优先匹配同文件「公寓台账」行（同事务先落公寓），其次数据库已迁入公寓的编号。
 */
export const IMPORT_COLUMNS: ImportColumnDescriptor[] = [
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
    header: '付款周期',
    field: 'rentCycle',
    note: '月付、季付或年付，新增时默认月付。',
  },
  {
    header: '公寓编号',
    field: 'apartmentCode',
    systemManaged: true,
    note: '默认使用本文件的公寓编号。',
  },
  { header: '房间号', field: 'roomNo', required: true },
  { header: '租客姓名', field: 'tenantName' },
  { header: '租客手机号', field: 'tenantPhone' },
  { header: '紧急联系人', field: 'emergencyContact' },
  {
    header: '下次出账日',
    field: 'nextBillingDate',
    date: true,
    systemManaged: true,
  },
  {
    header: '已出账至月份',
    field: 'billedThroughMonth',
    note: '填写 YYYY-MM（含该月）或「尚未出账」。尚未出账从合同首期开始；留空按迁入日接续。',
  },
  { header: '每期付款日', field: 'paymentDay', numeric: true },
  { header: '租约开始日期', field: 'startDate', date: true, required: true },
  { header: '租约结束日期', field: 'endDate', date: true },
  { header: '租金', field: 'rentAmount', numeric: true, required: true },
  { header: '管理费', field: 'managementFee', numeric: true },
  {
    header: '网费',
    field: 'networkFee',
    numeric: true,
    note: '原台账每个付款周期的网费。迁入后除以付款周期月数，按月收费。',
  },
  { header: '卫生费', field: 'sanitationFee', numeric: true },
  { header: '房租押金', field: 'depositAmount', numeric: true },
  {
    header: '押金实际余额',
    field: 'depositPaidAmount',
    systemManaged: true,
    numeric: true,
  },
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
    header: '钥匙押金实际余额',
    field: 'keyDepositPaidAmount',
    systemManaged: true,
    numeric: true,
  },
  {
    header: '水费单价',
    field: 'waterUnitPrice',
    numeric: true,
    note: '留空使用公寓通用单价。',
  },
  {
    header: '电费单价',
    field: 'powerUnitPrice',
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
    header: '电表上期读数',
    field: 'powerBaseline',
    numeric: true,
    required: true,
  },
  {
    header: '其他周期费用JSON',
    field: 'additionalFees',
    note: '新增时填写其他随租金收取的费用，例如 [{"name":"电梯费","amount":20}]。',
  },
  {
    header: '到期自动续租',
    field: 'autoRenew',
    note: '新增时填写是或否，留空默认是。',
  },
  {
    header: '合同外月费约定JSON',
    field: 'serviceAgreements',
    note: '每项保留名称、月价、开停日期、预付截止日与下期序号。',
  },
  { header: '来源租客标识', field: 'sourceTenantId', systemManaged: true },
  { header: '已结算租约状态', field: 'settledStatus', systemManaged: true },
  { header: '租约交接状态', field: 'handoverState', systemManaged: true },
  { header: '退租意向JSON', field: 'checkoutPlan', systemManaged: true },
  { header: '网费最后使用日', field: 'networkStopDate', date: true },
  {
    header: '网费已出账至日期',
    field: 'networkPrepaidThrough',
    date: true,
    note: '含当日，留空按原租金账期接续。',
  },
];
