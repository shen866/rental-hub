import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Form,
  Input,
  Radio,
  Result,
  Space,
  Steps,
  Typography,
  Upload,
} from 'antd';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import type { UploadFile } from 'antd/es/upload/interface';
import dayjs, { type Dayjs } from 'dayjs';
import { useNavigate } from 'react-router-dom';
import {
  useImportsControllerConfirm,
  useImportsControllerPreview,
} from '@rental-hub/api-client';
import type {
  ImportBatch,
  ImportHistoryConfirmResultDto,
  ImportHistoryPreviewResultDto,
} from '@rental-hub/api-client';
import { PageCard, PageHeader } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { ImportBatchTable } from './ImportBatchTable';
import { ImportPreviewResult } from './ImportPreviewResult';
import { downloadFile } from './download';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');

interface TaskFormValues {
  mode: 'INITIAL' | 'SUPPLEMENT';
  sourceName: string;
  takeoverDate: Dayjs;
}

/** 历史数据导入：任务信息 → 上传解析 → 校验对账 → 提交结果。 */
export default function ImportHistoryPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();

  const [current, setCurrent] = useState(0);
  const [task, setTask] = useState<TaskFormValues | null>(null);
  const [preview, setPreview] = useState<ImportHistoryPreviewResultDto | null>(
    null,
  );
  const [confirmResult, setConfirmResult] =
    useState<ImportHistoryConfirmResultDto | null>(null);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [uploadKey, setUploadKey] = useState(0);

  const previewMutation = useImportsControllerPreview({
    mutation: {
      onSuccess: (res) => {
        setPreview(res.data);
        setFileList([]);
        setUploadKey((k) => k + 1);
        setCurrent(2);
        message.success('预览完成，请检查数据');
      },
      onError: (err) => {
        showError(err);
        setFileList([]);
        setUploadKey((k) => k + 1);
      },
    },
  });

  const confirmMutation = useImportsControllerConfirm({
    mutation: {
      onSuccess: (res) => {
        setConfirmResult(res.data);
        setCurrent(3);
        message.success(`导入成功 ${res.data.successRows} 行`);
      },
      onError: showError,
    },
  });

  const downloadTemplateMutation = useMutation({
    mutationFn: async () => {
      await downloadFile(
        `${API_BASE}/staff/imports/history/template`,
        'history-import-template.xlsx',
      );
    },
    onSuccess: () => {
      message.success('模板下载成功');
    },
    onError: showError,
  });

  const startTask = (values: TaskFormValues) => {
    setTask(values);
    setPreview(null);
    setConfirmResult(null);
    setCurrent(1);
  };

  const handleUpload = (file: File) => {
    if (!task) return false;
    previewMutation.mutate({
      data: {
        file,
        sourceName: task.sourceName,
        takeoverDate: task.takeoverDate.format('YYYY-MM-DD'),
        mode: task.mode,
      },
    });
    return false;
  };

  const handleConfirm = () => {
    if (!preview) return;
    confirmMutation.mutate({ data: { batchId: preview.batchId } });
  };

  const resetWizard = () => {
    setTask(null);
    setPreview(null);
    setConfirmResult(null);
    setFileList([]);
    setUploadKey((k) => k + 1);
    setCurrent(0);
  };

  const resumeDraft = (
    batch: ImportBatch,
    restoredPreview: ImportHistoryPreviewResultDto,
  ) => {
    const options = batch.options;
    if (!options) return;
    setTask({
      sourceName: options.sourceName,
      takeoverDate: dayjs(options.takeoverDate),
      mode: options.mode,
    });
    setPreview(restoredPreview);
    setConfirmResult(null);
    setCurrent(2);
  };

  const confirmStats = confirmResult?.stats ?? {};
  const resultNeedsFollowUp =
    (confirmStats['awaitingHandover'] ?? 0) > 0 ||
    (confirmStats['unverified'] ?? 0) > 0;

  return (
    <div>
      <PageHeader
        title="历史数据导入"
        sub="按来源台账分批次导入租约、历史账单与抄表记录；导入的租约默认待接管，完成接管检查后系统才从接管日起自动出账。"
      />

      <PageCard>
        <Steps
          current={current}
          items={[
            { title: '任务信息' },
            { title: '上传解析' },
            { title: '校验对账' },
            { title: '提交结果' },
          ]}
          style={{ marginBottom: 24 }}
        />

        {current === 0 && (
          <Space direction="vertical" style={{ width: '100%' }} size="large">
            <Alert
              type="info"
              showIcon
              title="模板包含「租约台账」「历史账单」「抄表记录」三个 Sheet"
              description="只需填写本次具备的工作表；租约编号与账单编号需在同一来源台账中保持稳定。累计已收填写截至接管日前一日，空白表示待核实，不会生成虚构现金流水。"
              action={
                <Button
                  icon={<DownloadOutlined />}
                  loading={downloadTemplateMutation.isPending}
                  onClick={() => downloadTemplateMutation.mutate()}
                >
                  下载导入模板
                </Button>
              }
            />
            <Form<TaskFormValues>
              layout="vertical"
              onFinish={startTask}
              initialValues={{ mode: 'INITIAL' }}
            >
              <Form.Item
                name="mode"
                label="导入模式"
                rules={[{ required: true, message: '请选择导入模式' }]}
              >
                <Radio.Group>
                  <Radio.Button value="INITIAL">
                    首次迁入（建立历史并设定接管日期）
                  </Radio.Button>
                  <Radio.Button value="SUPPLEMENT">
                    历史补录（沿用原接管范围补充账单或读数）
                  </Radio.Button>
                </Radio.Group>
              </Form.Item>
              <Form.Item
                name="sourceName"
                label="来源台账名称"
                tooltip="用于识别重复导入与追溯，同一来源台账内编号保持稳定；补录时必须与首次迁入一致"
                rules={[
                  { required: true, message: '请输入来源台账名称' },
                  { max: 100, message: '不超过 100 字' },
                ]}
              >
                <Input placeholder="例如：2026年公寓台账" maxLength={100} />
              </Form.Item>
              <Form.Item
                name="takeoverDate"
                label="接管日期"
                tooltip="新系统从该日起接管收费；历史收款快照截至前一日，接管后的收款请走日常收款登记"
                rules={[{ required: true, message: '请选择接管日期' }]}
              >
                <DatePicker
                  style={{ width: '100%' }}
                  disabledDate={(d) => d.isAfter(dayjs(), 'day')}
                />
              </Form.Item>
              <Button type="primary" htmlType="submit">
                下一步：上传文件
              </Button>
            </Form>
          </Space>
        )}

        {current === 1 && task && (
          <Space direction="vertical" style={{ width: '100%' }} size="large">
            <Typography.Text type="secondary">
              {task.mode === 'INITIAL' ? '首次迁入' : '历史补录'} · 来源台账{' '}
              {task.sourceName} · 接管日{' '}
              {task.takeoverDate.format('YYYY-MM-DD')}
            </Typography.Text>
            <Upload
              key={uploadKey}
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              fileList={fileList}
              beforeUpload={handleUpload}
              onChange={({ fileList: list }) => setFileList(list)}
              maxCount={1}
            >
              <Button
                icon={<UploadOutlined />}
                loading={previewMutation.isPending}
              >
                选择 Excel 并预览校验
              </Button>
            </Upload>
            <Typography.Text type="secondary">
              文件解析成功只表示进入暂存区校验，点击确认导入后才写入业务记录。
            </Typography.Text>
            <Space>
              <Button onClick={() => setCurrent(0)}>上一步</Button>
            </Space>
          </Space>
        )}

        {current === 2 && preview && (
          <ImportPreviewResult
            preview={preview}
            confirmLoading={confirmMutation.isPending}
            onConfirm={handleConfirm}
            onReset={() => setCurrent(1)}
          />
        )}

        {current === 3 && confirmResult && (
          <Result
            status="success"
            title="历史数据导入完成"
            subTitle={`成功 ${confirmResult.successRows} 行，失败 ${confirmResult.failedRows} 行`}
            extra={
              <Space wrap>
                {resultNeedsFollowUp && (
                  <Button
                    type="primary"
                    onClick={() => void navigate('/imports/handover')}
                  >
                    前往接管检查
                  </Button>
                )}
                <Button
                  onClick={() => void navigate('/tenants?isPlaceholder=true')}
                >
                  补录租客信息
                </Button>
                <Button onClick={() => void navigate('/bills?unverified=1')}>
                  核实待收金额
                </Button>
                <Button onClick={resetWizard}>继续导入</Button>
              </Space>
            }
          >
            <Alert
              type={resultNeedsFollowUp ? 'warning' : 'success'}
              showIcon
              message={
                resultNeedsFollowUp
                  ? `存在 ${confirmStats['awaitingHandover'] ?? 0} 份在住租约待接管、¥${(confirmStats['unverified'] ?? 0).toLocaleString('zh-CN', { minimumFractionDigits: 2 })} 期初已收待核实，请继续办理接管检查。`
                  : '本批次数据已归档，可直接进入日常经营。'
              }
            />
          </Result>
        )}
      </PageCard>

      <ImportBatchTable onContinue={resumeDraft} />
    </div>
  );
}
