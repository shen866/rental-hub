import type { ChangeEvent } from 'react';
import { DownlandOutline, FileOutline, UploadOutline } from 'antd-mobile-icons';
import { Dialog, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getMigrationImportsControllerDownloadTemplateUrl,
  getMigrationImportsControllerExportSystemDataUrl,
  getMigrationImportsControllerListBatchesQueryKey,
  useMigrationImportsControllerCreateBatch,
} from '@rental-hub/api-client';
import ActionButton from '../../components/ActionButton';
import { useAuth } from '../../auth/AuthContext';
import Section from '../../components/Section';
import PageHeader from '../../components/PageHeader';
import { getErrorMessage } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import MigrationBatchHistory from './MigrationBatchHistory';
import styles from './MigrationHome.module.css';
import layoutStyles from '../../styles/layout.module.css';

import { downloadFile, readWorkbook } from './migration-file';
/** 上传迁入工作簿、下载模板并查看批次历史。 */
export default function MigrationImportPage() {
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
  const pageHeader = <PageHeader title="数据迁移" back="/more" />;
  if (!canManage && !canExport) {
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Section title="数据迁移">
          <p className={layoutStyles.emptyHint}>
            当前账号没有访问此功能的权限。
          </p>
        </Section>
      </div>
    );
  }
  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      {canManage && (
        <section className={styles.importPanel}>
          <div className={styles.heading}>
            <span className={styles.fileIcon}>
              <FileOutline />
            </span>
            <h2>迁入公寓</h2>
            <button
              type="button"
              className={styles.help}
              onClick={() =>
                void Dialog.alert({
                  title: '填写说明',
                  content: (
                    <div className={styles.guide}>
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
            </button>
          </div>
          <p className={styles.fileHint}>
            每套公寓一个 Excel 文件 · .xlsx · 上限 5 MB
          </p>
          <div className={styles.actions}>
            <ActionButton
              icon={<UploadOutline />}
              color="primary"
              loading={createBatch.isPending}
              onClick={() => inputRef.current?.click()}
            >
              上传工作簿
            </ActionButton>
            <ActionButton
              icon={<DownlandOutline />}
              loading={templatePending}
              onClick={downloadTemplate}
            >
              下载模板
            </ActionButton>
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
          <ActionButton
            icon={<DownlandOutline />}
            loading={exportPending}
            onClick={exportSystemData}
          >
            导出 ZIP
          </ActionButton>
        </section>
      )}
      {canManage && <MigrationBatchHistory />}
    </div>
  );
}
