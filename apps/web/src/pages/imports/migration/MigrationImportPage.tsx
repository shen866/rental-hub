import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { DownlandOutline, UploadOutline } from 'antd-mobile-icons';
import { Button, Card, Dialog, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import {
  getMigrationImportsControllerDownloadTemplateUrl,
  getMigrationImportsControllerExportSystemDataUrl,
  getMigrationImportsControllerListBatchesQueryKey,
  useMigrationImportsControllerCreateBatch,
  useMigrationImportsControllerCreateSmart,
  useMigrationImportsControllerCreateDraft,
} from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import usePageBack from '../../../hooks/usePageBack';
import { getErrorMessage } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import MigrationBatchHistory from './MigrationBatchHistory';
import { downloadFile } from '../../../lib/download-file';
import { readWorkbook } from './migration-file';

/** 上传迁入工作簿、下载模板并查看批次历史。 */
export default function MigrationImportPage({
  onboarding = false,
}: {
  onboarding?: boolean;
}) {
  const goBack = usePageBack();
  const navigate = useBusinessNavigate();
  const queryClient = useQueryClient();
  const { user, apartment } = useAuth();
  const [templatePending, setTemplatePending] = useState(false);
  const [exportPending, setExportPending] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const canManage = hasPermission(user, 'import:manage');
  const showError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });

  const openBatch = async (response: { data: { id: string } }) => {
    await queryClient.invalidateQueries({
      queryKey: getMigrationImportsControllerListBatchesQueryKey(),
    });
    void navigate(`/imports/migration/${response.data.id}`);
  };
  const createBatch = useMigrationImportsControllerCreateBatch({
    mutation: { onSuccess: openBatch, onError: showError },
  });
  const createDraft = useMigrationImportsControllerCreateDraft({
    mutation: { onSuccess: openBatch, onError: showError },
  });
  const smart = useMigrationImportsControllerCreateSmart({
    mutation: { onSuccess: openBatch, onError: showError },
  });
  const template = useRef(false);
  const starting =
    smart.isPending || createBatch.isPending || createDraft.isPending;
  const canExport = hasPermission(user, 'data:export');
  /** 下载导入模板，并在请求结束时恢复按钮状态。 */
  const downloadTemplate = async () => {
    setTemplatePending(true);
    try {
      await downloadFile(
        getMigrationImportsControllerDownloadTemplateUrl(),
        'migration-import-template.xlsx',
      );
    } catch (error) {
      showError(error);
    } finally {
      setTemplatePending(false);
    }
  };
  /** 导出系统数据文件，并在请求结束时恢复按钮状态。 */
  const exportSystemData = async () => {
    setExportPending(true);
    try {
      await downloadFile(
        getMigrationImportsControllerExportSystemDataUrl(),
        'migration-export.zip',
      );
    } catch (error) {
      showError(error);
    } finally {
      setExportPending(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = readWorkbook(event);
    if (file)
      (template.current ? createBatch : smart).mutate({ data: { file } });
  };
  if (!canManage && (onboarding || !canExport)) {
    return (
      <DetailPageLayout
        inShell
        title={onboarding ? '录入在营公寓' : '数据迁移'}
        back={() => goBack(onboarding ? '/apartments' : '/more')}
      >
        <Card
          className="card-frame bg-surface"
          headerClassName="section-heading"
          title={<h2>数据迁移</h2>}
        >
          <p className="supporting-text">当前账号没有访问此功能的权限。</p>
        </Card>
      </DetailPageLayout>
    );
  }
  return (
    <DetailPageLayout
      inShell
      title={onboarding ? '录入在营公寓' : '数据迁移'}
      back={() => goBack(onboarding ? '/apartments' : '/more')}
    >
      {canManage && (
        <div className="grid gap-3 md:grid-cols-2">
          <section className="card-frame bg-surface p-4 md:p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2>从 Excel 迁入</h2>
              <Button
                size="small"
                type="button"
                fill="none"
                onClick={() =>
                  void Dialog.alert({
                    title: '填写说明',
                    content: (
                      <div className="text-left text-muted [&_strong]:block [&_strong]:text-ink">
                        <p>
                          <strong>公寓台账</strong>
                          填写房东、拿房合同及通用费用。公寓和租约编号由系统生成。
                        </p>
                        <p>
                          <strong>房间与租约</strong>
                          每份在住租约填一行，房间自动建档。管理费、卫生费、网费和自定义月费都填每月金额。自定义月费直接以费用名新增一列。空房填在「房间」工作表。
                        </p>
                        <p>
                          <strong>历史账单（选填）</strong>
                          仅填写全额结清的账单，可补录当月流水。应收按房间号关联租约，应付关联拿房合同。「账单已结清月份」填该户全部账单已收齐的最后一个月，系统从次月开始出账。
                        </p>
                        <p>
                          每张明细表最多 1000 行。上传后核对批次，再确认迁入。
                        </p>
                      </div>
                    ),
                    confirmText: '知道了',
                  })
                }
              >
                填写说明
              </Button>
            </div>
            <p className="supporting-text mb-4">
              {apartment
                ? '迁入「' + apartment.name + ' · ' + apartment.address + '」。'
                : '每个文件对应一套公寓，'}
              支持系统模板或自有台账。上传 .xlsx 文件（最大 5
              MB）后可调整字段映射。
            </p>
            <div className="grid grid-cols-2 gap-2 [&>button:first-child]:col-span-full">
              <Button
                size="middle"
                color="primary"
                disabled={starting}
                loading={smart.isPending}
                onClick={() => {
                  template.current = false;
                  inputRef.current?.click();
                }}
              >
                <UploadOutline aria-hidden="true" />
                智能识别 Excel
              </Button>
              <Button
                size="small"
                disabled={starting}
                loading={createBatch.isPending}
                onClick={() => {
                  template.current = true;
                  inputRef.current?.click();
                }}
              >
                上传系统模板
              </Button>
              <Button
                size="small"
                loading={templatePending}
                onClick={downloadTemplate}
              >
                <DownlandOutline aria-hidden="true" />
                下载模板
              </Button>
            </div>
          </section>
          <section className="card-frame bg-surface p-4 md:p-5">
            <h2>在线填写</h2>
            <p className="supporting-text mb-4">
              逐项录入公寓、房间、租约和账单，草稿可在迁入批次中继续办理。
            </p>
            <Button
              size="small"
              fill="outline"
              disabled={starting}
              loading={createDraft.isPending}
              onClick={() => createDraft.mutate()}
            >
              新建录入草稿
            </Button>
            <input
              ref={inputRef}
              hidden
              type="file"
              accept=".xlsx"
              onChange={handleFileChange}
            />
          </section>
        </div>
      )}
      {canExport && !onboarding && (
        <section className="card-frame bg-surface flex items-center justify-between flex-wrap gap-3 p-4">
          <div>
            <h2>{apartment ? '导出本公寓' : '导出公寓'}</h2>
            <p className="supporting-text mt-1">
              {apartment
                ? '只包含「' +
                  apartment.name +
                  ' · ' +
                  apartment.address +
                  '」的数据'
                : '每套公寓独立成表，打包下载'}
            </p>
          </div>
          <Button
            size="small"
            loading={exportPending}
            onClick={exportSystemData}
          >
            <DownlandOutline aria-hidden="true" />
            导出 ZIP
          </Button>
        </section>
      )}
      {canManage && <MigrationBatchHistory pendingFirst={onboarding} />}
    </DetailPageLayout>
  );
}
