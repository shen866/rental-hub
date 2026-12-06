import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { DownlandOutline, FileOutline, UploadOutline } from 'antd-mobile-icons';
import { Button, Card, Dialog, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  getMigrationImportsControllerDownloadTemplateUrl,
  getMigrationImportsControllerExportSystemDataUrl,
  getMigrationImportsControllerListBatchesQueryKey,
  useMigrationImportsControllerCreateBatch,
  useMigrationImportsControllerCreateDraft,
} from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import usePageBack from '../../../hooks/usePageBack';
import { getErrorMessage } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import MigrationBatchHistory from './MigrationBatchHistory';
import { downloadFile, readWorkbook } from './migration-file';

/** 上传迁入工作簿、下载模板并查看批次历史。 */
export default function MigrationImportPage({
  onboarding = false,
}: {
  onboarding?: boolean;
}) {
  const goBack = usePageBack();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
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
  const starting = createBatch.isPending || createDraft.isPending;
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
    if (file) createBatch.mutate({ data: { file } });
  };
  if (!canManage && (onboarding || !canExport)) {
    return (
      <DetailPageLayout
        desktopDrawer
        title={onboarding ? '录入在营公寓' : '数据迁移'}
        back={() => goBack(onboarding ? '/apartments' : '/more')}
      >
        <Card
          className="card-frame"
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
      desktopDrawer
      title={onboarding ? '录入在营公寓' : '数据迁移'}
      back={() => goBack(onboarding ? '/apartments' : '/more')}
    >
      {canManage && (
        <section className="rounded-ui-card bg-surface overflow-hidden p-4 border border-solid border-line">
          <div className="flex gap-2 items-center">
            <span className="grid place-items-center bg-surface text-primary text-[23px] w-10 h-10 rounded-[12px]">
              <FileOutline />
            </span>
            <h2>准备公寓台账</h2>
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
                        <strong>出租单元与租约</strong>
                        每份在住租约填一行，房间自动建档。管理费、卫生费、网费和自定义月费都填每月金额，季付乘
                        3、年付乘
                        12。自定义月费直接以费用名新增一列。空房填写出租单元。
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
          <p
            className="[margin:var(--space-8)_0_var(--space-16)] text-muted text-ui-meta p-3
            [border:1px_dashed_var(--field-border)] rounded-field [background:var(--adm-color-fill-content)]"
          >
            每套公寓一个 Excel 文件 · .xlsx · 上限 5 MB
          </p>
          <div className="grid grid-cols-[3fr_2fr] gap-2">
            <Button
              size="small"
              color="primary"
              disabled={starting}
              loading={createBatch.isPending}
              onClick={() => inputRef.current?.click()}
            >
              <UploadOutline aria-hidden="true" />
              上传工作簿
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
          <Button
            block
            className="mt-3"
            disabled={starting}
            loading={createDraft.isPending}
            onClick={() => createDraft.mutate()}
          >
            在线填写
          </Button>
          <input
            ref={inputRef}
            hidden
            type="file"
            accept=".xlsx"
            onChange={handleFileChange}
          />
        </section>
      )}
      {canExport && !onboarding && (
        <section
          className="rounded-ui-card bg-surface overflow-hidden flex gap-2 items-center
          [&_p]:[margin:var(--space-8)_0_var(--space-16)] [&_p]:text-muted [&_p]:text-ui-meta py-4 px-4
          justify-between flex-wrap [&_p]:[margin:var(--space-2)_0_0]"
        >
          <div>
            <h2>导出公寓</h2>
            <p>每套公寓独立成表，打包下载</p>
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
