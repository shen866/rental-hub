import type { IconName } from '../../src/components/ui/Icon';
import { iconLabels } from '../components/iconLabels';

const hues = [
  ['gray', '灰'],
  ['blue', '蓝'],
  ['green', '绿'],
  ['amber', '琥珀'],
  ['red', '红'],
  ['purple', '紫'],
  ['teal', '青'],
  ['indigo', '靛蓝'],
];
export const stops = [0, 50, 100, 200, 300, 400, 500, 600, 800, 900];
const finances = [
  ['income', '收入'],
  ['expense', '支出'],
  ['due', '待收'],
  ['overdue', '逾期'],
  ['paid', '已结清'],
  ['refund', '退款'],
  ['deposit', '押金'],
  ['void', '作废'],
];
const roomsGuide = [
  ['occupied', '在租'],
  ['vacant', '空置'],
  ['reserved', '预订'],
  ['arrival', '待入住'],
  ['maintenance', '维修'],
  ['inactive', '停用'],
];
const feedbackGuide = [
  ['success', '成功'],
  ['warning', '警告'],
  ['error', '错误'],
  ['info', '信息'],
  ['neutral', '中性'],
];
export const typeScale = [
  ['page-title', '页面标题', '工作台', 700],
  ['section-title', '分组标题', '本月收支', 650],
  ['row-title', '条目标题', '青禾里 · 1006', 600],
  ['body-size', '正文', '本月应收 ¥2,950.00', 400],
  ['caption', '辅助说明', '2026 年 12 月 · 租金账单', 400],
  ['micro', '次要标记', '最近更新 14:30', 500],
] as const;

export const radii = [
  ['tag-radius', '标签'],
  ['control-radius', '控件'],
  ['card-radius', '卡片'],
  ['sheet-radius', '抽屉'],
];
export const spaces = ['xs', 'sm', 'md', 'lg', 'xl'];
export const layers = ['fg', 'solid', 'bg', 'border', 'on'];
type IconItem = { name: IconName; label: string; size: number; tone?: string };
const icons = Object.keys(iconLabels) as IconName[];
function library(names: IconName[], size = 21): IconItem[] {
  return names.map((name) => ({ name, label: iconLabels[name], size }));
}
const modules: [IconName, string, string][] = [
  ['Building', '公寓管理', 'apt'],
  ['Door', '房源与工单', 'unit'],
  ['Recruit', '招租', 'prospect'],
  ['File', '租约服务', 'lease'],
  ['Bill', '账单与抄表', 'fin'],
  ['Histogram', '收支与经营', 'dashboard'],
];
export type Sample =
  | { kind: 'colors' | 'shadows'; items: string[][] }
  | {
      kind: 'palette' | 'roles' | 'charts';
      rows: { label: string; keys: string[] }[];
    }
  | { kind: 'icons'; items: IconItem[] }
  | { kind: 'type' | 'money' | 'spacing' | 'hit' | 'motion' };
function roles(items: string[][]): Sample {
  return {
    kind: 'roles',
    rows: items.map(([token, label]) => ({
      label,
      keys: layers.map((layer) => token + '-' + layer),
    })),
  };
}
function spec(title: string, usage: string, hint: string, sample: Sample) {
  return { title, usage, hint, sample };
}
export const chapters = [
  {
    title: '色彩系统',
    specs: [
      spec(
        '基础色板',
        '数字越大，颜色越深。按色阶查看同一色系，判断前景、实色和背景的搭配。',
        '8 个色系 · 每组 10 阶',
        {
          kind: 'palette',
          rows: hues.map(([key, label]) => ({
            label,
            keys: stops.map((n) => 'p-' + key + '-' + n),
          })),
        },
      ),
      spec(
        '品牌与界面',
        '品牌蓝标识产品与主要操作。页面与卡片用不同明度区分，分割线只划分相邻内容。',
        '品牌 · 页面 · 内容层',
        {
          kind: 'colors',
          items: [
            ['brand', '品牌蓝'],
            ['assistant', '小栖'],
            ['dashboard', '工作台'],
            ['page', '页面'],
            ['surface', '卡片'],
            ['divider', '分割线'],
          ],
        },
      ),
      spec(
        '文字与图标',
        '正文、辅助说明与输入提示分级。禁用项还需配合不可操作状态，深色摘要使用反白文字。',
        '随系统或顶部主题切换',
        {
          kind: 'colors',
          items: [
            ['text', '正文'],
            ['secondary', '辅助'],
            ['placeholder', '占位'],
            ['disabled', '禁用'],
            ['inverse', '反白'],
            ['accent', '链接'],
          ],
        },
      ),
      spec(
        '交互与焦点',
        '所有模块保持同一套交互色。悬停与按下呈现不同明度，键盘焦点使用描边。',
        '默认 · 悬停 · 按下 · 选中 · 焦点 · 禁用',
        {
          kind: 'colors',
          items: [
            ['brand', '默认'],
            ['hover', '悬停'],
            ['pressed', '按下'],
            ['selected', '选中底'],
            ['focus', '焦点'],
            ['track', '禁用底'],
          ],
        },
      ),
      spec(
        '业务色',
        '用于相似详情的对象摘要和全部功能中的分组图标。状态、操作和金额沿用各自语义色。',
        '公寓 · 房源 · 招租 · 租约 · 账务 · 系统',
        {
          kind: 'colors',
          items: [
            ['apt', '公寓'],
            ['unit', '房源'],
            ['prospect', '招租'],
            ['lease', '租约'],
            ['fin', '账务'],
            ['team', '系统'],
          ],
        },
      ),
      spec(
        '语义与反馈',
        '浅底配前景，实色配反白。深色模式的高亮色块使用深色文字，提示同时提供图标或文字。',
        '点击任一色块查看当前主题值',
        roles(feedbackGuide),
      ),
      spec(
        '房态色',
        '矩阵用实色，速览和日历用浅底与前景。每种颜色都配有文字标识，避免只靠色相区分状态。',
        '浅色与深色共用同一组状态名称',
        roles(roomsGuide),
      ),
      spec(
        '财务色',
        '收支流水保留正负号，押金独立记录。待收金额与账单发送状态分别表达。',
        '退款用靛蓝 · 押金用青色',
        roles(finances),
      ),
      spec(
        '数据可视化',
        '分类色区分无顺序的对象，连续色表示数值强弱。对比收支时使用固定的财务色并标明金额。',
        '分类 · 连续 · 对比',
        {
          kind: 'charts',
          rows: [
            {
              label: '分类',
              keys: [1, 2, 3, 4, 5, 6].map((i) => 'series-' + i),
            },
            { label: '连续', keys: [1, 2, 3, 4, 5].map((i) => 'scale-' + i) },
          ],
        },
      ),
    ],
  },
  {
    title: '文字排版',
    specs: [
      spec(
        '文字层级',
        '用字号和字重区分页面、分组与条目。正文保留清晰对比，次要说明降低强调。',
        '字号随当前视口更新',
        { kind: 'type' },
      ),
      spec(
        '数字与金额',
        '金额保留两位小数，按千位分隔。收支方向同时用正负号和颜色表达。',
        '等宽数字 · 小数点对齐',
        { kind: 'money' },
      ),
    ],
  },
  {
    title: '空间与层次',
    specs: [
      spec(
        '间距与圆角',
        '组内保持紧凑，组间增加留白。标签、控件、卡片和抽屉依次增加圆角。',
        '间距与圆角单位均为 px',
        { kind: 'spacing' },
      ),
      spec(
        '遮罩与阴影',
        '遮罩将焦点留在弹层，阴影表示内容的层次。深色模式下加深遮罩。',
        '半透明纯色 · 无渐变',
        {
          kind: 'shadows',
          items: [
            ['mask', '遮罩'],
            ['drop', '投影'],
            ['banner', '反馈底'],
          ],
        },
      ),
    ],
  },
  {
    title: '图标语言',
    specs: [
      spec(
        '图标使用规范',
        '同一功能在导航、快捷入口、任务列表和详情卡片中使用同一图形。新增按钮用加号表达创建动作，业务入口用对象图标。纯文字按钮无需补图。',
        '导航 23 px · 视图 20 px · 卡片 21 px · 文字旁 17 px',
        {
          kind: 'icons',
          items: [
            ...library(['Tiles', 'Grid'], 20),
            ...library(icons.slice(0, 6), 23),
          ],
        },
      ),
      spec(
        '公寓与成员图标',
        '楼栋代表公寓，门代表单间。四宫格仅用于全部功能，带楼层的矩阵仅用于速览。',
        '公寓 · 房间 · 成员',
        { kind: 'icons', items: library(icons.slice(6, 16)) },
      ),
      spec(
        '招租与租约图标',
        '带看用眼睛，预订用书签，签约用签字笔，租约用合同。修改、取消等操作同时保留文字。',
        '签约前 · 履约中 · 退房',
        { kind: 'icons', items: library(icons.slice(16, 27)) },
      ),
      spec(
        '收支与管理图标',
        '纸飞机发送账单，人民币符号登记收款。状态颜色独立于业务图形，操作沿用交互色。',
        '账单 · 运营 · 系统',
        { kind: 'icons', items: library(icons.slice(27, 41)) },
      ),
      spec(
        '全部功能分组色',
        '同一模块的入口共用业务色。收支与经营沿用工作台经营概览色。文字、卡片、悬停和按下反馈保持统一。',
        '仅图标着色 · 深色模式提高亮度',
        {
          kind: 'icons',
          items: modules.map(([name, label, tone]) => ({
            name,
            label,
            tone,
            size: 23,
          })),
        },
      ),
      spec(
        '全部功能入口图标',
        '按业务模块分组，每行四个入口。图标下方保留名称，新增公寓与新增房间在对象图形上加号标识。',
        '管理 · 交接 · 收支',
        { kind: 'icons', items: library(icons.slice(56, -2), 23) },
      ),
      spec(
        '通用操作图标',
        '独立按钮提供可访问名称和悬停提示，常规触控区域建议至少 44 × 44 px。选中态沿用原图形，用颜色和底板提示。关闭用叉号，删除用垃圾桶。',
        '默认 · 悬停 · 按下 · 禁用',
        { kind: 'icons', items: library(icons.slice(41, 56)) },
      ),
    ],
  },
  {
    title: '交互与动效',
    specs: [
      spec(
        '触控与键盘',
        '触控区域至少 44 × 44 px。图形可以更小，周围保留足够的点击空间。键盘焦点以清晰轮廓标识。',
        '常规热区 44 px · 主要操作 48 px',
        { kind: 'hit' },
      ),
      spec(
        '反馈节奏',
        '短暂的明度变化提示交互状态。系统开启减少动态效果时，状态直接切换。',
        '快速过渡 · 160 ms',
        { kind: 'motion' },
      ),
    ],
  },
].map((chapter, i) => ({
  ...chapter,
  id: 'part' + i,
  number: String(i + 1).padStart(2, '0'),
}));
export const colorKeys = [
  ...new Set(
    chapters.flatMap((c) =>
      c.specs.flatMap(({ sample }) => {
        if ('rows' in sample) return sample.rows.flatMap((row) => row.keys);
        if (sample.kind === 'colors' || sample.kind === 'shadows')
          return sample.items.map(([key]) => key);
        return [];
      }),
    ),
  ),
];
