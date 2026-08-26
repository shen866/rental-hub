import { PlusOutlined, SettingOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Card,
  Divider,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import {
  useAgentsControllerCreate,
  useAgentsControllerList,
  useAgentsControllerRemove,
  useAgentsControllerUpdate,
  useProvidersControllerCreate,
  useProvidersControllerList,
  useProvidersControllerRemove,
  useProvidersControllerUpdate,
  useProvidersControllerVerify,
  useProvidersControllerVerifyById,
} from '@rental-hub/api-client';
import type { ColumnsType } from 'antd/es/table';
import { useErrorMessage } from '../../lib/http';

const { Title, Text } = Typography;

interface AgentRecord {
  id: string;
  name: string;
  description?: string | null;
  systemPrompt: string;
  providerId: string;
  temperature: number;
}

interface ProviderRecord {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const DEFAULT_SYSTEM_PROMPT = `你是一名专业的租房运营管理助手，服务于公寓租赁管理系统。

你的能力范围：
- 查询和管理公寓、房间信息
- 查询和管理租客信息
- 处理租约签约、激活、退租等流程
- 管理账单、收款和账单生成
- 进行水电抄表操作
- 查看经营数据和财务概览

请用中文回答用户的问题，回答要简洁、专业、准确。在执行任何写操作前，请向用户确认。`;

export default function AgentListPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentRecord | null>(null);
  const [editingProvider, setEditingProvider] = useState<ProviderRecord | null>(
    null,
  );
  /** 正在验证的提供商 ID（用于表格按钮 loading 态） */
  const [verifyingProviderId, setVerifyingProviderId] = useState<string | null>(
    null,
  );
  /** Modal 内最近一次验证结果文本 */
  const [modalVerifyResult, setModalVerifyResult] = useState<string | null>(
    null,
  );
  const [agentForm] = Form.useForm();
  const [providerForm] = Form.useForm();

  const { data: agentsResp, isLoading: isAgentsLoading } =
    useAgentsControllerList();
  const agents: AgentRecord[] = agentsResp?.data ?? [];

  const { data: providersResp, isLoading: isProvidersLoading } =
    useProvidersControllerList();
  const providers: ProviderRecord[] = providersResp?.data ?? [];

  const agentCreateMutation = useAgentsControllerCreate({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['/api/agents'] });
        message.success('Agent 创建成功');
        setAgentModalOpen(false);
        agentForm.resetFields();
      },
      onError: showError,
    },
  });

  const agentUpdateMutation = useAgentsControllerUpdate({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['/api/agents'] });
        message.success('Agent 更新成功');
        setAgentModalOpen(false);
        setEditingAgent(null);
        agentForm.resetFields();
      },
      onError: showError,
    },
  });

  const agentRemoveMutation = useAgentsControllerRemove({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['/api/agents'] });
        message.success('Agent 已删除');
      },
      onError: showError,
    },
  });

  const providerCreateMutation = useProvidersControllerCreate({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['/api/providers'] });
        message.success('提供商创建成功');
        setProviderModalOpen(false);
        providerForm.resetFields();
      },
      onError: showError,
    },
  });

  const providerUpdateMutation = useProvidersControllerUpdate({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['/api/providers'] });
        message.success('提供商更新成功');
        setProviderModalOpen(false);
        setEditingProvider(null);
        providerForm.resetFields();
      },
      onError: showError,
    },
  });

  const providerRemoveMutation = useProvidersControllerRemove({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['/api/providers'] });
        message.success('提供商已删除');
      },
      onError: showError,
    },
  });

  /** 展示验证结果（成功/失败均返回 200，通过 ok 字段区分） */
  const showVerifyResult = (
    result: { ok: boolean; message: string; latencyMs?: number } | undefined,
  ) => {
    if (!result) return;
    const latency = result.latencyMs ?? 0;
    if (result.ok) {
      message.success(`${result.message}（${latency}ms）`);
    } else {
      message.error(result.message);
    }
  };

  /** 验证已保存的提供商（按 ID） */
  const providerVerifyByIdMutation = useProvidersControllerVerifyById({
    mutation: {
      onSuccess: (resp) => {
        const result = resp.data;
        if (!result) return;
        showVerifyResult(result);
        setVerifyingProviderId(null);
        setModalVerifyResult(
          result.ok
            ? `✓ ${result.message}（${result.latencyMs ?? 0}ms）`
            : `✗ ${result.message}`,
        );
      },
      onError: (e) => {
        showError(e);
        setVerifyingProviderId(null);
      },
    },
  });

  /** 验证未保存的配置（保存前预检） */
  const providerVerifyConfigMutation = useProvidersControllerVerify({
    mutation: {
      onSuccess: (resp) => {
        const result = resp.data;
        if (!result) return;
        showVerifyResult(result);
        setModalVerifyResult(
          result.ok
            ? `✓ ${result.message}（${result.latencyMs ?? 0}ms）`
            : `✗ ${result.message}`,
        );
      },
      onError: (e) => {
        showError(e);
      },
    },
  });

  const handleCreateAgent = () => {
    setEditingAgent(null);
    agentForm.setFieldsValue({
      temperature: 0.7,
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
    });
    setAgentModalOpen(true);
  };

  const handleEditAgent = (agent: AgentRecord) => {
    setEditingAgent(agent);
    agentForm.setFieldsValue(agent);
    setAgentModalOpen(true);
  };

  const handleAgentSubmit = async () => {
    try {
      const values = await agentForm.validateFields();
      if (editingAgent) {
        agentUpdateMutation.mutate({ id: editingAgent.id, data: values });
      } else {
        agentCreateMutation.mutate({ data: values });
      }
    } catch {
      // validation errors
    }
  };

  const handleDeleteAgent = (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '删除后不可恢复，确认要删除这个 Agent 吗？',
      okType: 'danger',
      onOk: () => agentRemoveMutation.mutate({ id }),
    });
  };

  const handleCreateProvider = () => {
    setEditingProvider(null);
    providerForm.resetFields();
    setModalVerifyResult(null);
    setProviderModalOpen(true);
  };

  const handleEditProvider = (provider: ProviderRecord) => {
    setEditingProvider(provider);
    providerForm.setFieldsValue(provider);
    setModalVerifyResult(null);
    setProviderModalOpen(true);
  };

  /** 表格行：验证已保存的提供商 */
  const handleVerifyProvider = (provider: ProviderRecord) => {
    setVerifyingProviderId(provider.id);
    providerVerifyByIdMutation.mutate({ id: provider.id });
  };

  /** Modal 内：基于当前表单值验证（编辑模式且未修改 apiKey 时回退到 verifyById） */
  const handleVerifyInModal = async () => {
    try {
      const values = await providerForm.validateFields([
        'baseUrl',
        'apiKey',
        'model',
      ]);
      const apiKeyUnchanged =
        editingProvider &&
        (!values.apiKey || values.apiKey.startsWith('****'));
      if (apiKeyUnchanged) {
        // 编辑模式下未修改 apiKey：直接验证已保存的配置
        providerVerifyByIdMutation.mutate({ id: editingProvider.id });
      } else {
        providerVerifyConfigMutation.mutate({
          data: {
            baseUrl: values.baseUrl,
            apiKey: values.apiKey,
            model: values.model,
          },
        });
      }
    } catch {
      // 表单校验未通过：提示用户补全 baseUrl/apiKey/model
      message.warning('请先填写 baseUrl、API Key、默认模型后再验证');
    }
  };

  const handleProviderSubmit = async () => {
    try {
      const values = await providerForm.validateFields();
      if (editingProvider) {
        providerUpdateMutation.mutate({ id: editingProvider.id, data: values });
      } else {
        providerCreateMutation.mutate({ data: values });
      }
    } catch {
      // validation errors
    }
  };

  const handleDeleteProvider = (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '删除后不可恢复，确认要删除这个 LLM 提供商吗？',
      okType: 'danger',
      onOk: () => providerRemoveMutation.mutate({ id }),
    });
  };

  const providerName = (id: string) =>
    providers.find((p) => p.id === id)?.name ?? id;

  const agentColumns: ColumnsType<AgentRecord> = [
    {
      title: '名称',
      dataIndex: 'name',
      render: (name: string) => <Text strong>{name}</Text>,
    },
    {
      title: '描述',
      dataIndex: 'description',
      render: (desc: string | null | undefined) =>
        desc || <Text type="secondary">未设置</Text>,
    },
    {
      title: '提供商',
      dataIndex: 'providerId',
      render: (id: string) => <Tag>{providerName(id)}</Tag>,
    },
    {
      title: '温度',
      dataIndex: 'temperature',
      render: (t: number) => t.toFixed(1),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => handleEditAgent(record)}>
            编辑
          </Button>
          <Button
            size="small"
            danger
            onClick={() => handleDeleteAgent(record.id)}
          >
            删除
          </Button>
        </Space>
      ),
    },
  ];

  const providerColumns: ColumnsType<ProviderRecord> = [
    {
      title: '名称',
      dataIndex: 'name',
      render: (name: string) => <Text strong>{name}</Text>,
    },
    {
      title: 'API 地址',
      dataIndex: 'baseUrl',
    },
    {
      title: '模型',
      dataIndex: 'model',
      render: (model: string) => <Tag>{model}</Tag>,
    },
    {
      title: 'API Key',
      dataIndex: 'apiKey',
      render: (key: string) => <Text code>{key}</Text>,
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => handleEditProvider(record)}>
            编辑
          </Button>
          <Button
            size="small"
            loading={
              verifyingProviderId === record.id &&
              providerVerifyByIdMutation.isPending
            }
            onClick={() => handleVerifyProvider(record)}
          >
            验证
          </Button>
          <Button
            size="small"
            danger
            onClick={() => handleDeleteProvider(record.id)}
          >
            删除
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Tabs
        items={[
          {
            key: 'agents',
            label: 'Agent 管理',
            children: (
              <Card
                title={
                  <Space>
                    <SettingOutlined />
                    <span>Agent 管理</span>
                  </Space>
                }
                extra={
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={handleCreateAgent}
                  >
                    新建 Agent
                  </Button>
                }
              >
                <Table
                  rowKey="id"
                  columns={agentColumns}
                  dataSource={agents}
                  loading={isAgentsLoading}
                  pagination={{ pageSize: 10 }}
                />
              </Card>
            ),
          },
          {
            key: 'providers',
            label: 'LLM 提供商',
            children: (
              <Card
                title={
                  <Space>
                    <SettingOutlined />
                    <span>LLM 提供商配置</span>
                  </Space>
                }
                extra={
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={handleCreateProvider}
                  >
                    新建提供商
                  </Button>
                }
              >
                <Table
                  rowKey="id"
                  columns={providerColumns}
                  dataSource={providers}
                  loading={isProvidersLoading}
                  pagination={{ pageSize: 10 }}
                />
              </Card>
            ),
          },
        ]}
      />

      {/* Agent Modal */}
      <Modal
        title={editingAgent ? '编辑 Agent' : '新建 Agent'}
        open={agentModalOpen}
        onCancel={() => {
          setAgentModalOpen(false);
          setEditingAgent(null);
          agentForm.resetFields();
        }}
        onOk={handleAgentSubmit}
        confirmLoading={
          agentCreateMutation.isPending || agentUpdateMutation.isPending
        }
        width={600}
        destroyOnHidden
      >
        <Form form={agentForm} layout="vertical">
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, message: '请输入 Agent 名称' }]}
          >
            <Input placeholder="例如：租房运营助手" />
          </Form.Item>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={2} placeholder="Agent 的简短描述" />
          </Form.Item>
          <Form.Item
            name="systemPrompt"
            label="系统提示词"
            rules={[{ required: true, message: '请输入系统提示词' }]}
            extra="定义 Agent 的人设、能力边界和行为规范"
          >
            <Input.TextArea rows={6} placeholder="系统提示词" />
          </Form.Item>
          <Form.Item
            name="providerId"
            label="LLM 提供商"
            rules={[{ required: true, message: '请选择 LLM 提供商' }]}
          >
            <Select
              placeholder="选择 LLM 提供商"
              options={providers.map((p) => ({
                value: p.id,
                label: `${p.name} (${p.model})`,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="temperature"
            label="采样温度"
            extra="0-2 之间，值越高回答越发散"
          >
            <Input type="number" min={0} max={2} step={0.1} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Provider Modal */}
      <Modal
        title={editingProvider ? '编辑 LLM 提供商' : '新建 LLM 提供商'}
        open={providerModalOpen}
        onCancel={() => {
          setProviderModalOpen(false);
          setEditingProvider(null);
          providerForm.resetFields();
        }}
        onOk={handleProviderSubmit}
        confirmLoading={
          providerCreateMutation.isPending || providerUpdateMutation.isPending
        }
        width={500}
        destroyOnHidden
      >
        <Form form={providerForm} layout="vertical">
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, message: '请输入提供商名称' }]}
          >
            <Input placeholder="例如：OpenAI 或 豆包" />
          </Form.Item>
          <Form.Item
            name="baseUrl"
            label="API 地址"
            rules={[{ required: true, message: '请输入 API 地址' }]}
          >
            <Input placeholder="https://api.openai.com/v1" />
          </Form.Item>
          <Form.Item
            name="apiKey"
            label="API Key"
            rules={[{ required: true, message: '请输入 API Key' }]}
          >
            <Input.Password placeholder="sk-..." />
          </Form.Item>
          <Form.Item
            name="model"
            label="默认模型"
            rules={[{ required: true, message: '请输入模型名' }]}
          >
            <Input placeholder="例如：gpt-4o-mini" />
          </Form.Item>
          <Form.Item label="连接验证" extra="保存前可先验证配置可用性；编辑模式下若未修改 API Key，将使用已保存的配置验证。">
            <Space direction="vertical" style={{ width: '100%' }}>
              <Space>
                <Button
                  loading={
                    providerVerifyConfigMutation.isPending ||
                    providerVerifyByIdMutation.isPending
                  }
                  onClick={handleVerifyInModal}
                >
                  验证连接
                </Button>
                {modalVerifyResult && (
                  <Text
                    type={
                      modalVerifyResult.startsWith('✓')
                        ? 'success'
                        : 'danger'
                    }
                  >
                    {modalVerifyResult}
                  </Text>
                )}
              </Space>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}