type PatternPart = {
  name: string;
  role: string;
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

function part(name: string, role: string): PatternPart {
  return {
    name,
    role,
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
      '摘要展示调用方提供的对象信息、状态和关键指标。通过插槽组合只读内容和操作入口。',
    capabilities: [
      'DetailSummary 提供主题色、图标、标题、状态、说明和指标插槽。',
      'SummaryActions 管理只读抽屉，通过回调上报编辑意图。',
      'LeaseAmounts 排列已格式化的指标值，缺失值使用占位符。',
    ],
    when: [
      '用 DetailSummary 标识单个对象，用 Brief 突出一组概览指标。',
      '需要补充只读内容或提供编辑入口时组合 SummaryActions。',
    ],
    rules: [
      '由调用方决定可见内容和可用操作，展示组件不推断权限或补算缺失值。',
      'LeaseAmounts 使用反白文字，放在对比度足够的摘要背景上。',
    ],
    parts: [
      part('DetailSummary', '对象信息与状态'),
      part('SummaryActions', '查看与编辑入口'),
      part('LeaseAmounts', '多列指标'),
      part('Brief', '概览指标卡'),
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
    title: '矩阵与筛选选择',
    summary:
      '矩阵和可搜索列表可以共用一组选中项。调用方按稳定标识管理选择，组件负责渲染与交互。',
    capabilities: [
      'Matrix 按行列排列项目，分组标题区分全选、部分选中和未选。',
      'Picker 组合搜索、筛选、分组结果和键盘选择。',
      'MiniMatrix 提供装饰性缩略图，辅助技术读取独立的文字说明。',
    ],
    when: [
      '需要按位置查看或批量点选时使用 Matrix。',
      '需要按条件定位目标时使用 Picker。已有独立结果列表时可复用 PickerSearch。',
    ],
    rules: [
      '筛选和排序不改变已选标识，切换视图时由调用方传回选中项。',
      '可操作的格子同时提供可见状态文字和可访问名称。缩略图不能替代可操作的矩阵。',
    ],
    parts: [
      part('Matrix', '分组矩阵与批量选择'),
      part('RoomMarkers', '单元格附加标记'),
      part('RoomStatusTag', '状态标签与图例'),
      part('MiniMatrix', '装饰性缩略图'),
      part('Picker', '可搜索的分组选择器'),
      part('PickerSearch', '搜索与筛选栏'),
      part('RoomOptions', '多选片段'),
      part('ApartmentSummary', '对象摘要片段'),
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
    title: '字段组合与结果核对',
    summary:
      '用字段组件收集输入，用只读组件展示返回结果。调用方提供字段约束和结果数据。',
    capabilities: [
      'Amount 和 PaymentMethodField 可通过 name 指定字段名。',
      'ReadingFields 分别接收两个字段名、初始值和下限，required 控制是否必填。',
      'SettlementBreakdown 分别接收明细 items 和汇总值 net。',
    ],
    when: [
      '用 FormData 读取表单时，检查各字段的 name 与提交契约是否一致。',
      '同时展示分项与汇总值时，将两者作为独立参数传入。',
    ],
    rules: [
      '字段校验与提交使用同一套约束。示例中的字段名和取值仅用于演示。',
      '展示组件直接使用传入的汇总值，不根据可见明细重新计算。',
      'CashRecovery 是示例引用的专用片段，通用提交错误使用 OperationError。',
    ],
    parts: [
      part('SettlementBreakdown', '只读分项与汇总值'),
      part('Amount', '带上下限的金额输入'),
      part('PaymentMethodField', '带可选默认值的方式选择器'),
      part('ReadingFields', '成对数值输入'),
      part('Reason', '原因输入与校验提示'),
      part('CashRecovery', '结果核对示例'),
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
