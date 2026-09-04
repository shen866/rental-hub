import { BadRequestException, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import {
  HistoryLeaseRow,
  HistoryParseResult,
  HistoryReadingRow,
  LEASE_SHEET_NAME,
  READING_SHEET_NAME,
} from '../types/history-row.type';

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
  { header: '公寓名称', field: 'apartmentName', required: true },
  { header: '房间号', field: 'roomNo', required: true },
  { header: '租客姓名', field: 'tenantName' },
  { header: '租客手机号', field: 'tenantPhone' },
  { header: '租约开始日期', field: 'startDate', date: true, required: true },
  { header: '租约结束日期', field: 'endDate', date: true },
  { header: '租金', field: 'rentAmount', numeric: true, required: true },
  { header: '管理费', field: 'managementFee', numeric: true },
  { header: '网费', field: 'networkFee', numeric: true },
  { header: '卫生费', field: 'sanitationFee', numeric: true },
  { header: '押金', field: 'depositAmount', numeric: true },
  { header: '钥匙押金', field: 'keyDepositAmount', numeric: true },
  { header: '水费单价', field: 'waterUnitPrice', numeric: true },
  { header: '电费单价', field: 'powerUnitPrice', numeric: true },
  { header: '备注', field: 'note' },
];

/** 「抄表记录」列定义（顺序即模板列顺序） */
export const READING_COLUMNS: ColumnDescriptor[] = [
  { header: '公寓名称', field: 'apartmentName', required: true },
  { header: '房间号', field: 'roomNo', required: true },
  { header: '抄表日期', field: 'readingDate', date: true, required: true },
  { header: '水表读数', field: 'waterValue', numeric: true },
  { header: '电表读数', field: 'powerValue', numeric: true },
  { header: '备注', field: 'note' },
];

/** 双 Sheet 历史数据 Excel 解析器（租约台账 + 抄表记录） */
@Injectable()
export class HistoryExcelParser {
  /** 解析上传的 Excel buffer，返回两个 Sheet 的原始行数据 */
  parse(buffer: Buffer): HistoryParseResult {
    const workbook = this.readWorkbook(buffer);
    const leaseSheet = this.resolveSheet(workbook, LEASE_SHEET_NAME);
    const readingSheet = this.resolveSheet(workbook, READING_SHEET_NAME);

    const leases = this.parseSheet<HistoryLeaseRow>(
      workbook.Sheets[leaseSheet],
      LEASE_COLUMNS,
      LEASE_SHEET_NAME,
    );
    const readings = this.parseSheet<HistoryReadingRow>(
      workbook.Sheets[readingSheet],
      READING_COLUMNS,
      READING_SHEET_NAME,
    );

    if (leases.length === 0) {
      throw new BadRequestException(`「${LEASE_SHEET_NAME}」中没有有效数据行`);
    }
    return { leases, readings };
  }

  /** 解析工作簿对象（日期单元格解析为 Date，避免拿到 Excel 序列号） */
  readWorkbook(buffer: Buffer): XLSX.WorkBook {
    try {
      return XLSX.read(buffer, { type: 'buffer', cellDates: true });
    } catch {
      throw new BadRequestException('无法解析 Excel 文件，请检查文件格式');
    }
  }

  /** 按名称定位 Sheet（忽略首尾空格），缺失则报错 */
  private resolveSheet(workbook: XLSX.WorkBook, sheetName: string): string {
    const target = workbook.SheetNames.find(
      (name) => name.trim() === sheetName,
    );
    if (!target) {
      throw new BadRequestException(`Excel 中未找到「${sheetName}」工作表`);
    }
    return target;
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

    const headerRow = rows[0].map((cell) =>
      typeof cell === 'string' ? cell.trim() : '',
    );
    const columnIndexMap = this.buildColumnIndexMap(headerRow, columns);

    const missingColumns = columns
      .filter((col) => col.required && columnIndexMap[col.field] === undefined)
      .map((col) => col.header);
    if (missingColumns.length > 0) {
      throw new BadRequestException(
        `「${sheetName}」缺少必填列：${missingColumns.join('、')}`,
      );
    }

    const result: TRow[] = [];
    for (let i = 1; i < rows.length; i++) {
      const raw = rows[i];
      if (this.isEmptyRow(raw, columnIndexMap)) continue;
      result.push(this.mapRow<TRow>(i + 1, raw, columns, columnIndexMap));
    }
    return result;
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
    if (typeof value !== 'string') return undefined;
    const num = Number(value.trim());
    return Number.isNaN(num) ? undefined : num;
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
