/** @file 生成独立测试集并汇总验收工作簿，同步记录每个模板的预期区域和字段。 */

import {
  evaluationBook,
  addLayoutSheets,
  families,
  cards,
  type Card,
} from './cases.ts';
import { addProbes, addValidation, probes, validation } from './labels.ts';
import XLSX from 'xlsx';
import type { Axis, FieldKey, Value } from '../core/types.ts';

/** 记录标识、标签坐标、业务键、预期值、来源坐标及可选决策。confirm 表示需要用户判断。 */
export type Truth = [
  /** 明细用原工作表中从 1 开始的行号或列号，表单固定使用 form。 */
  record: number | 'form',
  /** 用于定位本项真值的标签格引用，不是标签显示文本。 */
  label: string,
  /** 预期业务键。null 表示此标签没有可自动采用的业务映射。 */
  key: FieldKey | null,
  /** 期望的规范值。业务键存在且值为 null 时表示空白，数字 0 仍需按值核对。 */
  value: Value | null,
  /** 正确来源的值格引用，同时用于检查候选召回以及同值异址的情况。 */
  ref: string,
  /** 显式标注 confirm 时必须交给用户判断，即使自动选择刚好符合真值也不算成功召回。 */
  decision?: 'confirm',
];

/** 一块已标注区域的结构和逐字段真值。多区域工作表可以对应多项模板标注。 */
export interface Template {
  /** 工作表原名，与范围共同定位区域。 */
  sheet: string;
  /** 共享布局或生成规则的模板家族名，用于整组划分与归因。 */
  family: string;
  /** 预期区域的 A1 范围，不含工作表名，需与识别结果完全一致。 */
  range: string;
  /** 明细区域要求统一的记录方向，表单区域按标签选格。 */
  kind: 'detail' | 'form';
  /** 明细记录方向。row 为一行一条，column 为一列一条。表单省略。 */
  axis?: Axis;
  /** 明细末级表头的行号或列号，从 1 开始，与报告中的 headerLine 同一口径。 */
  headerLine?: number;
  /** 本区域逐个标签的人工预期，包括应填、应排除、空白和需用户判断的项目。 */
  truth: Truth[];
}

/** 基础回归用例，同时包含输入网格和真值，以便生成工作簿后与实际报告对照。 */
export interface Baseline extends Template {
  /** dev 供调试，test 为留出回归组。同一模板家族的全部变体必须同组。 */
  split: 'dev' | 'test';
  /** 按行提供的二维输入，null 留空，房号等需要保留原文的值使用字符串。 */
  rows: (Value | null)[][];
  /** 从 A1 地址到 Excel 格式串的映射，未提供时沿用生成器的默认格式。 */
  formats?: Record<string, string>;
}

/** 主回归集每张表单独指定的一个语义匹配目标，便于按标签和布局分析。 */
export interface Target {
  /** 目标所在的主集工作表名。 */
  sheet: string;
  /** 放置此表达的布局家族，用于按版式汇总误差。 */
  family: string;
  /** 本张表中待验证的业务表达原文。 */
  label: string;
  /** 预期业务键。null 表示不能把该表达自动填写为业务字段。 */
  expected: FieldKey | null;
  /** 由工作表、区域、记录位置和标签坐标组合的逐项标识，可与评分明细关联。 */
  id: string;
}

/** 标签专项用例。每张表只考察一个目标，其他固定字段用于稳定布局。 */
export interface Probe {
  /** 专项工作表名，同时作为语义匹配的场景上下文。 */
  sheet: string;
  /** 用于生成目标表头或表单标签的原始业务表达。 */
  label: string;
  /** 期望业务键。null 表示只允许排除或留给用户确认。 */
  key: FieldKey | null;
  /** 放到目标格的样本值，正例同时核对字段、值、工作表和来源格。 */
  value: Value;
  /** 省略时使用逐行明细，column 使用逐列明细，form 使用表单。布局决定计分时的标签和值坐标。 */
  layout?: 'column' | 'form';
}

/** 合成明细的列定义，依次为表头文本、预期业务键和写入值。键为 null 时仍写入样本值以测试误填。 */
type Column = [string, FieldKey | null, Value];

// 每条独立标注的业务口径只放进一种布局。null 表示应排除或保留给用户。
// 每组前五个是应自动映射的表达，随后五个是相似但口径不同的表达。
const groups: [string, FieldKey, string[], string[]][] = [
  [
    '签约簿',
    'rentAmount',
    ['月租标准', '每月应付房租标准', '月度合同租金', '约定月租金', '房屋月租'],
    ['年度租金', '租金折扣', '租金涨幅', '首月优惠租金', '免租期租金'],
  ],
  [
    '租赁担保',
    'depositAmount',
    ['合同押金', '租房保证金', '签约押金', '约定租赁押金', '住房押金'],
    ['钥匙押金', '门卡押金', '水电押金', '押金已退金额', '宠物押金'],
  ],
  [
    '交割水表',
    'waterBaseline',
    [
      '水表上次读数',
      '前次水表底数',
      '水表初始值',
      '上期冷水表读数',
      '水表起始度数',
    ],
    [
      '水表本月度数',
      '上期水费',
      '上月水表用量',
      '结算水表读数',
      '上期水表单价',
    ],
  ],
  [
    '交割电表',
    'powerBaseline',
    [
      '电表上月底数',
      '入住初始电表读数',
      '期初电表数',
      '电表前次读数',
      '上期电表底数',
    ],
    ['本月末电表读数', '上期电费', '电表末次读数', '上期电表用量', '电价每度'],
  ],
  [
    '账单核对',
    'receivableAmount',
    ['本期应收金额', '本月应收款', '应收房租', '应收账款金额', '当月应收合计'],
    ['上月欠款', '应收滞纳金', '应收水费', '应收押金', '应收减免金额'],
  ],
  [
    '收款流水',
    'receivedAmount',
    ['本次实收金额', '已到账款项', '实收房租', '本月实际收款', '已收款项'],
    ['未收款项', '已收水费', '实收电费', '代收金额', '实收违约金'],
  ],
  [
    '承租登记册',
    'tenantName',
    ['租房人姓名', '租户全名', '签约承租人', '承租方姓名', '承租人名字'],
    [
      '承租人电话',
      '租客身份证号',
      '租户紧急联系人',
      '共同居住人姓名',
      '承租方代理人姓名',
    ],
  ],
  [
    '起租登记册',
    'startDate',
    [
      '租赁开始日期',
      '租期起始日',
      '租约生效日期',
      '租赁起租日',
      '房租起算日期',
    ],
    [
      '合同签署日期',
      '免租开始日期',
      '装修起始日期',
      '合同终止日',
      '首次付款日期',
    ],
  ],
];

const styles = [
  '带标题纵表',
  '偏移横表',
  '跨行续表',
  '合并标签卡',
  '下方取值卡',
  '无冒号登记卡',
  '上下双表',
  '交接卡加争议押金',
];

const address = XLSX.utils.encode_cell.bind(XLSX.utils);
const at = (r: number, c: number) => address({ r, c });

/** 生成 80 张主回归表，真值由布局落格位置直接计算。 */
export function independentBook() {
  const book = XLSX.utils.book_new(),
    templates: Template[] = [],
    targets: Target[] = [];

  for (const [g, [title, key, auto, hold]] of groups.entries()) {
    for (const [i, label] of [...auto, ...hold].entries()) {
      const sheet = title + '-' + (i + 1);

      // 轮换布局，使各组业务表达分散到不同模板中。
      const family = styles[(g + i) % styles.length];
      const expected = i < auto.length ? key : null;
      const tenant = key === 'tenantName';

      // 测试租客字段时用起租时间作辅助列，避免重复出现租客字段。
      const anchor: Column = tenant
        ? ['起租日期', 'startDate', '2027-01-02']
        : ['租客', 'tenantName', '合成甲'];

      const value = tenant
        ? [
            '合成乙',
            '合成丙',
            '合成丁',
            '合成戊',
            '合成己',
            '13000000001',
            '模拟证件号',
            '合成庚',
            '合成辛',
            '合成壬',
          ][i]
        : key === 'startDate'
          ? '2027-02-03'
          : g === 2 || g === 3
            ? 0
            : 1680;

      const columns: Column[] = [
        ['房号', 'roomNo', '007'],
        anchor,
        [label, expected, value],
      ];
      const rows: (Value | null)[][] = [],
        merges: string[] = [];

      function region(
        range: string,
        kind: Template['kind'],
        axis?: Axis,
        headerLine?: number,
      ) {
        const truth: Truth[] = [];
        templates.push({ sheet, family, range, kind, axis, headerLine, truth });
        return truth;
      }

      function put(r: number, c: number, v: Value) {
        rows[r] ??= [];
        rows[r][c] = v;
      }

      function table(
        r: number,
        c: number,
        horizontal: boolean,
        offsets: number[],
        fields: Column[],
      ) {
        // 写入和标注共用坐标换算，统一处理表格偏移和横纵转置。
        const pos = (line: number, f: number): [number, number] =>
          horizontal ? [r + f, c + line] : [r + line, c + f];
        const end = pos(offsets.at(-1)!, fields.length - 1);
        const start = family === '带标题纵表' ? 'A1' : at(r, c);
        const truth = region(
          start + ':' + at(...end),
          'detail',
          horizontal ? 'column' : 'row',
          (horizontal ? c : r) + 1,
        );

        for (const [f, [name, business, raw]] of fields.entries()) {
          const head = pos(0, f);
          put(...head, name);
          for (const [n, line] of offsets.entries()) {
            const cell = pos(line, f);
            const actual = business === 'roomNo' && n ? '008' : raw;
            put(...cell, actual);
            truth.push([
              (horizontal ? cell[1] : cell[0]) + 1,
              at(...head),
              business,
              actual,
              at(...cell),
            ]);
          }
        }
      }

      switch (family) {
        case '带标题纵表':
          put(0, 0, title);
          merges.push('A1:C1');
          table(1, 0, false, [1, 2], columns);
          break;
        case '偏移横表':
          table(1, 1, true, [1, 2], [columns[0], columns[2], anchor]);
          break;
        case '跨行续表':
          table(0, 1, false, [1, 4], [columns[2], columns[0], anchor]);
          break;
        case '上下双表':
          table(0, 0, false, [1], columns);
          table(
            3,
            0,
            false,
            [1],
            [
              ['房号', 'roomNo', '009'],
              ['应收金额', 'receivableAmount', 2220],
              ['实收金额', 'receivedAmount', 0],
            ],
          );
          break;
        case '合并标签卡':
          rows.push(['房号', null, '007', label + '：', null, value]);
          merges.push('A1:B1', 'D1:E1');
          region('A1:F1', 'form').push(
            ['form', 'A1:B1', 'roomNo', '007', 'C1'],
            ['form', 'D1:E1', expected, value, 'F1'],
          );
          break;
        case '下方取值卡':
          rows.push(
            ['房号', '007', label + '：', '水表本期'],
            [null, null, value, 55],
          );
          region('A1:D2', 'form').push(
            ['form', 'A1', 'roomNo', '007', 'B1'],
            ['form', 'C1', expected, value, 'C2'],
          );
          break;
        case '无冒号登记卡':
          rows.push([null, '房号', '007', label, value]);
          region('B1:E1', 'form').push(
            ['form', 'B1', 'roomNo', '007', 'C1'],
            ['form', 'D1', expected, value, 'E1'],
          );
          break;
        // 在标签右侧和下方分别放置合理金额，预期保留歧义供用户确认。
        case '交接卡加争议押金': {
          const other: [string, FieldKey] =
            key === 'depositAmount'
              ? ['月租', 'rentAmount']
              : ['押金', 'depositAmount'];
          rows.push(
            ['房号', '007', label + '：', value],
            [other[0], 1200],
            [900],
          );
          region('A1:D3', 'form').push(
            ['form', 'A1', 'roomNo', '007', 'B1'],
            ['form', 'C1', expected, value, 'D1'],
            ['form', 'A2', other[1], 1200, 'B2', 'confirm'],
          );
          break;
        }
      }

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!merges'] = merges.map((ref) => XLSX.utils.decode_range(ref));
      XLSX.utils.book_append_sheet(book, ws, sheet);
      const template = templates.find((t) => t.sheet === sheet)!;
      const [record, ref] = template.truth.find((t) => t[2] === expected)!;

      // 每张表单独登记一个语义测试目标，辅助字段不参与该项计分。
      targets.push({
        sheet,
        family,
        label,
        expected,
        id: sheet + '!' + template.range + ':' + record + '@' + ref,
      });
    }
  }

  return { book, templates, targets };
}

/** 评测只接收本次工作簿的标注。模板家族不可同时出现在调试集和留出集。 */
export class AcceptanceTruth {
  /** 独立主集的区域真值，用于统计自动填写、排除与确认召回。 */
  readonly main: Template[];
  /** 基础模板中用于调试的整组用例，单独计分。 */
  readonly dev: Template[] = [];
  /** 按家族留出的基础回归用例，避免与调试集混用。 */
  readonly test: Template[] = [];
  /** 紧凑布局与结构歧义专项，按区域、来源以及候选集合检查。 */
  readonly layouts: Card[];
  /** 标签专项及其验证布局，每张表只计指定的目标标签。 */
  readonly labels: Probe[];

  /** 按 split 划分基础用例，若同一家族同时进入调试和留出组则拒绝构造。 */
  constructor(
    main: Template[],
    baseline: Baseline[],
    layouts: Card[],
    labels: Probe[],
  ) {
    const splits = new Map<string, string>();
    for (const template of baseline) {
      const previous = splits.get(template.family);
      if (previous && previous !== template.split)
        throw Error('模板家族跨分组：' + template.family);
      splits.set(template.family, template.split);
      this[template.split].push(template);
    }

    this.main = main;
    this.layouts = layouts;
    this.labels = labels;
  }
}

/** 组装主集与专项回归表，保持固定 Sheet 顺序和各自的独立评分口径。 */
export function acceptanceBook() {
  const suite = independentBook();
  const regression = evaluationBook();
  addLayoutSheets(regression);
  addProbes(regression);
  addValidation(regression);
  for (const name of regression.SheetNames)
    XLSX.utils.book_append_sheet(suite.book, regression.Sheets[name], name);
  const truth = new AcceptanceTruth(suite.templates, families, cards, [
    ...probes,
    ...validation,
  ]);
  return { ...suite, truth };
}
