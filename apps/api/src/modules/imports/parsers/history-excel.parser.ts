import { BadRequestException, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { workbookApartmentCode } from '../apartment-workbook';
import { APARTMENT_IMPORT_COLUMNS } from '../apartment-import-columns';
import {
  cycleMonths,
  monthlyFeeHeader,
  readAdditionalFees,
} from '../lease-fees';
import { IMPORT_COLUMNS, legacyLeaseColumns } from '../history-columns';
import {
  OPENING_BILL_IMPORT_COLUMNS,
  OPENING_BILLS_SHEET_NAME,
  ROOM_IMPORT_COLUMNS,
  ROOMS_SHEET_NAME,
  type OpeningBillImportRow,
  type RoomImportRow,
} from '../types/operation-import-row.type';
import type { MigrationBatchRows } from '../types/migration-batch.type';
import type { MigrationSheetKey } from '../types/migration-sheet.type';
import { writeMigrationWorkbook } from './migration-list-validation';
import {
  apartmentInputAddress,
  apartmentTable,
  buildApartmentForm,
} from './apartment-form-sheet';
import {
  migrationColumnTitle,
  styleDetailSheet,
  hasDetailSections,
  isDetailSectionRow,
} from './migration-sheet-style';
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

/** 辅助工作表：批次下载回传的校验问题表。模板包含四张业务工作表 */
export const ISSUES_SHEET_NAME = '校验问题';

/** 工作表键 → 工作表名（校验问题表按工作表名列展示） */
const SHEET_DISPLAY_NAMES: Record<MigrationSheetKey, string> = {
  apartments: APARTMENT_IMPORT_SHEET_NAME,
  rooms: ROOMS_SHEET_NAME,
  leases: LEASE_SHEET_NAME,
  openingBills: OPENING_BILLS_SHEET_NAME,
};

/** 解析/构建共用的行载体：行号 + 按列字段名取值 */
export type ImportSheetRow = { rowNumber: number };

/** 缺列报错最多展示的表头个数，避免消息过长 */
const MAX_HEADER_HINT = 10;

@Injectable()
export class HistoryExcelParser {
  /** 空白模板：公寓、出租单元、租约、已结清账单。 */
  buildMigrationTemplate(): Buffer {
    return this.buildMigrationWorkbook({
      apartments: [],
      rooms: [],
      leases: [],
      openingBills: [],
    });
  }

  /** 批次下载：当前行数据（四张业务工作表），有校验问题时附「工作表」定位的问题表 */
  buildMigrationWorkbook(
    rows: MigrationBatchRows,
    issues: ImportRowError[] = [],
  ): Buffer {
    const book = XLSX.utils.book_new();
    if (rows.apartments.length <= 1) {
      XLSX.utils.book_append_sheet(
        book,
        buildApartmentForm(rows.apartments[0]),
        APARTMENT_IMPORT_SHEET_NAME,
      );
    } else {
      // 允许下载旧的多公寓批次，以便按公寓拆分。
      this.appendSheet(
        book,
        APARTMENT_IMPORT_SHEET_NAME,
        APARTMENT_IMPORT_COLUMNS,
        rows.apartments,
      );
    }
    this.appendSheet(
      book,
      ROOMS_SHEET_NAME,
      ROOM_IMPORT_COLUMNS,
      rows.rooms ?? [],
    );
    this.appendLeaseSheet(book, rows.leases);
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
          ['工作表', '位置', '列名', '原因与修正建议'],
          ...issues.map((issue) => [
            issue.sheet ? (SHEET_DISPLAY_NAMES[issue.sheet] ?? '') : '',
            this.issueLocation(rows, issue),
            issue.field
              ? (this.columnHeader(issue.sheet, issue.field) ?? issue.field)
              : '',
            issue.message,
          ]),
        ]),
        ISSUES_SHEET_NAME,
      );
    return writeMigrationWorkbook(book);
  }

  /** 每个费用名称占一列，每行仅填写本租约适用的月金额。 */
  private appendLeaseSheet(book: XLSX.WorkBook, leases: ImportBatchRow[]) {
    const columns = new Map<string, ImportColumnDescriptor>();
    const rows = leases.map((row) => {
      const values: Record<string, unknown> = { ...row };
      const fees = [...(row.monthlyFees ?? [])];
      for (const fee of readAdditionalFees(row.additionalFees ?? '[]') ?? [])
        fees.push({
          name: fee.name,
          amount: fee.amount / cycleMonths(row.rentCycle),
        });
      for (const fee of fees) {
        const field = 'monthlyFee:' + fee.name;
        columns.set(field, {
          field,
          header: monthlyFeeHeader(fee.name),
          numeric: true,
        });
        values[field] = Number(values[field] ?? 0) + fee.amount;
      }
      return values;
    });
    this.appendSheet(
      book,
      LEASE_SHEET_NAME,
      [
        ...IMPORT_COLUMNS,
        ...columns.values(),
        ...legacyLeaseColumns.filter(
          (col) =>
            col.field !== 'additionalFees' && col.field !== 'emergencyContact',
        ),
      ],
      rows,
    );
  }

  /** 下载文件按实际输出位置定位问题，公寓首页使用单元格地址。 */
  private issueLocation(rows: MigrationBatchRows, issue: ImportRowError) {
    if (!issue.sheet) return issue.rowNumber;
    if (issue.sheet === 'apartments' && rows.apartments.length <= 1)
      return apartmentInputAddress(issue.field) ?? '公寓台账';
    const records: ImportSheetRow[] = rows[issue.sheet] ?? [];
    const index = records.findIndex((row) => row.rowNumber === issue.rowNumber);
    return index >= 0
      ? index + (issue.sheet === 'apartments' ? 2 : 3)
      : issue.rowNumber;
  }

  /** 追加一个业务工作表：明细字段行上方展示填写分组，数据行按列序取值 */
  private appendSheet(
    book: XLSX.WorkBook,
    sheetName: string,
    columns: ImportColumnDescriptor[],
    rows: object[],
  ): void {
    // 回传旧批次或导出账单时随行保留系统标识，空白模板不包含这些列。
    columns = columns.filter(
      (column) =>
        !column.systemManaged ||
        rows.some(
          (row) => (row as Record<string, unknown>)[column.field] != null,
        ),
    );
    columns.sort(
      (a, b) => Number(!!a.systemManaged) - Number(!!b.systemManaged),
    );
    const sheet = XLSX.utils.aoa_to_sheet([
      ...(hasDetailSections(sheetName) ? [[]] : []),
      columns.map(migrationColumnTitle),
      ...rows.map((row) =>
        columns.map(
          (column) => (row as Record<string, unknown>)[column.field] ?? '',
        ),
      ),
    ]);
    styleDetailSheet(sheet, columns, rows.length, sheetName);
    columns.forEach((column, index) => {
      if (column.systemManaged) sheet['!cols']![index].hidden = true;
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

  /**
   * 解析公寓、单元、租约与期初账单。公寓和租约工作表须存在（允许仅表头），
   * 表头偏离模板都指名报错，不静默丢弃。行号与 Excel 实际位置一致，
   * 各工作表行号独立。所有工作表均为空时报错。
   */
  parseMigrationWorkbook(buffer: Buffer): MigrationBatchRows {
    const workbook = this.readWorkbook(buffer);
    const apartmentsKey = this.findSheet(workbook, APARTMENT_IMPORT_SHEET_NAME);
    const leasesKey = this.findSheet(workbook, LEASE_SHEET_NAME);
    const roomsKey = workbook.SheetNames.find(
      (name) => name.trim() === ROOMS_SHEET_NAME,
    );
    const billSheets = workbook.SheetNames.filter((name) =>
      [OPENING_BILLS_SHEET_NAME, '期初未结账单'].includes(name.trim()),
    );
    if (billSheets.length > 1)
      throw new BadRequestException('请将历史账单放在同一张账单工作表');
    const [openingKey] = billSheets;
    this.assertKnownSheets(workbook);
    const rows: MigrationBatchRows = {
      apartments: this.parseSheet<ApartmentImportRow>(
        apartmentTable(workbook.Sheets[apartmentsKey]),
        APARTMENT_IMPORT_COLUMNS,
        APARTMENT_IMPORT_SHEET_NAME,
      ),
      rooms: roomsKey
        ? this.parseSheet<RoomImportRow>(
            workbook.Sheets[roomsKey],
            ROOM_IMPORT_COLUMNS,
            ROOMS_SHEET_NAME,
          )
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
    workbookApartmentCode(rows);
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

  /** 有内容却不被识别的工作表必须指名报错，否则用户以为导入成功；填写说明和校验问题属于辅助表 */
  private assertKnownSheets(workbook: XLSX.WorkBook): void {
    const requiredSheets = Object.values(SHEET_DISPLAY_NAMES);
    const known = [
      ...requiredSheets,
      '填写说明',
      '期初未结账单',
      ISSUES_SHEET_NAME,
    ];
    const unknown = workbook.SheetNames.filter(
      (name) =>
        !known.includes(name.trim()) && this.hasContent(workbook.Sheets[name]),
    );
    if (!unknown.length) return;
    throw new BadRequestException(
      `未识别的工作表${this.describeSheetNames(unknown)}，请删除后再上传；模板需包含以下业务工作表：${this.describeSheetNames(requiredSheets)}`,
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
    if (rows > MAX_IMPORT_ROWS + 2 || columns > 100) {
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
    const headerIndex = isDetailSectionRow(sheetName, rows[0]) ? 1 : 0;
    if (rows.length - headerIndex - 1 > MAX_IMPORT_ROWS)
      throw new BadRequestException(
        `工作表范围超过上限（最多 ${MAX_IMPORT_ROWS} 行）`,
      );
    const headerRow = rows[headerIndex].map((cell) =>
      typeof cell === 'string'
        ? cell
            .trim()
            .replace(/^\*\s*/, '')
            .replace(/^(房间号)（应[收付]时）$/, '$1')
        : '',
    );
    if (
      new Set(headerRow.filter(Boolean)).size !==
      headerRow.filter(Boolean).length
    )
      throw new BadRequestException(`「${sheetName}」有重复列名`);
    if (headerRow.includes('已出账至月份'))
      throw new BadRequestException(
        '请核对旧台账的收付情况，将「已出账至月份」更新为「账单已结清月份」后重新上传',
      );
    const customColumns: ImportColumnDescriptor[] = [];
    if (sheetName === LEASE_SHEET_NAME) {
      columns = [...columns, ...legacyLeaseColumns];
      const known = new Set(
        columns.map((col) => col.header).concat(['押金', '钥匙押金']),
      );
      const names = new Set<string>();
      for (const header of headerRow.filter(Boolean)) {
        if (known.has(header)) continue;
        const name = header.replace(/^月费：/, '').trim();
        if (!name || name.length > 100 || names.has(name))
          throw new BadRequestException(
            `租约台账的月费名称无效或重复：「${header}」`,
          );
        names.add(name);
        customColumns.push({
          header,
          field: 'monthlyFee:' + name,
          numeric: true,
        });
      }
      columns = [...columns, ...customColumns];
    }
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
    for (let i = headerIndex + 1; i < rows.length; i++) {
      const raw = [...rows[i]];
      if (
        sheetName === LEASE_SHEET_NAME &&
        raw.some(
          (value, index) => !headerRow[index] && this.isFilledCell(value),
        )
      )
        throw new BadRequestException(
          `租约台账第 ${i + 1} 行有金额或内容缺少列名，请填写费用名称`,
        );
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
      const row = this.mapRow<T>(i + 1, raw, columns, columnIndexMap);
      const values = row as Record<string, unknown>;
      const fees = customColumns.flatMap(({ field }) => {
        const amount = values[field];
        delete values[field];
        return typeof amount === 'number'
          ? [{ name: field.slice('monthlyFee:'.length), amount }]
          : [];
      });
      if (fees.length) values.monthlyFees = fees;
      result.push(row);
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
    const indexByHeader = new Map<string, number>();
    headerRow.forEach((name, index) => {
      indexByHeader.set(name, index);
    });
    const map: Partial<Record<string, number>> = {};
    for (const col of columns) {
      const legacyHeader =
        col.field === 'settledAmount'
          ? '已核销金额'
          : col.field === 'depositAmount'
            ? '押金'
            : col.field === 'keyDepositAmount'
              ? '钥匙押金'
              : '';
      const index =
        indexByHeader.get(col.header) ??
        (legacyHeader ? indexByHeader.get(legacyHeader) : undefined);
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
        const number = this.toNumber(value);
        if (number !== undefined && !Number.isFinite(number))
          throw new BadRequestException(
            `第 ${rowNumber} 行「${col.header}」须为有效数字`,
          );
        row[col.field] = number;
      } else if (col.field === 'settledThroughMonth' && value instanceof Date) {
        row[col.field] = this.formatDate(value).slice(0, 7);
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
      return value.trim() || undefined;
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
