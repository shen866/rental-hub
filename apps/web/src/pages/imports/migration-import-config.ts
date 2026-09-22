import {
  getMigrationImportsControllerGetBatchQueryKey,
  getMigrationImportsControllerListBatchesQueryKey,
  useMigrationImportsControllerAddBatchRow,
  useMigrationImportsControllerConfirmBatch,
  useMigrationImportsControllerCreateBatch,
  useMigrationImportsControllerDeleteBatchRow,
  useMigrationImportsControllerGetBatch,
  useMigrationImportsControllerListBatches,
  useMigrationImportsControllerRemoveBatch,
  useMigrationImportsControllerUpdateBatchRow,
  useMigrationImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import type { MigrationConfirmResultDto } from '@rental-hub/api-client';
import MigrationBatchResult from './MigrationBatchResult';
import { APARTMENT_SHEET_FIELDS, LEASE_SHEET_FIELDS } from './import-fields';
import type { ConfirmBatchHook, ImportKindConfig } from './import-kind';

const useConfirmBatch: ConfirmBatchHook = (options) =>
  useMigrationImportsControllerConfirmBatch(options);

/** 数据迁入配置：一个 Excel 含「公寓台账」「租约台账」两个工作表，同一事务先落公寓再落租约 */
export const MIGRATION_IMPORT_CONFIG: ImportKindConfig = {
  sheets: [
    {
      key: 'apartments',
      title: '公寓台账',
      rowLabel: '公寓',
      fields: APARTMENT_SHEET_FIELDS,
    },
    {
      key: 'leases',
      title: '租约台账',
      rowLabel: '租约',
      fields: LEASE_SHEET_FIELDS,
    },
  ],
  listRoute: '/imports/migration',
  apiPath: 'staff/imports/migration',
  templateFileName: 'migration-import-template.xlsx',
  copy: {
    rules: [
      '租约编号留空表示新增，系统自动生成编号，也可导出系统数据后编辑再次迁入更新；',
      '结束日期早于今天的租约迁入后转为不定期租约，请勿导入已过期租约；租客姓名或手机号可留空，将建立占位租客；',
      '租客押金视为全部收齐；付房东押金按已付登记，不计入当日现金流水；',
    ],
    uploadHint:
      '使用模板填写「公寓台账」「租约台账」两个工作表，支持 .xlsx，最多 5 MB、每个工作表 1000 行',
    warningExamples: '房东建档缺手机号、占位租客、转不定期租约等',
    confirmPageSub:
      '提交前可在线修正每一行；提交后公寓与租约立即进入日常经营。',
    confirmModalTitle: (totalRows) => `提交迁入 ${totalRows} 行数据？`,
    confirmModalContent:
      '提交后同一事务内先落公寓（按编号接管或新建，自接管月起出应付账单）再落租约（生成租约编号、押金按「全部收齐」登记、以上期读数接续水电计费）；迁入租约一律按在住处理、立即启用出账，结束日期早于今天的转为不定期租约。批次中任一行校验失败则整批不落地。',
    formatConfirmSuccess: (data) => {
      const { apartments, leases } = data as MigrationConfirmResultDto;
      return `迁入完成：接管公寓 ${apartments.imported} 套，新建租约 ${leases.created} 份，更新 ${leases.updated} 份${leases.unchanged ? `，无变化 ${leases.unchanged} 份` : ''}`;
    },
  },
  hooks: {
    useListBatches: useMigrationImportsControllerListBatches,
    getListBatchesQueryKey: getMigrationImportsControllerListBatchesQueryKey,
    useGetBatch: useMigrationImportsControllerGetBatch,
    getGetBatchQueryKey: getMigrationImportsControllerGetBatchQueryKey,
    useCreateBatch: useMigrationImportsControllerCreateBatch,
    useRemoveBatch: useMigrationImportsControllerRemoveBatch,
    useUploadBatchFile: useMigrationImportsControllerUploadBatchFile,
    useAddBatchRow: useMigrationImportsControllerAddBatchRow,
    useUpdateBatchRow: useMigrationImportsControllerUpdateBatchRow,
    useDeleteBatchRow: useMigrationImportsControllerDeleteBatchRow,
    useConfirmBatch,
  },
  Result: MigrationBatchResult,
};
