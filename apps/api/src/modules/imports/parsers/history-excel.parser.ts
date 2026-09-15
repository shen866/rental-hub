import { BadRequestException, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import {
  HistoryLeaseRow,
  HistoryBillRow,
  BILL_SHEET_NAME,
  HistoryParseResult,
  HistoryReadingRow,
  LEASE_SHEET_NAME,
  READING_SHEET_NAME,
  type RowCorrection,
} from '../types/history-row.type';

/** 模板业务工作表名，识别与报错文案共用 */
const BUSINESS_SHEET_NAMES = [
  LEASE_SHEET_NAME,
  BILL_SHEET_NAME,
  READING_SHEET_NAME,
];

/** 辅助工作表：模板的填写说明/示例，以及「下载失败明细」回传的校验问题表 */
export const AUXILIARY_SHEET_NAMES = ['填写说明', '示例', '校验问题'];

/** 缺列报错最多展示的表头个数，避免消息过长 */
const MAX_HEADER_HINT = 10;

/** 列描述：Excel 表头 → 行字段 */
export interface ColumnDescriptor {
  header: string;
  field: string;
  numeric?: boolean;
  date?: boolean;
  required?: boolean;
}

/** 「租约台账」列定义（顺序即模板列顺序） */
export const LEASE_COLUMNS: ColumnDescriptor[] = [
  { header: '租约编号', field: 'leaseRef', required: true },
  { header: '租客编号', field: 'tenantRef' },
  { header: '期限类型', field: 'termType', required: true },
  { header: '居住情况', field: 'occupancy', required: true },
  { header: '实际退租日期', field: 'terminatedDate', date: true },
  { header: '付款周期', field: 'rentCycle' },
  { header: '押金已收', field: 'depositPaid', numeric: true },
  { header: '押金已退', field: 'depositRefunded', numeric: true },
  { header: '押金已抵扣', field: 'depositDeducted', numeric: true },
  { header: '钥匙押金已收', field: 'keyDepositPaid', numeric: true },
  { header: '钥匙押金已退', field: 'keyDepositRefunded', numeric: true },
  { header: '钥匙押金已抵扣', field: 'keyDepositDeducted', numeric: true },
  { header: '公寓名称', field: 'apartmentName', required: true },
  { header: '房间号', field: 'roomNo', required: true },
  { header: '租客姓名', field: 'tenantName' },
  { header: '租客手机号', field: 'tenantPhone' },
  { header: '租约开始日期', field: 'startDate', date: true, required: true },
  { header: '租约结束日期', field: 'endDate', date: true },
  { header: '租金', field: 'rentAmount', numeric: true },
  { header: '管理费', field: 'managementFee', numeric: true },
  { header: '网费', field: 'networkFee', numeric: true },
  { header: '卫生费', field: 'sanitationFee', numeric: true },
  { header: '押金', field: 'depositAmount', numeric: true },
  { header: '钥匙押金', field: 'keyDepositAmount', numeric: true },
  { header: '水费单价', field: 'waterUnitPrice', numeric: true },
  { header: '电费单价', field: 'powerUnitPrice', numeric: true },
  { header: '首个新租金账期', field: 'rentFrom', date: true },
  { header: '水费计费方式', field: 'waterBillingMode' },
  { header: '电费计费方式', field: 'powerBillingMode' },
  { header: '每期固定水费', field: 'waterFixedAmount', numeric: true },
  { header: '每期固定电费', field: 'powerFixedAmount', numeric: true },
  { header: '水表已结算基准日期', field: 'waterBaselineDate', date: true },
  { header: '电表已结算基准日期', field: 'powerBaselineDate', date: true },
  { header: '备注', field: 'note' },
];

/** 「抄表记录」列定义（顺序即模板列顺序） */
export const READING_COLUMNS: ColumnDescriptor[] = [
  { header: '租约编号', field: 'leaseRef' },
  { header: '水表编号', field: 'waterMeterCode' },
  { header: '电表编号', field: 'powerMeterCode' },
  { header: '公寓名称', field: 'apartmentName', required: true },
  { header: '房间号', field: 'roomNo', required: true },
  { header: '抄表日期', field: 'readingDate', date: true, required: true },
  { header: '水表读数', field: 'waterValue', numeric: true },
  { header: '电表读数', field: 'powerValue', numeric: true },
  { header: '备注', field: 'note' },
];

/** 历史账单简版：各项费用共享期间，期间不同应拆为不同账单。 */
export const BILL_COLUMNS: ColumnDescriptor[] = [
  { header: '公寓名称', field: 'apartmentName', required: true },
  { header: '租约编号', field: 'leaseRef', required: true },
  { header: '账单编号', field: 'billRef', required: true },
  { header: '出账日期', field: 'billingDate', date: true, required: true },
  { header: '应付日期', field: 'dueDate', date: true },
  { header: '费用开始日期', field: 'periodStart', date: true, required: true },
  { header: '费用结束日期', field: 'periodEnd', date: true, required: true },
  { header: '租金', field: 'rentAmount', numeric: true },
  { header: '水费', field: 'waterAmount', numeric: true },
  { header: '电费', field: 'powerAmount', numeric: true },
  { header: '管理及其他固定费', field: 'feeAmount', numeric: true },
  { header: '其他费', field: 'otherAmount', numeric: true },
  { header: '原应收合计', field: 'totalAmount', numeric: true, required: true },
  { header: '累计已收', field: 'paidAmount', numeric: true },
  { header: '减免金额', field: 'reductionAmount', numeric: true },
  { header: '备注', field: 'note' },
];

@Injectable()
export class HistoryExcelParser {
  /**
   * 三类工作表独立可选；工作表名偏离模板、三表全空都指名报出，不静默丢弃。
   * 解析后可套用在线修正覆盖层：未知工作表/字段/行号安全忽略，不使解析失败。
   */
  parse(buffer: Buffer, corrections: RowCorrection[] = []): HistoryParseResult {
    const workbook = this.readWorkbook(buffer);
    this.assertKnownSheets(workbook);
    const leases = this.optionalSheet<HistoryLeaseRow>(
      workbook,
      LEASE_SHEET_NAME,
      LEASE_COLUMNS,
    );
    const bills = this.optionalSheet<HistoryBillRow>(
      workbook,
      BILL_SHEET_NAME,
      BILL_COLUMNS,
    );
    const readings = this.optionalSheet<HistoryReadingRow>(
      workbook,
      READING_SHEET_NAME,
      READING_COLUMNS,
    );
    if (!leases.length && !bills.length && !readings.length)
      throw new BadRequestException(
        `未找到可用工作表：当前文件的工作表为${this.describeSheetNames(workbook.SheetNames)}，请使用模板中的工作表名：${BUSINESS_SHEET_NAMES.join('、')}`,
      );
    const parsed = { leases, bills, readings };
    this.applyCorrections(parsed, corrections);
    return parsed;
  }

  /**
   * 覆盖层按 sheetName + rowNumber + field 覆盖行字段值（含 null）。
   * 读取侧防御：调用方已做写入校验，未知项在此安全忽略。
   */
  private applyCorrections(
    parsed: HistoryParseResult,
    corrections: RowCorrection[],
  ): void {
    const sheets: Record<string, ColumnDescriptor[]> = {
      [LEASE_SHEET_NAME]: LEASE_COLUMNS,
      [BILL_SHEET_NAME]: BILL_COLUMNS,
      [READING_SHEET_NAME]: READING_COLUMNS,
    };
    const rowsBySheet: Record<string, { rowNumber: number }[]> = {
      [LEASE_SHEET_NAME]: parsed.leases,
      [BILL_SHEET_NAME]: parsed.bills,
      [READING_SHEET_NAME]: parsed.readings,
    };
    for (const { sheetName, rowNumber, field, value } of corrections) {
      const columns = sheets[sheetName];
      const rows = rowsBySheet[sheetName];
      if (!columns || !rows || !columns.some((col) => col.field === field))
        continue;
      const row = rows.find((item) => item.rowNumber === rowNumber);
      if (!row) continue;
      (row as unknown as Record<string, unknown>)[field] = value;
    }
  }

  /** 有内容却不被识别的工作表必须指名报错，否则用户以为导入成功。 */
  private assertKnownSheets(workbook: XLSX.WorkBook): void {
    const unknown = workbook.SheetNames.filter((name) =>
      this.isUnknownSheet(workbook, name),
    );
    if (!unknown.length) return;
    throw new BadRequestException(
      `未识别的工作表${this.describeSheetNames(unknown)}，请使用模板中的工作表名：${BUSINESS_SHEET_NAMES.join('、')}`,
    );
  }

  /** 白名单工作表与业务工作表不参与报错；空白残留 Sheet 也放过，避免误伤。 */
  private isUnknownSheet(workbook: XLSX.WorkBook, name: string): boolean {
    const key = name.trim();
    if (
      BUSINESS_SHEET_NAMES.includes(key) ||
      AUXILIARY_SHEET_NAMES.includes(key)
    )
      return false;
    return this.hasContent(workbook.Sheets[name]);
  }

  /** 至少一行非空内容（Excel 自动创建的空白 Sheet1 排除在外） */
  private hasContent(worksheet: XLSX.WorkSheet | undefined): boolean {
    if (!worksheet) return false;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      blankrows: false,
    });
    return rows.some((row) => row.some((cell) => this.isFilledCell(cell)));
  }

  /** 空字符串与空单元格不算内容；日期在 cellDates 下是 Date 对象 */
  private isFilledCell(cell: unknown): boolean {
    if (typeof cell === 'string') return cell.trim() !== '';
    if (typeof cell === 'number' || typeof cell === 'boolean') return true;
    return cell instanceof Date;
  }

  /** 工作表名统一加引号，多个并列展示 */
  private describeSheetNames(names: string[]): string {
    if (!names.length) return '（空）';
    return names.map((name) => `「${name}」`).join('');
  }

  private optionalSheet<T extends { rowNumber: number }>(
    workbook: XLSX.WorkBook,
    name: string,
    columns: ColumnDescriptor[],
  ): T[] {
    const key = workbook.SheetNames.find((sheet) => sheet.trim() === name);
    return key ? this.parseSheet<T>(workbook.Sheets[key], columns, name) : [];
  }

  /** 解析工作簿对象（日期单元格解析为 Date，避免拿到 Excel 序列号） */
  readWorkbook(buffer: Buffer): XLSX.WorkBook {
    try {
      return XLSX.read(buffer, { type: 'buffer', cellDates: true });
    } catch {
      throw new BadRequestException('无法解析 Excel 文件，请检查文件格式');
    }
  }

  /** 解析单个 Sheet：校验必填列、跳过空行，按列定义映射字段 */
  private parseSheet<TRow extends { rowNumber: number }>(
    worksheet: XLSX.WorkSheet,
    columns: ColumnDescriptor[],
    sheetName: string,
  ): TRow[] {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      blankrows: true,
    });
    if (rows.length < 2) {
      return [];
    }

    if (rows.length > 1002)
      throw new BadRequestException(`「${sheetName}」最多 1000 行`);
    for (const [address, cell] of Object.entries(worksheet)) {
      if (
        !address.startsWith('!') &&
        (cell as XLSX.CellObject).f &&
        (cell as XLSX.CellObject).v == null
      )
        throw new BadRequestException(
          `「${sheetName}」${address} 的公式没有计算值，请先在 Excel 中计算并保存`,
        );
    }
    const headerRow = rows[0].map((cell) =>
      typeof cell === 'string' ? cell.trim() : '',
    );
    if (
      new Set(headerRow.filter(Boolean)).size !==
      headerRow.filter(Boolean).length
    )
      throw new BadRequestException(`「${sheetName}」有重复列名`);
    const columnIndexMap = this.buildColumnIndexMap(headerRow, columns);

    const missingColumns = columns
      .filter((col) => col.required && columnIndexMap[col.field] === undefined)
      .map((col) => col.header);
    if (missingColumns.length > 0) {
      throw new BadRequestException(
        `「${sheetName}」缺少必填列：${missingColumns.join('、')}${this.describeHeaders(headerRow)}。请使用模板中的列名，不要修改表头`,
      );
    }

    const result: TRow[] = [];
    for (let i = 1; i < rows.length; i++) {
      const raw = [...rows[i]];
      for (const col of columns.filter(
        (column) => !column.numeric && !column.date,
      )) {
        const index = columnIndexMap[col.field];
        const cell =
          index === undefined
            ? undefined
            : (worksheet[XLSX.utils.encode_cell({ r: i, c: index })] as
                XLSX.CellObject | undefined);
        if (cell?.t === 'n' && cell.w) raw[index] = cell.w;
      }
      if (this.isEmptyRow(raw, columnIndexMap)) continue;
      result.push(this.mapRow<TRow>(i + 1, raw, columns, columnIndexMap));
    }
    return result;
  }

  /** 缺列报错附带当前表头，用户可自查是哪个字写错；过长时截断 */
  private describeHeaders(headerRow: string[]): string {
    const headers = headerRow.filter(Boolean);
    if (!headers.length) return '（当前表头为空）';
    const shown = headers.slice(0, MAX_HEADER_HINT).join('、');
    const omitted = headers.length > MAX_HEADER_HINT ? '…' : '';
    return `（当前表头：${shown}${omitted}）`;
  }

  /** 表头字段 → 列下标 */
  private buildColumnIndexMap(
    headerRow: string[],
    columns: ColumnDescriptor[],
  ): Record<string, number> {
    const indexByHeader: Record<string, number> = {};
    headerRow.forEach((name, index) => {
      indexByHeader[name] = index;
    });
    const map: Record<string, number> = {};
    for (const col of columns) {
      const index = indexByHeader[col.header];
      if (index !== undefined) map[col.field] = index;
    }
    return map;
  }

  /** 所有映射列均为空视为空行 */
  private isEmptyRow(
    raw: unknown[],
    columnIndexMap: Record<string, number>,
  ): boolean {
    return Object.values(columnIndexMap).every((index) => {
      const value = raw[index];
      if (value === undefined || value === null) return true;
      if (typeof value !== 'string' && typeof value !== 'number') return false;
      return String(value).trim() === '';
    });
  }

  /** 按列定义把原始行映射为字段对象（字符串去空格，数字转 number，日期归一化为 YYYY-MM-DD） */
  private mapRow<TRow extends { rowNumber: number }>(
    rowNumber: number,
    raw: unknown[],
    columns: ColumnDescriptor[],
    columnIndexMap: Record<string, number>,
  ): TRow {
    const row: Record<string, unknown> = { rowNumber };
    for (const col of columns) {
      const index = columnIndexMap[col.field];
      if (index === undefined) continue;
      const value = raw[index];
      if (value === undefined || value === null) continue;
      if (col.numeric) {
        row[col.field] = this.toNumber(value);
      } else if (col.date) {
        row[col.field] = this.toDateString(value);
      } else if (typeof value === 'string' || typeof value === 'number') {
        row[col.field] = String(value).trim();
      }
    }
    return row as unknown as TRow;
  }

  /** 数字单元格归一化：无法解析时返回 undefined，交由行校验报错 */
  private toNumber(value: unknown): number | undefined {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string') return NaN;
    if (!value.trim()) return undefined;
    return Number(value.trim());
  }

  /** 日期单元格归一化为 YYYY-MM-DD 字符串；无法解析时返回 undefined，交由行校验报错 */
  private toDateString(value: unknown): string | undefined {
    if (value instanceof Date) {
      return this.formatDate(value);
    }
    if (typeof value === 'number') {
      const date = this.excelSerialToDate(value);
      return date ? this.formatDate(date) : undefined;
    }
    if (typeof value === 'string') {
      return value.trim();
    }
    return undefined;
  }

  /** Excel 序列号 → Date（xlsx SSF 内部已处理 1900 闰年 bug） */
  private excelSerialToDate(serial: number): Date | undefined {
    interface SsfDateParts {
      y: number;
      m: number;
      d: number;
    }
    const ssf = XLSX.SSF as {
      parse_date_code?: (code: number) => SsfDateParts | undefined;
    };
    const parsed = ssf.parse_date_code?.(serial);
    if (!parsed) return undefined;
    return new Date(parsed.y, parsed.m - 1, parsed.d);
  }

  /** 格式化为 YYYY-MM-DD（xlsx 读回的 Date 对象按本地日历日解释） */
  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}
