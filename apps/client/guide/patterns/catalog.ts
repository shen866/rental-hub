type PatternPart = {
  name: string;
  role: string;
  path: string;
};

export type Pattern = {
  id: string;
  title: string;
  summary: string;
  capabilities: string[];
  when: string[];
  rules: string[];
  parts: PatternPart[];
  aliases?: string[];
};

const pagePaths: Record<string, string> = {
  ApartmentSummary: 'src/pages/rooms/ApartmentSummary.tsx',
  RoomOptions: 'src/pages/rooms/RoomOptions.tsx',
  CashRecovery: 'src/pages/bills/CashRecovery.tsx',
};

function part(name: string, role: string): PatternPart {
  return {
    name,
    role,
    path: pagePaths[name] ?? 'src/components/business/' + name + '.tsx',
  };
}

export const patterns: Pattern[] = [
  {
    id: 'pattern-write',
    title: '表单提交与错误处理',
    summary:
      'OperatingAction 统一处理提交确认、重复点击保护和请求状态。提交成功后刷新数据，失败时保留输入供用户核对。',
    capabilities: [
      '确认发生在提交之前；确认中或提交中，输入与关闭入口保持锁定，重复点击不会再次提交。',
      '已知业务失败用短提示并保留输入；结果不明确时保留刷新核对入口，不诱导再次提交。',
      'OperatingAction 自动重新进入经营会话、生成本次请求标识、刷新查询并提示成功。',
      'ActionError 负责展示调用方给出的错误和重试入口，错误如何分类由 OperationError 决定。',
    ],
    when: [
      '需要提交经营数据，并要确认对象、防止重复写入或跟踪提交结果时。',
      '表单提交使用 OperatingAction，调用方提供业务字段和写入函数。',
      '读取或范围校验失败使用 Notice；提交失败和结果不明确使用 OperationError。',
    ],
    rules: [
      '确认发生在提交前；提交期间锁定输入与关闭入口。失败保留输入，成功后清空或返回原详情。',
      '已知业务失败按短提示处理；结果不明确时必须提供刷新核对入口，不能直接让用户再次提交。',
      'ActionError 只展示调用方给出的错误和重试入口；错误分类和刷新策略由 OperationError 负责。',
      '表单字段、校验和提交使用同一份数据口径，不在组件内重做业务判断。',
    ],
    parts: [
      part('OperatingAction', '经营会话、请求标识、刷新与成功反馈'),
      part('OperationError', '提交错误分类与刷新核对入口'),
      part('ActionError', '错误信息和可选重试的展示片段'),
      part('Notice', '读取失败、权限变化和不可用范围提示'),
    ],
    aliases: ['ActionError'],
  },
  {
    id: 'pattern-summary',
    title: '详情摘要',
    summary:
      '在详情或经营首页顶部，用一块有色摘要区域交代对象、状态和关键数字。摘要本身不解释业务规则，数据、标签和操作权限都由调用方提供。',
    capabilities: [
      'DetailSummary 统一业务主题色、图标、标题、状态、说明和指标插槽，不解释业务数据。',
      'SummaryActions 收到只读内容时自行打开并管理 Drawer；编辑只上报意图，由调用方接管表单。',
      'LeaseAmounts 统一三列指标的排版，未授权或缺失的金额显示占位符。',
      'Brief 用四个业务主题统一经营概览卡的强调色。',
    ],
    when: [
      '详情页需要先让用户识别对象、判断状态并看到关键指标时。',
      '经营首页需要一张只概括本期情况的指标卡时使用 Brief。',
      '摘要右上角只提供查看完整档案或编辑对象基本信息的图标入口。',
    ],
    rules: [
      '一个页面原则上只有一张核心摘要；不要用多张同色摘要并列分担同一对象的信息。',
      '摘要内只放查看档案和编辑基本信息入口；收款、退房、调整等业务办理留在摘要外的操作区。',
      'DetailSummary 接收业务已确定的状态和数字；LeaseAmounts 接收已格式化金额，不重新计算或解释权限。',
      'Brief 与 DetailSummary 分别服务经营概览和对象详情，不叠加使用；LeaseAmounts 依赖摘要的反白表面，不能拆到普通卡片中独立使用。',
    ],
    parts: [
      part('DetailSummary', '详情对象、状态与指标的统一摘要表面'),
      part('SummaryActions', '查看内容自动开抽屉，编辑入口只上报意图'),
      part('LeaseAmounts', '摘要内的租金、押金和待收指标条'),
      part('Brief', '经营首页的业务主题指标卡'),
    ],
    aliases: [
      'DetailSummary',
      'SummaryActions',
      'LeaseAmounts',
      'Brief',
      'ListingRent',
    ],
  },
  {
    id: 'pattern-room',
    title: '房态与选房',
    summary:
      '房态矩阵面向按楼层快速查看和批量点选；选房器面向跨公寓的搜索和筛选。两者都以稳定 ID 选择对象，房态始终同时提供文字，不只依赖颜色。',
    capabilities: [
      'Matrix 按楼层和列位置排列房间，楼层头表达全选、部分选中和未选状态。',
      'Matrix、Picker 和 RoomOptions 只上报选择；选中集合由页面拥有，搜索或筛选不会改变已选 ID。',
      'Picker 把关键词、公寓和楼层筛选、分组结果和键盘选择组合成一个选房任务。',
      '房态同时进入文字和可访问名称；MiniMatrix 只是辅助技术的装饰缩略，不能代替可操作的 Matrix。',
    ],
    when: [
      '批量调整房态或按楼层点选房间时使用 Matrix，并用 RoomMarkers 标记预订等变化。',
      '需要在多个公寓中按关键词、公寓或楼层查找房间时使用 Picker。',
      '公寓卡需要状态缩略、图例或房间多选时，分别使用 MiniMatrix、RoomStatusTag 和 RoomOptions。',
    ],
    rules: [
      '选中结果由调用方持有；筛选、排序和切换公寓不改变已选 ID。Matrix 和 Picker 只上报本次选择。',
      'Matrix 的每个房间格都包含房号和文字房态；MiniMatrix 只是辅助技术的装饰缩略，不能代替可操作的 Matrix 或唯一的房态说明。',
      'PickerSearch 是 Picker 的搜索和公寓筛选组成，只有已有独立结果列表时才直接复用。',
      'ApartmentSummary 和 RoomOptions 属于页面共享片段，页面负责它们的数据和选中状态。',
    ],
    parts: [
      part('Matrix', '按楼层排列、支持楼层全选和半选状态的房态矩阵'),
      part('RoomMarkers', '房态格内的预订或变动短标记'),
      part('RoomStatusTag', '房态图例和详情的文字标签'),
      part('MiniMatrix', '公寓卡内的装饰性房态缩略图'),
      part('Picker', '可搜索、按公寓和楼层筛选的选房器'),
      part('PickerSearch', '选房器的搜索、公寓范围和附加筛选栏'),
      part('RoomOptions', '工单或批量建房的房间多选'),
      part('ApartmentSummary', '公寓规模和出租情况摘要'),
    ],
    aliases: [
      'ApartmentSummary',
      'RoomStatusTag',
      'Matrix',
      'MiniMatrix',
      'RoomMarkers',
      'RoomOptions',
      'Picker',
      'PickerSearch',
    ],
  },
  {
    id: 'pattern-accounting',
    title: '收付、抄表与结算',
    summary:
      '财务和租约交接任务由一组业务字段预设和核对片段组成：金额、方式、读数、原因进入表单，结算明细只展示服务端已经确定的结果。',
    capabilities: [
      '统一金额的元单位和两位小数、收付方式必选、读数允许为零、原因不得只填空白。',
      '固定提交字段名：amount、method、water、power、reason，调用方直接按 FormData 读取。',
      'SettlementBreakdown 以 net 为净额，不用页面上的明细重新计算。',
      'CashRecovery 在原公寓按原请求号核对原交易，不创建新的收付款。',
    ],
    when: [
      '登记收付款、退款、押金或调整费用时，组合使用 Amount、PaymentMethodField 和 Reason。',
      '入住交底或退房抄表时使用 ReadingFields，字段名必须与提交 DTO 一致。',
      '退房或换房结算时使用 SettlementBreakdown；收付款结果不明确时进入 CashRecovery。',
    ],
    rules: [
      'Amount 按元录入且所有金额共用同一校验口径；不要再用普通输入框另写一套金额规则。',
      'PaymentMethodField 要求用户选择实际收付方式；ReadingFields 允许读数为零，字段名由调用方的提交契约决定，Reason 必填且不为空白。',
      'SettlementBreakdown 的净额和正负号来自服务端结算结果，界面不自行重算；不要用它承载普通账单列表。',
      'CashRecovery 只处理原交易结果不明确的核对路径，不替代提交错误提示，也不参与正常收付成功流程。',
    ],
    parts: [
      part('SettlementBreakdown', '展示分项，并直接采用服务端给定的净额'),
      part('Amount', '按元录入、两位小数和最低值校验的金额字段'),
      part('PaymentMethodField', '必须明确选择实际收付渠道'),
      part('ReadingFields', '交底或抄表的水电读数输入，允许为零'),
      part('Reason', '变更或撤销的必填原因，禁止只填空白'),
      part('CashRecovery', '沿原请求号核对原交易结果'),
    ],
    aliases: [
      'ReadingFields',
      'SettlementBreakdown',
      'PaymentMethodField',
      'Amount',
      'CashRecovery',
      'Reason',
      'MethodField',
    ],
  },
];

export function findPattern(hash: string) {
  return patterns.find(
    (pattern) =>
      pattern.id === hash || pattern.aliases?.includes(hash) === true,
  );
}
