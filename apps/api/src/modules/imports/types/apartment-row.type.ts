import type { ApartmentLeaseDefaults } from '../apartment-lease-defaults';

/** 公寓迁入：一行 = 一套公寓 + 一份拿房合同（+房东建档 + 押金按已付登记 + 总表基线读数）。 */

/** 公寓迁入模板唯一的工作表名，识别与报错文案共用 */
export const APARTMENT_IMPORT_SHEET_NAME = '公寓台账';

/** 行字段取值类型：字符串字段 / 数字字段，解析后统一为这两种 */
export interface ApartmentImportRowFields extends ApartmentLeaseDefaults {
  /** 公寓编号：批内唯一，迁入后持久化为 apartments.code，供后续批次按编号引用 */
  apartmentCode: string;
  apartmentName: string;
  address: string;
  landlordName: string;
  landlordPhone: string;
  startDate: string;
  endDate: string;
  billedThroughMonth: string;
  nextBillingDate: string;
  rentAmount: number;
  rentCycle: string;
  paymentDay: number;
  rentStartDate: string;
  escalations: string;
  depositAmount: number;
  depositPaidAmount: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  waterBaseline: number;
  powerBaseline: number;
}

export type ApartmentImportRowField = keyof ApartmentImportRowFields;

/** 批次中的一行公寓拿房资料；字段缺省表示 Excel 单元格留空 */
export type ApartmentImportRow = {
  rowNumber: number;
} & Partial<ApartmentImportRowFields>;

/** 公寓迁入提交后每行的落地结果（拿房合同无编号，以 ID 追溯） */
export interface ApartmentImportOutcome {
  rowNumber: number;
  apartmentId: string;
  masterLeaseId: string;
  landlordId: string;
  apartmentCreated: boolean;
  landlordCreated: boolean;
}
