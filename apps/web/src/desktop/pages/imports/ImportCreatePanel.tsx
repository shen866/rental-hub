import ImportTemplateButton from './ImportTemplateButton';
import { Collapse, App, Space, Typography, Upload } from 'antd';
import { InboxOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { PageCard } from '../../components';
import { useErrorMessage } from '../../lib/http';
import type { ImportKindConfig } from './import-kind';

/** 迁入新建区：迁入规则说明 + 上传 Excel 创建批次，创建成功后进入迁入确认 */
export default function ImportCreatePanel({
  config,
}: {
  config: ImportKindConfig;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const createMutation = config.hooks.useCreateBatch({
    mutation: {
      onSuccess: async (response) => {
        await queryClient.invalidateQueries({
          queryKey: config.hooks.getListBatchesQueryKey(),
        });
        message.success('批次已创建，请核对后提交迁入');
        void navigate(`${config.listRoute}/batches/${response.data.id}`);
      },
      onError: showError,
    },
  });

  /** 校验文件类型与大小后直接创建批次 */
  const chooseFile = (file: File) => {
    if (
      !file.name.toLowerCase().endsWith('.xlsx') ||
      file.size > 5 * 1024 * 1024
    ) {
      message.error('请选择不超过 5 MB 的 .xlsx 文件');
      return Upload.LIST_IGNORE;
    }
    createMutation.mutate({ data: { file } });
    return Upload.LIST_IGNORE;
  };

  return (
    <PageCard title="导入数据" extra={<ImportTemplateButton config={config} />}>
      <Space orientation="vertical" size="large" style={{ width: '100%' }}>
        <Typography.Text>
          下载模板或使用迁移导出文件。* 表示必填，日期按 YYYY-MM-DD
          填写，房间号按文本填写以保留前导零。上传后先核对批次，修正校验错误并确认后才写入业务数据。
        </Typography.Text>
        <Collapse
          items={[
            {
              key: 'instructions',
              label: '工作表填写说明',
              children: (
                <ul>
                  {config.copy.rules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              ),
            },
          ]}
        />
        <Upload.Dragger
          accept=".xlsx"
          showUploadList={false}
          maxCount={1}
          beforeUpload={chooseFile}
          disabled={createMutation.isPending}
        >
          <p>
            <InboxOutlined style={{ fontSize: 32 }} />
          </p>
          <Typography.Paragraph>
            拖入 Excel 文件，或点击选择
          </Typography.Paragraph>
          <Typography.Text type="secondary">
            {config.copy.uploadHint}
          </Typography.Text>
        </Upload.Dragger>
      </Space>
    </PageCard>
  );
}
