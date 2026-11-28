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

/** 数据迁入配置：一个 Excel 含公寓台账、出租单元、租约台账和账单四张工作表，同一事务先落公寓再落租约 */
export const MIGRATION_IMPORT_CONFIG: ImportKindConfig = {
  sheets: migrationSheets,
  listRoute: '/imports/migration',
  templateFileName: 'migration-import-template.xlsx',
  copy: {
    sheets: [
      [
        '公寓台账',
        '公寓和租约编号自动生成。填写公寓、房东和拿房合同，设置租客通用水电单价、管理费、网费及卫生费。',
      ],
      [
        '出租单元',
        '登记空房或补充户型时填写。已在租约台账填写的房间可跳过；房态留空时按租约判断已租或空置。',
      ],
      [
        '租约台账',
        '每份在住租约一行。填写房租押金、当前钥匙押金、持有钥匙数和水电表底。按已出账至月份接续。',
      ],
      [
        '账单',
        '可选填已结清或未结清的历史费用，每笔一行。应收填写房间号，应付归属本公寓。',
      ],
    ],
    uploadHint:
      '支持 .xlsx，单个文件最多 5 MB，每张业务表最多 1000 行。一个公寓一个文件。',
    warningExamples: '房东建档缺手机号、待补录租客、转不定期租约等',
    confirmPageSub:
      '提交前可在线修正每一行；提交后公寓与租约立即进入日常经营。',
    confirmModalTitle: (totalRows) => `提交迁入 ${totalRows} 行数据？`,
    confirmModalContent:
      '提交后同一事务内先落公寓（按公寓台账接管或新建，按已出账至月份接续出应付账单）再落租约（生成租约编号、登记押金和持有钥匙数）；迁入租约一律按在住处理、立即启用出账，结束日期早于今天的转为不定期租约。批次中任一行校验失败则整批不落地。',
    formatConfirmSuccess: (data) => {
      const { apartments, leases, rooms, openingBills } =
        data as MigrationConfirmResultDto;
      return `迁入完成：接管公寓 ${apartments.imported} 套，出租单元 ${rooms} 行，历史账单 ${openingBills} 行，新建租约 ${leases.created} 份，更新 ${leases.updated} 份${leases.unchanged ? `，无变化 ${leases.unchanged} 份` : ''}`;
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
