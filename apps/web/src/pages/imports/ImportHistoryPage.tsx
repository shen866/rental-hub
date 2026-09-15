import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Collapse,
  DatePicker,
  Form,
  Input,
  Radio,
  Select,
  Space,
  Steps,
  Typography,
  Upload,
} from 'antd';
import { DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { UploadFile } from 'antd/es/upload/interface';
import dayjs, { type Dayjs } from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import {
  getImportsControllerListQueryKey,
  getImportsControllerHandoversQueryKey,
  useImportsControllerConfirm,
  useImportsControllerPreview,
  useImportsControllerList,
  useImportsControllerRefresh,
  useImportsControllerDetail,
} from '@rental-hub/api-client';
import type {
  ImportBatch,
  ImportHistoryPreviewResultDto,
} from '@rental-hub/api-client';
import { PageCard, PageHeader } from '../../components';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { useErrorMessage } from '../../lib/http';
import { ImportBatchTable } from './ImportBatchTable';
import { ImportPreviewResult } from './ImportPreviewResult';
import { ImportHandoverPanel } from './ImportHandoverPage';
import { downloadFile } from './download';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');
interface TaskFormValues {
  mode: 'INITIAL' | 'SUPPLEMENT';
  sourceName: string;
  cutoffDate: Dayjs;
}

/** 上传即保存可用资料，随后在同一任务中检查、补充并明确启用。 */
export default function ImportHistoryPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [form] = Form.useForm<TaskFormValues>();
  const mode = Form.useWatch('mode', form);
  const [preview, setPreview] = useState<ImportHistoryPreviewResultDto | null>(
    null,
  );
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [file, setFile] = useState<File | null>(null);
  // 来源批次下拉与 ?batchId 定位需要全量批次，表格自身再分页展示
  const { data: batchesData } = useImportsControllerList({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const batches = batchesData?.data?.items ?? [];
  const batchId = params.get('batchId') ?? undefined;
  const {
    data: detailData,
    isError: detailError,
    refetch: refetchDetail,
  } = useImportsControllerDetail(batchId ?? '', {
    query: { enabled: !!batchId },
  });
  const savedPreview =
    detailData?.data ?? (preview?.batchId === batchId ? preview : null);
  const activeBatch = batches.find((batch) => batch.id === batchId);
  const sourceBatches = batches.filter(
    (batch, index) =>
      batch.options &&
      batches.findIndex(
        (other) => other.options?.sourceName === batch.options?.sourceName,
      ) === index,
  );
  const previewMutation = useImportsControllerPreview({
    mutation: { onError: showError },
  });
  const refreshMutation = useImportsControllerRefresh({
    mutation: { onError: showError },
  });
  const confirmMutation = useImportsControllerConfirm({
    mutation: { onError: showError },
  });
  const busy =
    previewMutation.isPending ||
    confirmMutation.isPending ||
    refreshMutation.isPending;
  const downloadMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        `${API_BASE}/staff/imports/history/template`,
        'history-import-template.xlsx',
      ),
    onError: showError,
  });

  /** 暂存完成后保留任务地址，刷新或重新打开仍能继续办理。 */
  const savePreview = async (result: ImportHistoryPreviewResultDto) => {
    try {
      await confirmMutation.mutateAsync({ data: { batchId: result.batchId } });
      await queryClient.invalidateQueries({
        queryKey: getImportsControllerListQueryKey(),
      });
      await queryClient.invalidateQueries({
        queryKey: getImportsControllerHandoversQueryKey(),
      });
      setParams({ batchId: result.batchId });
      message.success('资料已保存，请检查并启用');
    } catch {
      /* 保留预览，支持重新校验和重试。 */
    }
  };

  /** 文件与设置一起提交；正确数据进入暂存区，错误及关联行留在原任务中。 */
  const upload = async (values: TaskFormValues) => {
    if (!file) {
      message.warning('请选择 Excel 文件');
      return;
    }
    try {
      const response = await previewMutation.mutateAsync({
        data: {
          file,
          sourceName: values.sourceName,
          cutoffDate: values.cutoffDate.format('YYYY-MM-DD'),
          mode: values.mode,
        },
      });
      setPreview(response.data);
      void queryClient.invalidateQueries({
        queryKey: getImportsControllerListQueryKey(),
      });
      if (response.data.validRows > 0) await savePreview(response.data);
    } catch {
      /* 请求失败后保留文件和表单供重试。 */
    }
  };

  /** 校验文件大小与格式，并为新台账提供可修改的名称建议。 */
  const chooseFile = (selected: File) => {
    if (
      !selected.name.toLowerCase().endsWith('.xlsx') ||
      selected.size > 5 * 1024 * 1024
    ) {
      message.error('请选择不超过 5 MB 的 .xlsx 文件');
      return Upload.LIST_IGNORE;
    }
    setFile(selected);
    if (
      !form.getFieldValue('sourceName') &&
      form.getFieldValue('mode') !== 'SUPPLEMENT'
    )
      form.setFieldValue(
        'sourceName',
        selected.name.replace(/\.xlsx$/i, '').slice(0, 100),
      );
    return false;
  };

  const reset = () => {
    setPreview(null);
    setParams({});
    setFile(null);
    setFileList([]);
    form.resetFields();
  };
  /** 恢复服务端草稿并清除其他任务选中的本地文件。 */
  const resumeDraft = (
    batch: ImportBatch,
    restored: ImportHistoryPreviewResultDto,
  ) => {
    if (batch.options)
      form.setFieldsValue({
        ...batch.options,
        cutoffDate: dayjs(batch.options.cutoffDate),
      });
    setParams({});
    setFile(null);
    setFileList([]);
    setPreview(restored);
  };
  /** 追加文件继承原来源与日期，保持去重口径一致。 */
  const supplement = () => {
    const options = activeBatch?.options;
    if (!options) return;
    reset();
    form.setFieldsValue({
      ...options,
      mode: 'SUPPLEMENT',
      cutoffDate: dayjs(options.cutoffDate),
    });
  };
  /** 业务状态变化后重新校验，保留原文件及填写信息。 */
  const recheck = async () => {
    if (!preview) return;
    try {
      const response = await refreshMutation.mutateAsync({
        batchId: preview.batchId,
      });
      setPreview(response.data);
    } catch {
      /* 统一提示请求错误。 */
    }
  };

  return (
    <div>
      <PageHeader
        title="导入已有数据"
        sub="上传旧台账，集中补齐缺失资料，确认后开始日常管理。"
      />
      <PageCard>
        <Steps
          current={batchId || preview ? 1 : 0}
          items={[{ title: '上传资料' }, { title: '检查并启用' }]}
          style={{ marginBottom: 24 }}
        />
        {batchId ? (
          <Space orientation="vertical" size="large" style={{ width: '100%' }}>
            <Space wrap>
              <Typography.Text strong>
                {activeBatch?.options?.sourceName ?? '当前导入任务'}
              </Typography.Text>
              <Button disabled={!activeBatch?.options} onClick={supplement}>
                追加文件 / 修正后补传
              </Button>
              <Button onClick={reset}>导入另一份台账</Button>
            </Space>
            {!!activeBatch?.failedRows && (
              <Alert
                type="warning"
                showIcon
                title={`${activeBatch.failedRows} 行及其关联数据未保存`}
                description="可用资料已保存。展开下方校验明细，修正原文件后使用同一来源补传，已保存的相同记录会自动跳过。"
              />
            )}
            <ImportHandoverPanel key={batchId} batchId={batchId} />
            {detailError && (
              <Alert
                type="error"
                showIcon
                title="原文件校验明细加载失败"
                action={
                  <Button onClick={() => void refetchDetail()}>
                    重新加载明细
                  </Button>
                }
              />
            )}
            {savedPreview && (
              <Collapse
                items={[
                  {
                    key: 'preview',
                    label: `文件校验详情${savedPreview.invalidRows ? `（${savedPreview.invalidRows} 行待修正）` : ''}`,
                    children: (
                      <ImportPreviewResult
                        preview={savedPreview}
                        confirmLoading={busy}
                        onConfirm={() => void savePreview(savedPreview)}
                        onReset={supplement}
                        onRefreshed={setPreview}
                        saved
                      />
                    ),
                  },
                ]}
              />
            )}
          </Space>
        ) : preview ? (
          <Space orientation="vertical" size="large" style={{ width: '100%' }}>
            <ImportPreviewResult
              preview={preview}
              confirmLoading={busy}
              onConfirm={() => void savePreview(preview)}
              onReset={() => setPreview(null)}
              onRefreshed={setPreview}
            />
            <Button
              loading={refreshMutation.isPending}
              disabled={busy}
              onClick={() => void recheck()}
            >
              重新校验当前资料
            </Button>
          </Space>
        ) : (
          <Form<TaskFormValues>
            form={form}
            layout="vertical"
            initialValues={{ mode: 'INITIAL' }}
            onFinish={(values) => void upload(values)}
            disabled={busy}
          >
            <Form.Item label="Excel 文件" required>
              <Upload.Dragger
                accept=".xlsx"
                fileList={fileList}
                maxCount={1}
                beforeUpload={chooseFile}
                onChange={({ fileList: list }) => setFileList(list)}
                onRemove={() => {
                  setFile(null);
                }}
                disabled={busy}
              >
                <p>
                  <InboxOutlined style={{ fontSize: 32 }} />
                </p>
                <Typography.Paragraph>
                  拖入 Excel 文件，或点击选择
                </Typography.Paragraph>
                <Typography.Text type="secondary">
                  支持 .xlsx，最多 5 MB；只需填写本次具备的工作表
                </Typography.Text>
              </Upload.Dragger>
            </Form.Item>
            <Form.Item name="mode" label="本次要做什么">
              <Radio.Group
                onChange={() => {
                  form.setFieldValue('sourceName', undefined);
                  form.setFieldValue('cutoffDate', undefined);
                }}
              >
                <Radio value="INITIAL">导入已有台账</Radio>
                <Radio value="SUPPLEMENT">补充已导入台账</Radio>
              </Radio.Group>
            </Form.Item>
            <Form.Item
              name="sourceName"
              label="台账来源"
              extra="同一来源保持名称和原始编号不变，用于识别重复资料。"
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: '请填写或选择台账来源',
                },
                { max: 100, message: '不超过 100 字' },
              ]}
            >
              {mode === 'SUPPLEMENT' ? (
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="选择之前导入的台账"
                  options={sourceBatches.map((batch) => ({
                    value: batch.options.sourceName,
                    label: batch.options.sourceName,
                  }))}
                  onChange={(name) => {
                    const batch = sourceBatches.find(
                      (item) => item.options?.sourceName === name,
                    );
                    if (batch?.options)
                      form.setFieldValue(
                        'cutoffDate',
                        dayjs(batch.options.cutoffDate),
                      );
                  }}
                />
              ) : (
                <Input placeholder="例如：公寓原有台账" maxLength={100} />
              )}
            </Form.Item>
            <Form.Item
              name="cutoffDate"
              label="数据截止日"
              extra={
                mode === 'SUPPLEMENT'
                  ? '补充资料沿用原任务的数据截止日。'
                  : '旧台账的收款快照截至这一天；新系统从这一天起接续计费，台账中这一天之后发生的事实也会如实迁入。'
              }
              rules={[{ required: true, message: '请选择数据截止日' }]}
            >
              <DatePicker
                disabled={busy || mode === 'SUPPLEMENT'}
                disabledDate={(date) => date.isAfter(dayjs(), 'day')}
              />
            </Form.Item>
            <Space wrap>
              <Button type="primary" htmlType="submit" loading={busy}>
                上传并检查
              </Button>
              <Button
                icon={<DownloadOutlined />}
                loading={downloadMutation.isPending}
                onClick={() => downloadMutation.mutate()}
              >
                下载模板
              </Button>
            </Space>
            <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>
              上传后，可用资料会保存到待完善区；确认启用前不会进入日常经营。
            </Typography.Paragraph>
            <Collapse
              items={[
                {
                  key: 'help',
                  label: '模板填写说明',
                  children: (
                    <Typography.Paragraph>
                      模板包含租约台账、历史账单和抄表记录，可按现有资料选填。租约编号和账单编号应保持稳定。累计已收填写截至数据截止日前一日的金额，空白表示待核实，不会自动补零或生成现金流水。
                    </Typography.Paragraph>
                  ),
                },
              ]}
            />
          </Form>
        )}
      </PageCard>
      <ImportBatchTable
        onContinue={resumeDraft}
        onOpen={(batch) => {
          setPreview(null);
          setParams({ batchId: batch.id });
        }}
      />
    </div>
  );
}
