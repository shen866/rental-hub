import { getMigrationImportsControllerDownloadTemplateUrl } from '@rental-hub/api-client';
import { Button } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';
import type { ImportKindConfig } from './import-kind';

/** 下载模板按钮：从对应迁入类型的后端端点拉取 Excel 模板 */
export default function ImportTemplateButton({
  config,
}: {
  config: ImportKindConfig;
}) {
  const showError = useErrorMessage();
  const templateMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        getMigrationImportsControllerDownloadTemplateUrl(),
        config.templateFileName,
      ),
    onError: showError,
  });
  return (
    <Button
      icon={<DownloadOutlined />}
      loading={templateMutation.isPending}
      onClick={() => templateMutation.mutate()}
    >
      下载模板
    </Button>
  );
}
