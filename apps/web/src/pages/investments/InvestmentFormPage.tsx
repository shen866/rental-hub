import { App, Button, Form, Popconfirm, Space, Spin } from 'antd';
import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useInvestmentsControllerCreate,
  useInvestmentsControllerGetById,
  useInvestmentsControllerUpdate,
} from '@rental-hub/api-client';
import { PageHeader } from '../../components';
import { useErrorMessage } from '../../lib/http';
import {
  FORM_DEFAULT_VALUES,
  scenarioToFormValues,
} from '../../lib/investment/defaults';
import type { ScenarioFormValues } from '../../lib/investment/defaults';
import ScenarioFormFields from './components/ScenarioFormFields';

/** 投资测算方案录入页：新建（/investments/new）与编辑（/investments/:id/edit）共用 */
export default function InvestmentFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = !!id;
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<ScenarioFormValues>();

  const detailQuery = useInvestmentsControllerGetById(id, {
    query: { enabled: isEdit },
  });
  const scenarioResp = detailQuery.data;
  const scenario = scenarioResp?.status === 200 ? scenarioResp.data : undefined;

  useEffect(() => {
    if (isEdit && scenario) {
      form.setFieldsValue(scenarioToFormValues(scenario));
    }
  }, [isEdit, scenario, form]);

  const goDetail = (scenarioId: string) => {
    void navigate(`/investments/${scenarioId}`);
  };

  const createMutation = useInvestmentsControllerCreate({
    mutation: {
      onSuccess: (result) => {
        message.success('方案已保存');
        const created = result.data;
        if (created?.id) goDetail(created.id);
        else void navigate('/investments');
      },
      onError: showError,
    },
  });

  const updateMutation = useInvestmentsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('方案已保存');
        goDetail(id);
      },
      onError: showError,
    },
  });

  const onFinish = (values: ScenarioFormValues) => {
    if (isEdit) {
      updateMutation.mutate({ id: id, data: values });
      return;
    }
    createMutation.mutate({ data: values });
  };

  const resetToDefaults = () => {
    form.setFieldsValue(FORM_DEFAULT_VALUES);
    message.success('已恢复默认参数');
  };

  return (
    <>
      <PageHeader
        title={isEdit ? '编辑测算方案' : '新建测算方案'}
        actions={
          <Space>
            <Popconfirm
              title="恢复默认值"
              description="将清空当前录入内容并恢复默认参数，确定继续？"
              okText="恢复"
              cancelText="取消"
              onConfirm={resetToDefaults}
            >
              <Button>恢复默认值</Button>
            </Popconfirm>
            <Button
              type="primary"
              loading={createMutation.isPending || updateMutation.isPending}
              onClick={() => form.submit()}
            >
              保存并查看
            </Button>
          </Space>
        }
      />
      {isEdit && detailQuery.isLoading ? (
        <div style={{ textAlign: 'center', padding: 80 }}>
          <Spin size="large" />
        </div>
      ) : (
        <Form<ScenarioFormValues>
          form={form}
          layout="vertical"
          initialValues={FORM_DEFAULT_VALUES}
          onFinish={onFinish}
        >
          <ScenarioFormFields />
        </Form>
      )}
    </>
  );
}
