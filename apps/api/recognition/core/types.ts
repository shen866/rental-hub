/**
 * @file 工作簿、结构识别、字段映射和复核报告之间的公共数据契约。
 * SheetJS 的行列索引从 0 开始，范围包含两端。报告用 A1 地址或 A1:C3 范围，
 * 工作表名独立保存。记录标识中的行号、列号以及对外的表头位置从 1 开始。
 */

import type { Range } from 'xlsx';
import type { fields } from './fields.ts';

/** 从业务字段表推导的合法键，如 roomNo。原表标签和模型自由文本不能直接作为键。 */
export type FieldKey = keyof typeof fields;

/** 草稿允许的规范值。房号和日期使用字符串，金额和读数使用数值。缺失字段不写入草稿。 */
export type Value = string | number;

/** row 表示一行一条记录，column 表示一列一条记录。同一明细区域只采用一个方向。 */
export type Axis = 'row' | 'column';

/** 读取与校验共用的单元格内容，区分存储值、显示文本和格式。 */
export interface CellValue {
  /** Excel 存储值或公式缓存值。null 表示没有可读值，0 和 false 都是有效内容。 */
  raw: Value | boolean | Date | null;
  /** 按原格式显示的文本。例如数字 1 在格式 000 下显示为 001，读取房号时保留前导零。 */
  display: string;
  /** Excel 数字格式串，日期序列值和百分比的判定依赖它。无格式信息时为 null。 */
  format: string | null;
  /** SheetJS 类型码，如 s、n、b、e 分别代表文本、数字、布尔值和错误。未知时为 null。 */
  type: string | null;
}

/** 带来源位置的单元格。合并范围内的多个坐标共享左上角的内容与身份。 */
export interface Cell extends CellValue {
  /** 所属工作表的原名，跨表引用时须与 ref 一起使用。 */
  sheet: string;
  /** 实际存储内容的 A1 地址。合并格取左上角，如 B2。 */
  address: string;
  /** 单格或整个合并范围，s 为左上角，e 为右下角，均使用零基行列索引。 */
  box: Range;
  /** box 的可读引用，如 B2 或 B2:D2，用于候选去重和回查来源。 */
  ref: string;
  /** 原始公式表达式，普通格为 null。即使存在缓存值，公式也不能直接自动填入。 */
  formula: string | null;
  /** 所在行或列被隐藏时为 true，校验阶段会提示复核。未提供时没有隐藏标记。 */
  hidden?: boolean;
  /** 解析器保留的序列化样式信息，工作簿未提供样式时省略。 */
  style?: string;
}

/** 单张工作表的稀疏视图。候选扫描通过 lookup 访问合并格和未存储的空格。 */
export interface Sheet {
  /** 原工作表名，也是区域标识和模板指纹的一部分。 */
  name: string;
  /** 按单格地址或合并格左上角地址索引，合并范围内其他位置不重复存储。 */
  cells: Map<string, Cell>;
  /** 是否采用 Excel 1904 日期系统。该标记会传到记录，避免按错误纪元转换日期。 */
  date1904: boolean;
  /**
   * 按工作表绝对位置读取内容。调用方负责限制搜索范围。
   * @param row 从 0 开始的行索引。
   * @param column 从 0 开始的列索引。
   * @returns 合并格返回其锚点单元格，未存储的位置返回带坐标且 raw 为 null 的空格。
   */
  lookup(row: number, column: number): Cell;
}

/** 切区阶段得到的几何区域，此时尚未决定它是列表、表单还是未知结构。 */
export interface Area {
  /** 包住全部成员及其合并范围的最小矩形，矩形内部允许有空白。 */
  box: Range;
  /** 参与结构分析的单元格，含有公式但没有缓存值的格子也可在其中。 */
  xs: Cell[];
}

/** 可写入复核报告的区域识别结果。识别失败的区域保留位置并生成区域级问题。 */
export interface Region {
  /** 工作簿内唯一标识，默认由工作表名、感叹号和范围拼成，如 合同!A1:D5。 */
  id: string;
  /** 对应的工作表原名，用于阻止记录跨表归属。 */
  sheet: string;
  /** 不含工作表名的 A1 范围，也是复核时定位原表的依据。 */
  range: string;
  /** detail 按统一方向展开，form 生成标签候选，unknown 仅提示用户确认结构。 */
  kind: 'detail' | 'form' | 'unknown';
  /** 明细记录的排列方向。表单和未知区域通常省略。 */
  axis?: Axis;
  /** 明细末级表头所在的行号或列号，从 1 开始。表单和未知区域省略。 */
  headerLine?: number;
  /** 各可用布局假设的规则得分，仅用于解释选择，缺少某项表示没有该项评分。 */
  scores?: Partial<Record<Axis | 'form', number>>;
}

/** 明细区域的内部读取方案，保留坐标转换方法，供记录展开时使用。 */
export interface Layout {
  /** 决定 track 对应工作表的行还是列。 */
  axis: Axis;
  /** 末级表头在记录轴上的零基绝对索引，对外报告为 headerLine = h + 1。 */
  h: number;
  /** 按字段轴的扫描顺序排列，跨级表头同时保留父标签和末级标签。 */
  entries: {
    /** 字段在原表的零基绝对位置。逐行记录取列索引，逐列记录取行索引。 */
    f: number;
    /** 最靠近数据的末级表头格，用于识别字段和追溯原文。 */
    leaf: Cell;
    /** 供映射使用的标签。存在合并父表头时按“父标签 / 子标签”组合。 */
    label: string;
    /** 别名初步命中的业务键。未命中时省略，后续仍可尝试语义匹配。 */
    key?: FieldKey;
    /** 组成标签的原格引用，按父级到末级排列。 */
    labelRefs: string[];
  }[];
  /**
   * 将逻辑位置换回工作表坐标，两个参数均为零基绝对索引。
   * @param track 记录轴位置，首条明细从 h + 1 开始。
   * @param field 字段轴位置，通常传入 entries 中的 f。
   * @returns row 按 (track, field) 查询，column 按 (field, track) 查询。
   */
  at(track: number, field: number): Cell;
  /** 记录轴允许读取的最后一个零基索引，遍历时包含该位置。 */
  end: number;
  /** 此表头及方向解释整块数据的得分，用于比较同一区域的布局候选。 */
  score: number;
}

/** 无法安全展开记录时的复核提示，即使没有产生任何草稿也要展示。 */
export interface RegionIssue {
  /** 指向报告中对应的 Region.id。 */
  regionId: string;
  /** 结构问题代码，如 ambiguous_axis 表示无法确定明细方向。 */
  code: string;
}

/** 从表单标签右边或下边扫描到的一个位置。进入候选集只表示值得检查。 */
export interface Candidate {
  /** 当前工作表中的来源引用，等于 cell.ref。同一合并格被多条路径命中时只保留一项。 */
  id: string;
  /** right 从标签右边界向右搜索，down 从下边界向下搜索。 */
  direction: 'right' | 'down';
  /** 从标签边界沿搜索方向移动的格数，紧邻位置为 1。 */
  distance: number;
  /** 到达此格前经过的空白数量。中间有空白时默认不允许直接采用。 */
  blankBefore: number;
  /** 按已知业务类型初步检查能否转换，未知键暂时放行，后续仍需业务校验。 */
  typeOK: boolean;
  /** 没有有效内容且没有公式时为 true。数字 0 不算缺失。 */
  missing: boolean;
  /** 综合距离、空白和类型的排序得分，分数接近时需要保留歧义。 */
  score: number;
  /** 完整来源格，确认时按其坐标回读工作表，不能用展示文本替换原值。 */
  cell: Cell;
}

/** 供复核页展示的候选摘要。继承候选位置和搜索路径，省略完整原值与公式内容。 */
export interface CandidateView extends Pick<
  Candidate,
  'id' | 'direction' | 'distance' | 'blankBefore' | 'missing'
> {
  /** 来源格的 SheetJS 类型码，缺少类型时为 null。 */
  kind: Cell['type'];
  /** 供用户辨认的文本，默认最多截取 160 个 UTF-16 码元。 */
  display: string;
  /** 仅 true 时允许在预览中选择。回传后仍须重新检查当前工作簿的候选。 */
  eligible?: boolean;
  /** 是否包含公式。预览只暴露此标记，不允许选取公式作为表单值。 */
  hasFormula: boolean;
}

/** 表单中等待配对的标签及其全部候选，多个标签可能竞争同一个来源格。 */
export interface FormLabel {
  /** 标签本身所在的单元格，合并范围决定向右和向下扫描的起点。 */
  cell: Cell;
  /** 标签别名初步识别出的业务键，缺省时仍保留标签与候选。 */
  key?: FieldKey;
  /** 按规则得分排序的候选列表，允许为空，也可包含仅供解释的空白格。 */
  candidates: Candidate[];
}

/** 表单标签与明细表头共用的来源描述，先于业务映射存在。 */
export interface SourceLabel {
  /** 原标签或多级表头拼接文本，供别名匹配和语义查询。 */
  label: string;
  /** 组成该标签的原格引用，可同时包含合并父表头和末级表头。 */
  labelRefs: string[];
  /** 标签所在工作表，限定标签坐标和取值坐标的作用范围。 */
  sheet: string;
}

/** 一次提取中的来源字段。选格、业务映射和最终复核状态分别记录，便于定位失败阶段。 */
export interface SourceField extends SourceLabel {
  /** 值格引用。没有选定来源时可为 null，明细中的空白格仍可有坐标。 */
  valueRef: string | null;
  /** 值格存储的原始内容，规范化前保留数字、文本等原始类型。 */
  raw: Cell['raw'];
  /** 原格显示文本，供房号等依赖格式的字段使用。没有来源时为 null。 */
  display: string | null;
  /** 来源行或列是否隐藏。无来源或缺少隐藏信息时可省略。 */
  hidden?: boolean;
  /** 值格的类型码，校验时用于拦截 Excel 错误值。 */
  cellType: Cell['type'];
  /** 值格的数字格式串，参与日期和百分比检查。 */
  format: Cell['format'];
  /** 值格公式。非空时即便有缓存结果也要提示复核。 */
  formula: string | null;
  /** selected 已定位值格，blank 明细格为空，review 配对尚有歧义。选格成功后还需检查映射和值。 */
  status: 'selected' | 'blank' | 'review';
  /** 选格或映射失败的原因码，例如 ambiguous_candidates 或 business_or_sample_conflict。 */
  reason?: string;
  /** 表单选格依据。rules 为局部规则，global 为争用消解，user 为用户确认，未选定为 null，明细可省略。 */
  selection?: 'rules' | 'global' | 'user' | null;
  /** 规则或用户明确排除该字段的说明。被排除项不进入业务草稿。 */
  exclusion?: string;
  /** 模板和字段位置生成的指纹，同一表头的多条记录可共享一次用户确认。 */
  mappingId?: string;
  /** 表单内容和标签坐标生成的指纹，用于查找当前表单的用户选格。 */
  pairId?: string;
  /** 仅供用户判断的建议业务键。分数或领先幅度不足时不能据此自动填入。 */
  suggestion?: FieldKey;
  /** 当前模板命中的用户选择，exclude 表示明确排除。指定业务键仍需通过校验。 */
  confirmedMapping?: FieldKey | 'exclude';
  /** 预览阶段赋值。auto 已采用，suggest 有建议，confirm 待判断，invalid 异常或空白，excluded 已排除。 */
  risk?: 'auto' | 'suggest' | 'confirm' | 'invalid' | 'excluded';
  /** 表单可供复核的候选摘要，明细按表头定位时通常省略。 */
  candidates?: CandidateView[];
}

/** 同一明细行、明细列或整张表单提取出的字段集合，与一份草稿一一对应。 */
export interface SourceRecord {
  /** 默认由区域标识加冒号和记录位置组成。明细用从 1 开始的行号或列号，表单用 form。 */
  id: string;
  /** 所属区域的 Region.id，用于查找布局、限定离群检测范围。 */
  regionId: string;
  /** 记录所属工作表，应与区域和各来源字段一致。 */
  sheet: string;
  /** 继承工作簿日期制，供日期标准化阶段检查序列值。 */
  date1904: boolean;
  /** 保留原字段顺序，包括空白、被排除和待复核项。下标用于对齐映射结果。 */
  fields: SourceField[];
}

/** 可重验的区域内容。通过 rows 属性区分已展开的明细和等待配对的表单。 */
export type Block =
  | {
      /** 明细记录模板，每轮重验复制后再写入本轮映射和风险标记。 */
      rows: SourceRecord[];
    }
  | {
      /** 选格后用于回读原值的工作表，包含查询方法，仅在内存中使用。 */
      sheet: Sheet;
      /** 表单的报告信息及内部几何边界。 */
      region: Region & {
        /** 包含完整合并格的零基矩形边界。 */
        box: Range;
      };
      /** 按标签组织的候选，可在重验时应用新的用户选格。 */
      byLabel: FormLabel[];
    };

/** 结构分析的可复用结果。保留工作表查询能力，跨轮复核时应视作只读输入。 */
export interface Prepared {
  /** 按识别顺序保存全部区域，包括无法安全展开的区域。 */
  regions: Region[];
  /** 仅包含可提取记录的区域，不能按相同下标与 regions 配对。 */
  blocks: Block[];
  /** 结构不明确的区域及原因，独立于记录级问题。 */
  issues: RegionIssue[];
}

/** 已选定的业务映射。映射数组中的 null 位置代表该来源字段尚未映射或已经排除。 */
export interface Mapping {
  /** 目标业务键，决定后续使用的值转换和校验规则。 */
  key: FieldKey;
  /** 匹配依据，如 user、alias 或解析器的模式名。成功入稿后写入 Origin.mapping。 */
  mapping: string;
}

/** 草稿校验或关联问题。根据可定位的信息记录字段、标签或值坐标。 */
export interface FieldIssue {
  /** 机器可读的原因码，如 duplicate_field、invalid_value 或 ambiguous_room。 */
  code: string;
  /** 已识别的业务键。尚未映射或整条记录的问题可以省略。 */
  field?: FieldKey;
  /** 相关值格的引用。未选到值时可为 null，无单一来源时可省略。 */
  ref?: string | null;
  /** 涉及的标签坐标，值格不确定时仍可据此定位原标签。 */
  refs?: string[];
  /** 房间匹配失败或出现多个匹配时保留的原房号。 */
  roomNo?: Value;
  /** 来源标签文本，用于说明未映射、隐藏来源等问题。 */
  label?: string;
}

/** 已填业务值的溯源信息。核对时同时使用工作表、值坐标与标签坐标。 */
export interface Origin {
  /** 值格所在工作表，必须与所属来源记录一致。 */
  sheet: string;
  /** 实际使用的值格或合并范围，不能仅凭金额相同在其他行寻找替代。 */
  valueRef: string;
  /** 指明这项业务值由哪些原表标签解释，至少需与对应来源字段共享一个标签引用。 */
  labelRefs: string[];
  /** 业务键的匹配依据。表单如何选格另见 SourceField.selection。 */
  mapping: string;
}

/** 一条记录生成的业务草稿。字段和来源按相同业务键成对出现，整批复核后才能输出。 */
export interface Draft {
  /** 对应的 SourceRecord.id，也用于从账单草稿引用合同草稿。 */
  sourceRecordId: string;
  /** lease_candidate 为合同候选，bill_candidate 为账单候选，unclassified 表示用途尚未确定。 */
  recordKind: 'lease_candidate' | 'bill_candidate' | 'unclassified';
  /** 通过校验的规范值。缺失、冲突或不确定的键省略，合法的 0 必须保留。 */
  fields: Partial<Record<FieldKey, Value>>;
  /** 每个已填键的来源，字段撤销时同步删除对应来源。 */
  sources: Partial<Record<FieldKey, Origin>>;
  /** 公寓和房号唯一命中本地目录时的房间 ID。未提供目录或无法唯一匹配时为 null。 */
  matchedRoomId: string | null;
  /** 账单唯一关联合同后记录其来源记录 ID。未确定关联时省略。 */
  relatedSourceRecordId?: string;
  /** 值校验、必填检查、离群检测和对象关联产生的提示，允许为空。 */
  issues: FieldIssue[];
}

/** 面向 JSON 和离线预览的只读实验报告。继承区域和结构问题，不序列化内部候选块。 */
export interface Report extends Pick<Prepared, 'regions' | 'issues'> {
  /** 当前报告结构版本，供读取方判断兼容性。 */
  version: 1;
  /** 本轮映射模式，未使用解析器时默认为 rules。 */
  mode: string;
  /** 实验固定禁用正式写入，生成报告不会提交业务数据。 */
  writeEnabled: false;
  /** 可回查的来源记录，保留被排除、未映射和待用户确认的字段。 */
  records: SourceRecord[];
  /** 业务草稿，通过 sourceRecordId 与 records 中的 id 对应。 */
  drafts: Draft[];
}

/** 一次语义映射请求。传递待判断标签和上下文，模型无需读取原始单元格值。 */
export interface MapInput {
  /** 本批未命中规则且已选到值的字段。默认每批最多 32 项。 */
  inputs: {
    /** 原始字段数组的零基下标转为字符串，分批后不重新编号。 */
    id: string;
    /** 待判断的标签文本，可能含父级表头。 */
    label: string;
  }[];
  /** 工作表名称，用于区分合同、收款等业务场景。 */
  sheet: string;
  /** 当前记录的完整标签序列，包含已由规则处理的字段，用原始下标获取相邻标签。 */
  headers: string[];
  /** form 表示表单，row 和 column 分别表示逐行与逐列明细。 */
  region: Axis | 'form';
}

/** 按 MapInput 中的 id 返回业务键。null 表示主动弃权，缺键或 undefined 同样不会自动映射。 */
export type Choices = Record<string, FieldKey | null | undefined>;

/** 可调用的语义解析器。只选择 Schema 中的字段或弃权，不生成业务值。 */
export interface Resolver {
  /**
   * 根据当前批次的原始字段 ID 返回选择，同时更新本批的 suggestions。
   * @param payload 一条记录中待解析的标签及完整上下文。
   * @returns ID 到业务键的映射，调用方仍会检查字段合法性、业务口径和样本值。
   */
  (payload: MapInput): Promise<Choices>;
  /** 写入报告和已采用字段来源的模式名，如 bge_context。 */
  mode: string;
  /** 按本批 ID 存放的低置信度建议，每次调用应清空旧项，避免不同记录的相同下标串用。 */
  suggestions: Map<string, FieldKey>;
}

/** 一次提取或重验使用的可选输入。调用方负责保证确认文件和房源目录属于当前业务范围。 */
export interface Options {
  /** 用户导出的确认文件，重验时校验版本、指纹和当前候选的有效性。 */
  feedback?: import('./feedback.ts').Feedback;
  /** 外部注入的映射器，由调用方管理生命周期。省略时 extract 可创建默认模型，resolvePrepared 不主动加载。 */
  resolver?: Resolver;
  /** 本地房间目录。按公寓编码和完整房号严格匹配，省略时跳过目录匹配。 */
  directory?: {
    /** 唯一匹配后写入 Draft.matchedRoomId 的房间标识。 */
    id: string;
    /** 房间所属公寓编码，限定同名房号的查找范围。 */
    apartmentCode: string;
    /** 保留前导零的房号文本，001 与 1 视为不同房号。 */
    roomNo: string;
  }[];
  /** 当前公寓编码，参与模板和表单指纹计算。命令行提供目录时必须同时指定。 */
  apartmentCode?: string;
}
