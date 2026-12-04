import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { DownlandOutline, FileOutline, UploadOutline } from 'antd-mobile-icons';
import { Button, Card, Dialog, Toast, NavBar } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  getMigrationImportsControllerDownloadTemplateUrl,
  getMigrationImportsControllerExportSystemDataUrl,
  getMigrationImportsControllerListBatchesQueryKey,
  useMigrationImportsControllerCreateBatch,
} from '@rental-hub/api-client';
import { useAuth } from '../../../auth/AuthContext';
import usePageBack from '../../../hooks/usePageBack';
import { getErrorMessage } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import MigrationBatchHistory from './MigrationBatchHistory';
import { downloadFile, readWorkbook } from './migration-file';
import localStyles from './MigrationImportPage.module.css';
import cardStyles from '../../../styles/card.module.css';
import headerStyles from '../../../styles/page-header.module.css';
import styles from './MigrationHome.module.css';
import layoutStyles from '../../../styles/layout.module.css';

/** 上传迁入工作簿、下载模板并查看批次历史。 */
export default function MigrationImportPage() {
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

  const createBatch = useMigrationImportsControllerCreateBatch({
    mutation: {
      onSuccess: async (response) => {
        await queryClient.invalidateQueries({
          queryKey: getMigrationImportsControllerListBatchesQueryKey(),
        });
        void navigate(`/imports/migration/${response.data.id}`);
      },
      onError: showError,
    },
  });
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
  const pageHeader = (
    <header className={headerStyles.pageHeader}>
      <NavBar
        className={headerStyles.pageHeaderNav}
        onBack={() => goBack('/more')}
      >
        <h1>数据迁移</h1>
      </NavBar>
    </header>
  );
  if (!canManage && !canExport) {
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Card
          className={cardStyles.card}
          headerClassName={cardStyles.sectionHeading}
          title={<h2>数据迁移</h2>}
        >
          <p className={layoutStyles.emptyHint}>
            当前账号没有访问此功能的权限。
          </p>
        </Card>
      </div>
    );
  }
  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      {canManage && (
        <section className={styles.importPanel}>
          <div className={styles.heading}>
            <span className={localStyles.fileIcon}>
              <FileOutline />
            </span>
            <h2>迁入公寓</h2>
            <Button
              size="small"
              type="button"
              fill="none"
              onClick={() =>
                void Dialog.alert({
                  title: '填写说明',
                  content: (
                    <div className={localStyles.guide}>
                      <p>
                        <strong>公寓台账</strong>
                        填写房东、拿房合同及通用费用。公寓和租约编号由系统生成。
                      </p>
                      <p>
                        <strong>出租单元与租约</strong>
                        每份在住租约填一行，房间自动建档。空房或需补充户型时填写出租单元。
                      </p>
                      <p>
                        <strong>历史账单（选填）</strong>
                        应收按房间号关联租约，应付关联拿房合同。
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
          <p className={styles.fileHint}>
            每套公寓一个 Excel 文件 · .xlsx · 上限 5 MB
          </p>
          <div className={localStyles.actions}>
            <Button
              size="small"
              color="primary"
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
          <input
            ref={inputRef}
            hidden
            type="file"
            accept=".xlsx"
            onChange={handleFileChange}
          />
        </section>
      )}
      {canExport && (
        <section className={styles.exportPanel}>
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
      {canManage && <MigrationBatchHistory />}
    </div>
  );
}
