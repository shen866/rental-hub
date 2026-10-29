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
      '一个 Excel 含「公寓台账」「租约台账」两个工作表，先填公寓再填租约，一次上传创建同一批次；',
      '公寓编号批内唯一，迁入后持久化为公寓编号，后续批次可按编号直接引用已有公寓；公寓按编号优先匹配（其次按名称），不存在则新建（需填公寓地址），已有生效拿房合同的公寓不能重复接管；',
      '租约行的「公寓编号」优先关联同文件「公寓台账」行（同一事务内先落公寓），其次匹配系统内已迁入公寓的编号，再按「房间号」落到该公寓的房间；',
      '租约编号留空表示新增，系统自动生成编号，也可导出系统数据后编辑再次迁入更新；',
      '结束日期早于今天的租约迁入后转为不定期租约，请勿导入已过期租约；租客姓名或手机号可留空，将建立占位租客；',
      '租客押金视为全部收齐；付房东押金按已付登记，不计入当日现金流水；',
      '拿房合同结束日期须晚于今天，确认后自接管月起出应付账单，历史账单不会补出；水电结算方式为抄表结算时须填总表单价与总表水电读数，总表读数作为接管月水电计费基线，缺失将产生缺初始读数的抄表任务；',
      '水费/电费单价与水表/电表上期读数为必填，用于迁入后按表接续水电计量，缺失将产生缺初始读数的抄表任务；',
      '不支持递增档位与免租换算，需要这些的请走拿房签约流程。',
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
