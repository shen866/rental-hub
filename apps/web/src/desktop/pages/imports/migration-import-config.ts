import {
  migrationSheets,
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
import type { ConfirmBatchHook, ImportKindConfig } from './import-kind';

const useConfirmBatch: ConfirmBatchHook = (options) =>
  useMigrationImportsControllerConfirmBatch(options);

/** 数据迁入配置：一个 Excel 含公寓台账、出租单元、租约台账和期初未结账单四张工作表，同一事务先落公寓再落租约 */
export const MIGRATION_IMPORT_CONFIG: ImportKindConfig = {
  sheets: migrationSheets,
  listRoute: '/imports/migration',
  templateFileName: 'migration-import-template.xlsx',
  copy: {
    rules: [
      '公寓台账：一行对应一套公寓及其拿房合同。新建公寓须填地址；合同结束日须晚于今天。已有生效拿房合同的公寓不能重复接管。',
      '出租单元：按公寓编号和房间号关联。已租房间应同时填写在住租约。',
      '租约台账：新增时可填新建租约编号，留空则自动分配。更新已迁入租约时填租约编号。水电表底可填 0，押金实际余额按接管日填写。',
      '只填写仍在住的租约。结束日期已过的按不定期租约接管。租客姓名或手机号缺失时会建立占位档案。',
      '期初未结账单：应收填写租约编号，应付填写公寓编号。已核销金额填写接管前已结清的部分。请核对尚未结清的正向费用，每笔只导入一次。',
    ],
    uploadHint:
      '支持 .xlsx，单个文件最多 5 MB，每张业务表最多 1000 行。超过限制时按公寓拆分文件。',
    warningExamples: '房东建档缺手机号、占位租客、转不定期租约等',
    confirmPageSub:
      '提交前可在线修正每一行；提交后公寓与租约立即进入日常经营。',
    confirmModalTitle: (totalRows) => `提交迁入 ${totalRows} 行数据？`,
    confirmModalContent:
      '提交后同一事务内先落公寓（按编号接管或新建，自接管月起出应付账单）再落租约（生成租约编号、登记实际押金余额）；迁入租约一律按在住处理、立即启用出账，结束日期早于今天的转为不定期租约。批次中任一行校验失败则整批不落地。',
    formatConfirmSuccess: (data) => {
      const { apartments, leases, rooms, openingBills } =
        data as MigrationConfirmResultDto;
      return `迁入完成：接管公寓 ${apartments.imported} 套，出租单元 ${rooms} 行，期初账单 ${openingBills} 行，新建租约 ${leases.created} 份，更新 ${leases.updated} 份${leases.unchanged ? `，无变化 ${leases.unchanged} 份` : ''}`;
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
