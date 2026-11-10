import type { ComponentType } from 'react';
import type { QueryKey, UseMutationResult } from '@tanstack/react-query';
import type {
  ImportBatch,
  MigrationImportsControllerListBatchesParams,
  useMigrationImportsControllerAddBatchRow,
  useMigrationImportsControllerCreateBatch,
  useMigrationImportsControllerDeleteBatchRow,
  useMigrationImportsControllerGetBatch,
  useMigrationImportsControllerListBatches,
  useMigrationImportsControllerRemoveBatch,
  useMigrationImportsControllerUpdateBatchRow,
  useMigrationImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import type { ImportFieldDef, MigrationSheetKey } from './import-fields';

export const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');

/** 提交迁入 hook 的入参：确认响应结构随迁入类型不同，数据统一由 formatConfirmSuccess 解读 */
export interface ConfirmBatchOptions {
  mutation?: {
    onSuccess?: (
      response: { data: unknown },
      variables: { batchId: string },
    ) => unknown;
    onError?: (error: unknown) => unknown;
  };
}

export type ConfirmBatchHook = (
  options?: ConfirmBatchOptions,
) => UseMutationResult<unknown, unknown, { batchId: string }, unknown>;

/** 迁入批次的工作表配置：一个 Excel 工作表一套字段元数据与展示文案 */
export interface ImportSheetConfig {
  /** 工作表键：行编辑端点按此路由（apartments / leases） */
  key: MigrationSheetKey;
  /** 工作表名称：Tabs 标签（与 Excel 工作表名一致） */
  title: string;
  /** 行数据称呼：新增行按钮与确认文案中的行类型说明 */
  rowLabel: string;
  /** 行字段元数据（批次行表格列与在线编辑表单） */
  fields: ImportFieldDef[];
}

/**
 * 迁入类型（kind）配置：多工作表字段元数据、API 路径与 hooks、文案、结果视图。
 * 数据迁入（公寓台账 + 租约台账）共用一套批次生命周期 UI，差异全部收敛到该配置。
 */
export interface ImportKindConfig {
  /** 工作表配置（行表格 Tabs 按此渲染） */
  sheets: ImportSheetConfig[];
  /** 列表页路由（详情页为 `${listRoute}/batches/:batchId`） */
  listRoute: string;
  /** 后端路由前缀（模板下载、批次数据下载等无生成 hook 的端点） */
  apiPath: string;
  /** 模板下载文件名 */
  templateFileName: string;
  copy: {
    /** 列表页迁入规则 Alert */
    rules: string[];
    /** 上传区的格式说明 */
    uploadHint: string;
    /** 校验通过但带提示时的举例说明 */
    warningExamples: string;
    /** 迁入确认页副标题 */
    confirmPageSub: string;
    /** 提交迁入确认弹窗 */
    confirmModalTitle: (totalRows: number) => string;
    confirmModalContent: string;
    /** 提交成功提示（按确认响应数据组织文案） */
    formatConfirmSuccess: (data: unknown) => string;
  };
  hooks: {
    useListBatches: typeof useMigrationImportsControllerListBatches;
    getListBatchesQueryKey: (
      params?: MigrationImportsControllerListBatchesParams,
    ) => QueryKey;
    useGetBatch: typeof useMigrationImportsControllerGetBatch;
    getGetBatchQueryKey: (batchId: string) => QueryKey;
    useCreateBatch: typeof useMigrationImportsControllerCreateBatch;
    useRemoveBatch: typeof useMigrationImportsControllerRemoveBatch;
    useUploadBatchFile: typeof useMigrationImportsControllerUploadBatchFile;
    useAddBatchRow: typeof useMigrationImportsControllerAddBatchRow;
    useUpdateBatchRow: typeof useMigrationImportsControllerUpdateBatchRow;
    useDeleteBatchRow: typeof useMigrationImportsControllerDeleteBatchRow;
    useConfirmBatch: ConfirmBatchHook;
  };
  /** 已迁入批次的结果视图 */
  Result: ComponentType<{ batch: ImportBatch }>;
}
