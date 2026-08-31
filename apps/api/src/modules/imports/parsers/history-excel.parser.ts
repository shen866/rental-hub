import { BadRequestException, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { HistoryRow } from '../types/history-row.type';

/** Excel 列名到字段的映射 */
const COLUMN_MAP: Record<string, string> = {
  公寓名称: 'apartmentName',
  房间号: 'roomNo',
  租客姓名: 'tenantName',
  租客手机号: 'tenantPhone',
  账单年月: 'billingMonth',
  租约开始日期: 'leaseStartDate',
  租约结束日期: 'leaseEndDate',
  租金: 'rentAmount',
  水费_上期读数: 'waterPreviousReading',
  水费_本期读数: 'waterCurrentReading',
  水费_单价: 'waterUnitPrice',
  水费_金额: 'waterAmount',
  电费_上期读数: 'powerPreviousReading',
  电费_本期读数: 'powerCurrentReading',
  电费_单价: 'powerUnitPrice',
  电费_金额: 'powerAmount',
  其他费用1_名称: 'otherFee_1_name',
  其他费用1_金额: 'otherFee_1_amount',
  其他费用2_名称: 'otherFee_2_name',
  其他费用2_金额: 'otherFee_2_amount',
  其他费用3_名称: 'otherFee_3_name',
  其他费用3_金额: 'otherFee_3_amount',
  实收金额: 'paidAmount',
  收款日期: 'paidAt',
  收款方式: 'paymentMethod',
  备注: 'note',
};

const REQUIRED_COLUMNS = [
  '公寓名称',
  '房间号',
  '租客姓名',
  '租客手机号',
  '账单年月',
  '租金',
];

/** 月度台账 Excel 解析器 */
@Injectable()
export class HistoryExcelParser {
  /** 解析上传的 Excel buffer，返回原始行数据 */
  parse(buffer: Buffer): HistoryRow[] {
    const workbook = this.readWorkbook(buffer);
    const sheetName = this.resolveSheetName(workbook);
    const worksheet = workbook.Sheets[sheetName];

    const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      blankrows: true,
    });

    if (rows.length < 2) {
      throw new BadRequestException('Excel 内容为空或缺少标题行');
    }

    const headerRow = rows[0].map((cell) =>
      typeof cell === 'string' ? cell.trim() : '',
    );
    const columnIndexMap = this.buildColumnIndexMap(headerRow);

    const missingColumns = REQUIRED_COLUMNS.filter(
      (col) => columnIndexMap[col] === undefined,
    );
    if (missingColumns.length > 0) {
      throw new BadRequestException(
        `Excel 缺少必填列：${missingColumns.join('、')}`,
      );
    }

    const result: HistoryRow[] = [];
    for (let i = 1; i < rows.length; i++) {
      const raw = rows[i];
      if (this.isEmptyRow(raw, columnIndexMap)) continue;
      result.push(this.mapRow(i + 1, raw, columnIndexMap));
    }

    if (result.length === 0) {
      throw new BadRequestException('Excel 中没有有效数据行');
    }

    return result;
  }

  /** 解析工作簿对象 */
  readWorkbook(buffer: Buffer): XLSX.WorkBook {
    try {
      return XLSX.read(buffer, { type: 'buffer' });
    } catch {
      throw new BadRequestException('无法解析 Excel 文件，请检查文件格式');
    }
  }

  private resolveSheetName(workbook: XLSX.WorkBook): string {
    const target = workbook.SheetNames.find(
      (name) => name.trim() === '月度台账',
    );
    if (target) return target;
    if (workbook.SheetNames.length === 1) return workbook.SheetNames[0];
    throw new BadRequestException('Excel 中未找到「月度台账」工作表');
  }

  private buildColumnIndexMap(headerRow: string[]): Record<string, number> {
    const map: Record<string, number> = {};
    headerRow.forEach((name, index) => {
      if (COLUMN_MAP[name]) {
        map[name] = index;
      }
    });
    return map;
  }

  private isEmptyRow(
    raw: unknown[],
    columnIndexMap: Record<string, number>,
  ): boolean {
    const keyColumns = ['公寓名称', '房间号', '租客手机号', '账单年月'];
    return keyColumns.every((col) => {
      const index = columnIndexMap[col];
      if (index === undefined) return true;
      const value = raw[index];
      if (value === undefined || value === null) return true;
      if (typeof value !== 'string' && typeof value !== 'number') return false;
      return String(value).trim() === '';
    });
  }

  private mapRow(
    rowNumber: number,
    raw: unknown[],
    columnIndexMap: Record<string, number>,
  ): HistoryRow {
    const getString = (col: string): string | undefined => {
      const index = columnIndexMap[col];
      if (index === undefined) return undefined;
      const value = raw[index];
      if (value === undefined || value === null) return undefined;
      if (typeof value !== 'string' && typeof value !== 'number')
        return undefined;
      return String(value).trim();
    };

    const getNumber = (col: string): number | undefined => {
      const index = columnIndexMap[col];
      if (index === undefined) return undefined;
      const value = raw[index];
      if (value === undefined || value === null) return undefined;
      if (typeof value !== 'string' && typeof value !== 'number')
        return undefined;
      const num =
        typeof value === 'number' ? value : Number(String(value).trim());
      return Number.isNaN(num) ? undefined : num;
    };

    const otherFees: Array<{ name?: string; amount?: number }> = [];
    for (let i = 1; i <= 3; i++) {
      const name = getString(`其他费用${i}_名称`);
      const amount = getNumber(`其他费用${i}_金额`);
      if (name !== undefined || amount !== undefined) {
        otherFees.push({ name, amount });
      }
    }

    return {
      rowNumber,
      apartmentName: getString('公寓名称'),
      roomNo: getString('房间号'),
      tenantName: getString('租客姓名'),
      tenantPhone: getString('租客手机号'),
      billingMonth: getString('账单年月'),
      leaseStartDate: getString('租约开始日期'),
      leaseEndDate: getString('租约结束日期'),
      rentAmount: getNumber('租金'),
      waterPreviousReading: getNumber('水费_上期读数'),
      waterCurrentReading: getNumber('水费_本期读数'),
      waterUnitPrice: getNumber('水费_单价'),
      waterAmount: getNumber('水费_金额'),
      powerPreviousReading: getNumber('电费_上期读数'),
      powerCurrentReading: getNumber('电费_本期读数'),
      powerUnitPrice: getNumber('电费_单价'),
      powerAmount: getNumber('电费_金额'),
      otherFees,
      paidAmount: getNumber('实收金额'),
      paidAt: getString('收款日期'),
      paymentMethod: getString('收款方式'),
      note: getString('备注'),
    };
  }
}
