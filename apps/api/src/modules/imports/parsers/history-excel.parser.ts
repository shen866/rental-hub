import { BadRequestException, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { APARTMENT_IMPORT_COLUMNS } from '../apartment-import-columns';
import { IMPORT_COLUMNS } from '../history-columns';
import {
  OPENING_BILL_IMPORT_COLUMNS,
  OPENING_BILLS_SHEET_NAME,
  normalizeRoomImportRow,
  ROOM_IMPORT_COLUMNS,
  ROOMS_SHEET_NAME,
  type OpeningBillImportRow,
  type RoomImportRow,
} from '../types/operation-import-row.type';
import type { MigrationBatchRows } from '../types/migration-batch.type';
import type { MigrationSheetKey } from '../types/migration-sheet.type';
import { preflightXlsxZip } from './xlsx-zip-preflight';
import {
  APARTMENT_IMPORT_SHEET_NAME,
  type ApartmentImportRow,
} from '../types/apartment-row.type';
import {
  ImportColumnDescriptor,
  ImportRowError,
  LEASE_SHEET_NAME,
  MAX_IMPORT_ROWS,
  type ImportBatchRow,
} from '../types/history-row.type';

/** 辅助工作表：批次下载回传的校验问题表。模板本身只有两个业务工作表 */
export const ISSUES_SHEET_NAME = '校验问题';

/** 工作表键 → 工作表名（校验问题表按工作表名列展示） */
const SHEET_DISPLAY_NAMES: Record<MigrationSheetKey, string> = {
  apartments: APARTMENT_IMPORT_SHEET_NAME,
  rooms: ROOMS_SHEET_NAME,
  leases: LEASE_SHEET_NAME,
  openingBills: OPENING_BILLS_SHEET_NAME,
};

/** 通用导出工作表规格：首行为表头，数据行与表头按列序对齐 */
export interface ExportSheetSpec {
  name: string;
  headers: string[];
  rows: unknown[][];
}

/** 解析/构建共用的行载体：行号 + 按列字段名取值 */
export type ImportSheetRow = { rowNumber: number };

/** 缺列报错最多展示的表头个数，避免消息过长 */
const MAX_HEADER_HINT = 10;

@Injectable()
export class HistoryExcelParser {
  /** 空白模板：公寓、出租单元、租约、期初未结账单。 */
  buildMigrationTemplate(): Buffer {
    return this.buildMigrationWorkbook({
      apartments: [],
      rooms: [],
      leases: [],
      openingBills: [],
    });
  }

  /** 批次下载：当前行数据（两个业务工作表），有校验问题时附「工作表」定位的问题表 */
  buildMigrationWorkbook(
    rows: MigrationBatchRows,
    issues: ImportRowError[] = [],
  ): Buffer {
    const book = XLSX.utils.book_new();
    this.appendSheet(
      book,
      APARTMENT_IMPORT_SHEET_NAME,
      APARTMENT_IMPORT_COLUMNS,
      rows.apartments,
    );
    this.appendSheet(
      book,
      ROOMS_SHEET_NAME,
      ROOM_IMPORT_COLUMNS,
      (rows.rooms ?? []).map(normalizeRoomImportRow),
    );
    this.appendSheet(book, LEASE_SHEET_NAME, IMPORT_COLUMNS, rows.leases);
    this.appendSheet(
      book,
      OPENING_BILLS_SHEET_NAME,
      OPENING_BILL_IMPORT_COLUMNS,
      rows.openingBills ?? [],
    );
    if (issues.length)
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.aoa_to_sheet([
          ['工作表', '行号', '列名', '原因与修正建议'],
          ...issues.map((issue) => [
            issue.sheet ? (SHEET_DISPLAY_NAMES[issue.sheet] ?? '') : '',
            issue.rowNumber,
            issue.field
              ? (this.columnHeader(issue.sheet, issue.field) ?? issue.field)
              : '',
            issue.message,
          ]),
        ]),
        ISSUES_SHEET_NAME,
      );
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /** 追加一个业务工作表：首行为表头，数据行按列序取行字段值 */
  private appendSheet(
    book: XLSX.WorkBook,
    sheetName: string,
    columns: ImportColumnDescriptor[],
    rows: object[],
  ): void {
    const sheet = XLSX.utils.aoa_to_sheet([
      columns.map((column) => column.header),
      ...rows.map((row) =>
        columns.map(
          (column) => (row as Record<string, unknown>)[column.field] ?? '',
        ),
      ),
    ]);
    columns.forEach(({ note }, column) => {
      if (note) {
        const header = sheet[
          XLSX.utils.encode_cell({ r: 0, c: column })
        ] as XLSX.CellObject;
        header.c = [{ a: '数据迁入', t: note }];
      }
    });
    XLSX.utils.book_append_sheet(book, sheet, sheetName);
  }

  /** 字段在两个工作表的列定义中查表头（问题表按列名字展示） */
  private columnHeader(
    sheet: MigrationSheetKey | undefined,
    field: string,
  ): string | undefined {
    const columnsBySheet: Record<MigrationSheetKey, ImportColumnDescriptor[]> =
      {
        apartments: APARTMENT_IMPORT_COLUMNS,
        rooms: ROOM_IMPORT_COLUMNS,
        leases: IMPORT_COLUMNS,
        openingBills: OPENING_BILL_IMPORT_COLUMNS,
      };
    return sheet
      ? columnsBySheet[sheet].find((column) => column.field === field)?.header
      : undefined;
  }

  /** 通用多工作表导出（如系统数据导出）：每表首行为表头，不做校验表附加 */
  buildSheetsWorkbook(sheets: ExportSheetSpec[]): Buffer {
    const book = XLSX.utils.book_new();
    for (const sheet of sheets) {
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.aoa_to_sheet([sheet.headers, ...sheet.rows]),
        sheet.name,
      );
    }
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  /**
   * 解析合并迁入工作簿为双工作表行集合；两个业务工作表必须存在（允许仅表头），
   * 表头偏离模板都指名报错，不静默丢弃。行号从 2 起（与 Excel 展示一致），
   * 各工作表行号独立。两个工作表均为空时报错。
   */
  parseMigrationWorkbook(buffer: Buffer): MigrationBatchRows {
    const workbook = this.readWorkbook(buffer);
    const apartmentsKey = this.findSheet(workbook, APARTMENT_IMPORT_SHEET_NAME);
    const leasesKey = this.findSheet(workbook, LEASE_SHEET_NAME);
    const roomsKey = workbook.SheetNames.find(
      (name) => name.trim() === ROOMS_SHEET_NAME,
    );
    const openingKey = workbook.SheetNames.find(
      (name) => name.trim() === OPENING_BILLS_SHEET_NAME,
    );
    this.assertKnownSheets(workbook);
    const rows: MigrationBatchRows = {
      apartments: this.parseSheet<ApartmentImportRow>(
        workbook.Sheets[apartmentsKey],
        APARTMENT_IMPORT_COLUMNS,
        APARTMENT_IMPORT_SHEET_NAME,
      ),
      rooms: roomsKey
        ? this.parseSheet<RoomImportRow>(
            workbook.Sheets[roomsKey],
            [...ROOM_IMPORT_COLUMNS, { header: '户型', field: 'layout' }],
            ROOMS_SHEET_NAME,
          ).map(normalizeRoomImportRow)
        : [],
      leases: this.parseSheet<ImportBatchRow>(
        workbook.Sheets[leasesKey],
        IMPORT_COLUMNS,
        LEASE_SHEET_NAME,
      ),
      openingBills: openingKey
        ? this.parseSheet<OpeningBillImportRow>(
            workbook.Sheets[openingKey],
            OPENING_BILL_IMPORT_COLUMNS,
            OPENING_BILLS_SHEET_NAME,
          )
        : [],
    };
    if (
      !rows.apartments.length &&
      !rows.leases.length &&
      !rows.rooms?.length &&
      !rows.openingBills?.length
    )
      throw new BadRequestException('文件中没有可迁入的数据，请至少填写一行');
    return rows;
  }

  /** 业务工作表必须存在（缺失指名报错，提示使用模板） */
  private findSheet(workbook: XLSX.WorkBook, sheetName: string): string {
    const key = workbook.SheetNames.find((name) => name.trim() === sheetName);
    if (!key)
      throw new BadRequestException(
        `未找到工作表「${sheetName}」，当前文件的工作表为${this.describeSheetNames(workbook.SheetNames)}，请使用模板上传`,
      );
    return key;
  }

  /** 有内容却不被识别的工作表必须指名报错，否则用户以为导入成功；校验问题表是下载回传的辅助表，放过 */
  private assertKnownSheets(workbook: XLSX.WorkBook): void {
    const known = [
      APARTMENT_IMPORT_SHEET_NAME,
      ROOMS_SHEET_NAME,
      LEASE_SHEET_NAME,
      OPENING_BILLS_SHEET_NAME,
      ISSUES_SHEET_NAME,
    ];
    const unknown = workbook.SheetNames.filter(
      (name) =>
        !known.includes(name.trim()) && this.hasContent(workbook.Sheets[name]),
    );
    if (!unknown.length) return;
    throw new BadRequestException(
      `未识别的工作表${this.describeSheetNames(unknown)}，请删除后再上传；模板只需「${APARTMENT_IMPORT_SHEET_NAME}」与「${LEASE_SHEET_NAME}」两个工作表`,
    );
  }

  /** 至少一行非空内容（Excel 自动创建的空白 Sheet 排除在外） */
  private hasContent(worksheet: XLSX.WorkSheet | undefined): boolean {
    if (!worksheet) return false;
    this.assertSheetDimensions(worksheet);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      blankrows: false,
    });
    return rows.some((row) => row.some((cell) => this.isFilledCell(cell)));
  }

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

  /** 解析工作簿对象（日期单元格解析为 Date，避免拿到 Excel 序列号） */
  readWorkbook(buffer: Buffer): XLSX.WorkBook {
    preflightXlsxZip(buffer);
    try {
      return XLSX.read(buffer, { type: 'buffer', cellDates: true });
    } catch {
      throw new BadRequestException('无法解析 Excel 文件，请检查文件格式');
    }
  }

  /** 在展开单元格数组前限制工作表尺寸，避免伪造范围消耗内存。 */
  private assertSheetDimensions(worksheet: XLSX.WorkSheet): void {
    const ref = worksheet['!ref'];
    if (!ref) return;
    const range = XLSX.utils.decode_range(ref);
    const rows = range.e.r - range.s.r + 1;
    const columns = range.e.c - range.s.c + 1;
    if (rows > MAX_IMPORT_ROWS + 1 || columns > 100) {
      throw new BadRequestException(
        `工作表范围超过上限（最多 ${MAX_IMPORT_ROWS} 行、100 列）`,
      );
    }
  }

  /** 解析工作表：校验必填列、跳过空行，按列定义映射字段 */
  private parseSheet<T extends ImportSheetRow>(
    worksheet: XLSX.WorkSheet,
    columns: ImportColumnDescriptor[],
    sheetName: string,
  ): T[] {
    this.assertSheetDimensions(worksheet);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      blankrows: true,
    });
    if (rows.length < 2) return [];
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

    const result: T[] = [];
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
        if (index === undefined) continue;
        if (cell?.t === 'n' && cell.w) raw[index] = cell.w;
      }
      if (this.isEmptyRow(raw, columnIndexMap)) continue;
      result.push(this.mapRow<T>(i + 1, raw, columns, columnIndexMap));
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
    columns: ImportColumnDescriptor[],
  ): Partial<Record<string, number>> {
    const indexByHeader: Record<string, number> = {};
    headerRow.forEach((name, index) => {
      indexByHeader[name] = index;
    });
    const map: Partial<Record<string, number>> = {};
    for (const col of columns) {
      const index = indexByHeader[col.header];
      if (index !== undefined) map[col.field] = index;
    }
    return map;
  }

  /** 所有映射列均为空视为空行 */
  private isEmptyRow(
    raw: unknown[],
    columnIndexMap: Partial<Record<string, number>>,
  ): boolean {
    return Object.values(columnIndexMap).every((index) => {
      if (index === undefined) return true;
      const value = raw[index];
      if (value === undefined || value === null) return true;
      if (typeof value !== 'string' && typeof value !== 'number') return false;
      return String(value).trim() === '';
    });
  }

  /** 按列定义把原始行映射为行对象（字符串去空格，数字转 number，日期归一化为 YYYY-MM-DD） */
  private mapRow<T extends ImportSheetRow>(
    rowNumber: number,
    raw: unknown[],
    columns: ImportColumnDescriptor[],
    columnIndexMap: Partial<Record<string, number>>,
  ): T {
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
        const text = String(value).trim();
        if (text) row[col.field] = text;
      }
    }
    return row as T;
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
