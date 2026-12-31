import type { DemoGroup } from './Preview';
// 名称、中文名、使用场景和预览分组。用法示例见 examples.ts。
// 只收录有独立公共契约的通用组件和共享业务组件；按任务组合的业务片段见 patterns/catalog.ts。
const catalog: [string, [string, string, string, DemoGroup][]][] = [
  [
    '通用',
    [
      [
        'Button',
        '按钮',
        '同级工具栏操作和次要操作使用 appearance="soft"，例如临时收费和保存草稿。浅底按钮自带 1px 同色细边框，边框不透明度为 35%。',
        '基础与导航',
      ],
      [
        'Icon',
        '图标',
        '用图形标识功能，例如在房间管理入口旁显示房屋图标。',
        '基础与导航',
      ],
      [
        'Badge',
        '数字角标',
        '在入口旁显示待处理的数量，例如待处理的账单数。',
        '基础与导航',
      ],
      [
        'Tag',
        '状态标签',
        '用简短的文字和颜色标出状态，例如账单已收或逾期。',
        '基础与导航',
      ],
    ],
  ],
  [
    '布局',
    [
      [
        'Grid',
        '网格布局',
        '让卡片按可用宽度自动分列，也可以指定每行显示几项。',
        '布局与摘要',
      ],
      [
        'Flex',
        '弹性布局',
        '将内容横排或竖排，设置对齐方式、间距和是否换行。',
        '布局与摘要',
      ],
      [
        'StickyToolbar',
        '吸顶工具栏',
        '滚动列表时，将搜索框和筛选按钮固定在顶部。',
        '布局与摘要',
      ],
    ],
  ],
  [
    '导航',
    [
      [
        'Steps',
        '步骤条',
        '展示签约等多步流程的所有步骤，标出当前进度。',
        '基础与导航',
      ],
      [
        'Segments',
        '分段选择器',
        '从几个并排的选项中选择一项，例如切换房态或列表视图。',
        '基础与导航',
      ],
      [
        'ListRow',
        '列表项',
        '将图标、标题和说明放在一行，点击整行即可进入对应功能。',
        '基础与导航',
      ],
      [
        'StickyGroup',
        '分组标题',
        '按公寓或楼层展示房间，滚动时保留当前组的名称和房间数。',
        '基础与导航',
      ],
      [
        'Pager',
        '分页器',
        '将较长的列表分成多页，方便逐页查看记录。',
        '基础与导航',
      ],
      [
        'ActionGrid',
        '快捷操作',
        '将多个操作按钮排列成网格，方便在详情页或工作台选择操作。',
        '布局与摘要',
      ],
    ],
  ],
  [
    '数据录入',
    [
      [
        'TextInput',
        '输入框',
        '输入房间号、金额等单行内容，也可以填写多行备注。',
        '输入与筛选',
      ],
      [
        'SecretInput',
        '凭证输入框',
        '遮挡模板编码、接口密钥和令牌。账号密码使用原生密码框。',
        '输入与筛选',
      ],
      [
        'SearchField',
        '搜索框',
        '输入关键词查找列表中的记录，清空关键词可恢复完整列表。',
        '输入与筛选',
      ],
      [
        'Toggle',
        '开关',
        '开启或关闭一项设置，例如只显示空置房间。',
        '基础与导航',
      ],
      [
        'Choice',
        '单选列表',
        '从一组选项中选择一项，例如收款方式。',
        '选择与日期',
      ],
      [
        'DateField',
        '日期选择器',
        '选择日期，或同时指定日期和时间。',
        '选择与日期',
      ],
      [
        'RangeField',
        '数值范围',
        '填写最低值和最高值，例如按月租金范围筛选房源。',
        '输入与筛选',
      ],
    ],
  ],
  [
    '表单布局',
    [
      [
        'FormItem',
        '表单项',
        '为输入框或选择器添加名称、填写说明和错误提示。',
        '表单布局',
      ],
      [
        'FormStack',
        '表单',
        '把需要一起提交的输入项放在同一个表单中。',
        '表单布局',
      ],
      [
        'FieldStack',
        '表单分组',
        '将相关输入项放在一组，提交时可以一起禁用。',
        '表单布局',
      ],
    ],
  ],
  [
    '数据展示',
    [
      [
        'Card',
        '卡片',
        '将同一条记录的信息放在一起，例如房间号和出租状态。',
        '布局与摘要',
      ],
      [
        'Disclosure',
        '折叠面板',
        '默认收起补充信息，点击标题可展开查看。',
        '布局与摘要',
      ],
      [
        'Info',
        '信息行',
        '在一行中展示字段名称和对应内容，例如月租金和金额。',
        '布局与摘要',
      ],
    ],
  ],
  [
    '反馈',
    [
      [
        'Modal',
        '弹窗',
        '在当前页面上方打开小窗口，让用户选择一项内容或确认操作。',
        '弹层与反馈',
      ],
      [
        'Drawer',
        '抽屉',
        '在当前页面编辑资料或筛选房源。手机上从底部展开。',
        '弹层与反馈',
      ],
      [
        'FeedbackProvider',
        '全局消息与确认',
        '为页面提供统一的消息提示和确认弹窗，让多个操作共用同一套提示。',
        '弹层与反馈',
      ],
      [
        'Toast',
        '消息提示',
        '短暂显示操作结果，几秒后自动消失，也可以手动关闭。',
        '弹层与反馈',
      ],
      [
        'Note',
        '提示文字',
        '在详情和表单中持续展示办理条件、限制或计算说明。',
        '弹层与反馈',
      ],
      [
        'LoadingState',
        '加载中',
        '等待数据返回时，提示用户内容正在加载。',
        '弹层与反馈',
      ],
      [
        'Empty',
        '空状态',
        '数据加载完成后，如果没有记录或搜索结果，说明原因并提示下一步操作。',
        '弹层与反馈',
      ],
      [
        'ConfirmationDialog',
        '确认弹窗',
        '提交前让用户核对操作对象和影响，再选择确认或取消。',
        '弹层与反馈',
      ],
    ],
  ],
  [
    '共享业务组件',
    [
      [
        'OperatingAction',
        '业务操作表单',
        '提交公寓数据时防止重复提交。成功后刷新数据，失败时保留已填内容。',
        '租约与收付',
      ],
      [
        'OperationError',
        '提交失败提示',
        '提交被拒绝时说明原因。如果无法确定是否成功，提示用户刷新核对。',
        '租约与收付',
      ],
      [
        'Notice',
        '加载失败提示',
        '说明数据为什么无法加载，例如网络异常或权限变化。可以提供重新加载按钮。',
        '弹层与反馈',
      ],
      [
        'TaskDrawer',
        '分步操作抽屉',
        '在抽屉顶部显示当前步骤，适合需要先填写、再核对的操作。',
        '弹层与反馈',
      ],
    ],
  ],
];

const previousNames: Record<string, string> = {
  Action: 'OperatingAction',
  Row: 'Flex',
  Stack: 'Flex',
  Field: 'TextInput',
  FieldLabel: 'FormItem',
  FieldGroup: 'FormItem',
  IconButton: 'Button',
  IconSegments: 'Segments',
  AmountInput: 'TextInput',
  DecimalInput: 'TextInput',
  TextArea: 'TextInput',
  ChoiceList: 'Choice',
  DatePanel: 'DateField',
  TimeField: 'DateField',
  FormChoice: 'Choice',
  FormDate: 'DateField',
  SearchToolbar: 'TextInput',
  FilterDrawer: 'Drawer',
  Confirm: 'Modal',
  ConfirmationProvider: 'FeedbackProvider',
  SuccessProvider: 'FeedbackProvider',
  DrawerHeader: 'Drawer',
  Footer: 'Drawer',
  DisclosureTitle: 'Disclosure',
  SearchBar: 'TextInput',
  ListGrid: 'Grid',
  CardGrid: 'Grid',
  FieldPair: 'Grid',
  ViewSwitch: 'Segments',
  QuickActions: 'ActionGrid',
  CheckGroup: 'FieldStack',
};

export const sections = catalog.map(([group, items], i) => ({
  group,
  id: 'category-' + i,
  rows: items.map(([name, title, when, demo]) => {
    const aliases = Object.keys(previousNames).filter(
      (alias) => previousNames[alias] === name,
    );
    return {
      group,
      name,
      title,
      when,
      demo,
      keywords: [name, title, when, group, ...aliases].join(' ').toLowerCase(),
    };
  }),
}));
export type Entry = (typeof sections)[number]['rows'][number];
const entries = new Map(
  sections.flatMap((section) =>
    section.rows.map((entry) => [entry.name, entry] as const),
  ),
);
export const componentCount = entries.size;
export function findEntry(hash: string) {
  return entries.get(previousNames[hash] ?? hash);
}
