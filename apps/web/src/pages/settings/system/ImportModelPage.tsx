import ActionCard from '../../../components/ActionCard';
import { useEffect, useRef, useState } from 'react';
import {
  CheckCircleFill,
  CheckShieldOutline,
  ExclamationCircleFill,
  LinkOutline,
  DownOutline,
} from 'antd-mobile-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Tag,
  Empty,
  Dialog,
  Input,
  Picker,
  SearchBar,
  Switch,
  TextArea,
  Toast,
} from 'antd-mobile';
import {
  getImportModelControllerGetQueryKey,
  useAccountAccessControllerSelf,
  useImportModelControllerGet,
  useImportModelControllerCatalog,
  useImportModelControllerProbe,
  useImportModelControllerSave,
  type SaveImportModelDto,
  type CatalogModelDto,
  type ImportModelViewDto,
  useImportModelControllerToggle,
  useImportModelControllerSelect,
  useImportModelControllerRemove,
} from '@rental-hub/api-client';
import Selector from '../../../components/Selector';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import Form from '../../../components/Form';
import usePageBack from '../../../hooks/usePageBack';
import { getErrorMessage } from '../../../lib/format';

type Values = Omit<SaveImportModelDto, 'format'> & {
  format: SaveImportModelDto['format'][];
};
const endpoints = {
  chat: 'https://api.openai.com/v1/chat/completions',
  responses: 'https://api.openai.com/v1/responses',
  anthropic: 'https://api.anthropic.com/v1/messages',
  gemini:
    'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
};
const presets = [
  {
    label: 'DeepSeek',
    format: 'chat',
    url: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-flash',
  },
  {
    label: 'OpenAI API',
    format: 'responses',
    url: endpoints.responses,
    model: 'gpt-5.4-mini',
  },
  {
    label: 'MiniMax',
    format: 'chat',
    url: 'https://api.minimax.cn/v1/chat/completions',
    model: 'MiniMax-M3.1-Flash',
  },
  {
    label: '智谱 GLM',
    format: 'chat',
    url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    model: 'glm-5.4',
  },
  {
    label: '小米 MiMo',
    format: 'chat',
    url: 'https://api.xiaomimimo.com/v1/chat/completions',
    model: 'mimo-v2.6-flash',
  },
] as const;
const manual = '自定义';
const providers = [
  ...presets.map((p) => ({ label: p.label, value: p.label })),
  { label: manual, value: manual },
];
const optionStyle = {
  '--padding': '12px 0',
  '--border-radius': '8px',
  '--border': '1px solid var(--line)',
  '--checked-border': '1px solid var(--adm-color-primary)',
  '--color': 'var(--surface)',
  fontSize: '13px',
} as const;
const customTemplate =
  '{"model":"{{model}}","messages":[{"role":"user","content":"{{prompt}}"}],"max_tokens":"{{maxTokens}}"}';
const tokenFields = [
  ['contextWindow', '上下文窗口（tokens）', 2048, 4000000],
  ['maxOutputTokens', '最大输出（tokens）', 128, 3998976],
] as const;
const requestFields = [
  ['timeoutSeconds', '每份文件等待上限（秒）', 2, 60],
  ['maxCalls', '每份文件最多请求次数', 1, 3],
] as const;

// 部分目录仅返回 ID。按完整模型名匹配，未知版本不推测厂商上限。
const modelSpecs = new Map<string, [number, number]>([
  ['deepseek-flash', [1048576, 393216]],
  ['deepseek-v4-flash', [1048576, 393216]],
  ['deepseek-v4-pro', [1048576, 393216]],
  ['gpt-5.5', [1050000, 128000]],
  ['gpt-5.4', [1050000, 128000]],
  ['gpt-5.4-mini', [400000, 128000]],
  ['gpt-5.4-nano', [400000, 128000]],
  ['gpt-5-mini', [400000, 128000]],
  ['gpt-4.1', [1047576, 32768]],
  ['gpt-4o', [128000, 16384]],
  ['minimax-m3.1-flash', [1000000, 524288]],
  ['minimax-m3', [1000000, 524288]],
  ['minimax-m4', [1000000, 262144]],
  ['glm-5.4', [1048576, 131072]],
  ['mimo-v2.6-flash', [1048576, 131072]],
  ['mimo-v2.6-pro', [1048576, 131072]],
]);
const inputReserve = 1024;

/** 目录中的两个参数分别优先于内置规格；输出需要给提示词留出空间。 */
function modelLimits(id: string, catalog?: CatalogModelDto[]) {
  const model = id.trim();
  const entry = catalog?.find((row) => row.id === model);
  const specs = modelSpecs.get(model.toLowerCase());
  const output = entry?.maxOutputTokens ?? specs?.[1] ?? 8192;
  const context =
    entry?.contextWindow ??
    specs?.[0] ??
    Math.max(65536, output + inputReserve);
  return {
    contextWindow: context,
    maxOutputTokens: Math.min(output, context - inputReserve),
  };
}

const newModel = {
  ...presets[0],
  ...modelLimits(presets[0].model),
  timeoutSeconds: 45,
  maxCalls: 2,
  hasKey: false,
};
const onError = (error: unknown) =>
  Toast.show({ icon: 'fail', content: getErrorMessage(error) });

function providerName(
  model: Pick<ImportModelViewDto, 'url' | 'format' | 'manual'>,
) {
  if (model.manual) return manual;
  return (
    presets.find((p) => p.url === model.url && p.format === model.format)
      ?.label ?? manual
  );
}

/** 总开关与默认模型独立管理。新增和编辑使用同一表单，退出后销毁密钥草稿。 */
export default function ImportModelPage() {
  const goBack = usePageBack();
  const grants = useAccountAccessControllerSelf().data?.data.grants;
  const canEdit = !!grants?.some((g) => g === 'admin' || g === 'modelEdit');
  const canProbe = !!grants?.some((g) => g === 'admin' || g === 'modelProbe');
  const allowed = !!grants?.some((g) => g === 'model' || g === 'admin');
  const client = useQueryClient();
  const query = useImportModelControllerGet({ query: { enabled: allowed } });
  const [editor, setEditor] = useState<ImportModelViewDto | 'new'>();
  const mutation = {
    onError,
    onSuccess: (response: NonNullable<typeof query.data>) => {
      client.setQueryData(getImportModelControllerGetQueryKey(), response);
    },
  };
  const toggle = useImportModelControllerToggle({ mutation });
  const select = useImportModelControllerSelect({ mutation });
  const remove = useImportModelControllerRemove({ mutation });
  const busy = toggle.isPending || select.isPending || remove.isPending;
  const data = query.data?.data;
  const models = data?.models ?? [];
  const primary = models.find((item) => item.isDefault);
  const confirmDelete = async (item: ImportModelViewDto) => {
    if (
      await Dialog.confirm({
        title: '删除模型配置？',
        content: `将删除「${item.name || item.model}」及其密钥。${item.isDefault ? '总开关将关闭。' + (models.length > 1 ? '列表中的下一项将成为默认模型。' : '') : ''}`,
        confirmText: '删除',
        cancelText: '取消',
      })
    )
      remove.mutate({ id: item.id });
  };
  if (allowed && (canEdit || canProbe) && editor)
    return (
      <ModelEditor
        canEdit={canEdit}
        canProbe={canProbe}
        item={editor === 'new' ? undefined : editor}
        close={() => setEditor(undefined)}
      />
    );
  return (
    <DetailPageLayout
      desktopDrawer
      title="智能导入大模型"
      back={() => goBack('/platform')}
    >
      {!allowed ? (
        <p>当前账号没有模型配置权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
        >
          <div className="card-frame bg-surface p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-base font-semibold text-ink">
                启用大模型建议
              </span>
              <Switch
                aria-label="启用大模型建议"
                checked={!!data?.enabled}
                disabled={!canEdit || busy || !models.length}
                onChange={(enabled) => toggle.mutate({ data: { enabled } })}
              />
            </div>
            <p className="mt-2 mb-0 text-sm leading-relaxed text-muted">
              {models.length
                ? '开启后，所有经办人的智能导入都会在本地识别存疑时调用默认模型。'
                : '请先添加模型配置，再开启大模型建议。'}
            </p>
            <div className="review-summary my-3">
              <strong>
                默认模型 · {primary?.name || primary?.model || '未指定'}
              </strong>
              {primary && (
                <span>{primary.hasKey ? '密钥已保存' : '未配置密钥'}</span>
              )}
            </div>{' '}
            <div className="flex items-start gap-2 text-sm leading-relaxed text-muted">
              <CheckShieldOutline
                className="mt-0.5 shrink-0 text-brand-ink"
                fontSize={18}
                aria-hidden="true"
              />
              仅向模型发送表头业务词、坐标和类型，不发送原文件或数据行。建议需人工复核。
            </div>{' '}
          </div>
          <div className="flex items-center justify-between gap-3">
            <h2 className="m-0 text-base font-semibold">
              模型配置{models.length ? ' · ' + models.length : ''}
            </h2>
            {canEdit && models.length > 0 && (
              <Button
                className="brand-foreground"
                color="primary"
                fill="none"
                disabled={busy}
                onClick={() => setEditor('new')}
              >
                ＋ 新增模型
              </Button>
            )}
          </div>
          {!models.length && (
            <div className="card-frame bg-surface p-4 text-center">
              <Empty description="暂无模型配置" />
              {canEdit && (
                <Button
                  color="primary"
                  disabled={busy}
                  onClick={() => setEditor('new')}
                >
                  新增模型
                </Button>
              )}
            </div>
          )}
          {models.map((item) => {
            const name =
              item.name ||
              (providerName(item) === manual ? item.model : providerName(item));
            return (
              <ActionCard
                key={item.id}
                className="card-frame"
                aria-label={`模型 ${name} · ${item.model} 的操作`}
                actions={[
                  ...(canEdit && !item.isDefault
                    ? [
                        {
                          key: 'default',
                          text: '设为默认',
                          disabled: busy,
                          onClick: () => select.mutate({ id: item.id }),
                        },
                      ]
                    : []),
                  ...(canEdit || canProbe
                    ? [
                        {
                          key: 'edit',
                          text: canEdit ? '编辑' : '测试连接',
                          disabled: busy,
                          onClick: () => setEditor(item),
                        },
                      ]
                    : []),
                  ...(canEdit
                    ? [
                        {
                          key: 'delete',
                          text: '删除',
                          danger: true,
                          disabled: busy,
                          onClick: () => void confirmDelete(item),
                        },
                      ]
                    : []),
                ]}
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="break-all text-base">{name}</strong>
                  {item.isDefault && (
                    <Tag
                      color="primary"
                      fill="outline"
                      className="brand-foreground shrink-0"
                    >
                      默认模型
                    </Tag>
                  )}
                </div>
                <p className="my-2 break-all text-sm text-muted">
                  {item.model} · {new URL(item.url).hostname}
                </p>
                <p className="m-0 text-ui-meta text-muted">
                  {item.hasKey ? '密钥已加密保存' : '未配置密钥'} · 上下文{' '}
                  {item.contextWindow.toLocaleString()} tokens
                </p>
              </ActionCard>
            );
          })}
        </AsyncContent>
      )}
    </DetailPageLayout>
  );
}

/** 连接探测只发送固定文本。编辑时按配置 ID 复用已加密密钥。 */
function ModelEditor({
  canEdit,
  canProbe,
  item,
  close,
}: {
  canEdit: boolean;
  canProbe: boolean;
  item?: ImportModelViewDto;
  close: () => void;
}) {
  const client = useQueryClient();
  const settings = item ?? newModel;
  const [form] = Form.useForm<Values>();
  const [dirty, setDirty] = useState(false);
  const [failure, setFailure] = useState('');
  const [tested, setTested] = useState(false);
  const [choice, setChoice] = useState<string>();
  const format = Form.useWatch('format', form)?.[0];
  const save = useImportModelControllerSave({
    mutation: {
      gcTime: 0,
      onError,
      onSuccess: (response) => {
        client.setQueryData(getImportModelControllerGetQueryKey(), response);
        form.setFieldsValue({ apiKey: '', clearKey: false });
        close();
        Toast.show({ icon: 'success', content: '模型配置已保存' });
      },
    },
  });
  const probe = useImportModelControllerProbe({
    mutation: {
      gcTime: 0,
      onError: (error) => setFailure(getErrorMessage(error)),
      onSuccess: () => setTested(true),
    },
  });
  const current = choice ?? providerName(settings);
  const preset = presets.find((p) => p.label === current);
  const reuseKey =
    settings?.hasKey &&
    (!preset ||
      (settings.url === preset.url && settings.format === preset.format));
  const draftKey = Form.useWatch('apiKey', form)?.trim();
  const clearKey = Form.useWatch('clearKey', form);
  const modelId = Form.useWatch('model', form) ?? settings.model;
  const canFetch =
    canProbe && !!preset && !clearKey && !!(draftKey || reuseKey);
  const catalog = useModelCatalog(
    canFetch ? preset.url : undefined,
    draftKey || undefined,
    reuseKey ? item?.id : undefined,
  );
  const rows = canFetch ? catalog.data?.data.models : undefined;
  const keepLimits = useRef({ contextWindow: !!item, maxOutputTokens: !!item });
  const lastModel = useRef(settings.model);
  const defaults = modelLimits(modelId, rows);
  const known =
    modelSpecs.has(modelId.trim().toLowerCase()) ||
    rows?.some(
      (row) =>
        row.id === modelId.trim() && row.contextWindow && row.maxOutputTokens,
    );
  // 目录可能在手动修改之后返回。已保存或已修改的字段保持原值。
  useEffect(() => {
    if (!rows) return;
    const next = modelLimits(lastModel.current, rows);
    form.setFieldsValue({
      ...(!keepLimits.current.contextWindow && {
        contextWindow: next.contextWindow,
      }),
      ...(!keepLimits.current.maxOutputTokens && {
        maxOutputTokens: next.maxOutputTokens,
      }),
    });
  }, [form, rows]);
  function applyLimits(id: string, values: ReturnType<typeof modelLimits>) {
    keepLimits.current = { contextWindow: false, maxOutputTokens: false };
    lastModel.current = id.trim();
    form.setFieldsValue(values);
    setDirty(true);
    setTested(false);
    setFailure('');
  }
  const pending = save.isPending || probe.isPending;
  const back = async () => {
    if (pending) return;
    if (
      !dirty ||
      (await Dialog.confirm({ content: '有未保存的模型配置，确认离开？' }))
    )
      close();
  };
  /** 将表单数值和协议选择转换为接口参数，空白密钥保留原值。 */
  function submit(v: Values, test = false) {
    if (test ? !canProbe : !canEdit) return;
    const { requestTemplate, responsePath, keyHeader, ...common } = v;
    const data = {
      ...common,
      id: item?.id,
      manual: !preset,
      name: v.name?.trim() || undefined,
      ...(v.format[0] === 'custom'
        ? { requestTemplate, responsePath, keyHeader }
        : {}),
      format: v.format[0],
      apiKey: v.apiKey?.trim() || undefined,
      model: v.model.trim(),
      url: v.url.trim(),
    };
    for (const [name] of [...tokenFields, ...requestFields])
      data[name] = Number(v[name]);
    if (test) probe.mutate({ data }, { onSettled: () => probe.reset() });
    else save.mutate({ data }, { onSettled: () => save.reset() });
  }
  /** 切换厂商时清空草稿密钥，不跨厂商复用。 */
  function chooseProvider(values: string[]) {
    const name = values[0];
    if (!name || name === current || pending) return;
    const next = presets.find((p) => p.label === name);
    if (next) applyLimits(next.model, modelLimits(next.model));
    setChoice(name);
    setDirty(true);
    setTested(false);
    setFailure('');
    form.setFieldsValue({
      apiKey: '',
      clearKey: false,
      ...(next
        ? {
            url: next.url,
            model: next.model,
            format: [next.format],

            timeoutSeconds: 45,
            maxCalls: 2,
          }
        : {}),
    });
  }
  /** 仅替换内置示例地址，保留第三方网关地址。 */
  function changeFormat(values: string[]) {
    const protocol = values[0] as Values['format'][number];
    if (!protocol) return;
    const url = form.getFieldValue('url') as string;
    const defaultUrl =
      Object.values(endpoints).includes(url) ||
      presets.some((p) => p.url === url);
    form.setFieldsValue({
      apiKey: '',
      clearKey: false,
      ...(!url || defaultUrl
        ? { url: protocol === 'custom' ? '' : endpoints[protocol] }
        : {}),
    });
  }
  return (
    <DetailPageLayout
      desktopDrawer
      title={item ? '编辑模型' : '新增模型'}
      back={() => void back()}
    >
      <Form
        form={form}
        disabled={pending}
        initialValues={{
          keyHeader: 'Bearer',
          requestTemplate: customTemplate,
          responsePath: 'choices.0.message.content',
          ...settings,
          format: [settings.format],
          clearKey: false,
        }}
        onValuesChange={(changed: Partial<Values>) => {
          if (
            changed.model !== undefined &&
            changed.model.trim() !== lastModel.current
          )
            applyLimits(changed.model, modelLimits(changed.model, rows));
          if ('contextWindow' in changed)
            keepLimits.current.contextWindow = true;
          if ('maxOutputTokens' in changed)
            keepLimits.current.maxOutputTokens = true;
          setDirty(true);
          setTested(false);
          setFailure('');
        }}
        onFinish={(v: Values) => submit(v)}
        footer={
          <div className="w-full">
            <div aria-live="polite" className="mb-2 text-center text-ui-meta">
              {failure ? (
                <div className="flex items-center justify-center gap-2 text-status-error">
                  <ExclamationCircleFill
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  {failure}
                </div>
              ) : tested ? (
                <div className="flex items-center justify-center gap-2 text-status-success">
                  <CheckCircleFill aria-hidden="true" />
                  连接成功，模型响应正常
                </div>
              ) : probe.isPending ? (
                '正在测试连接…'
              ) : (
                '测试仅发送固定文本，可能产生少量费用'
              )}
            </div>
            <div className="grid grid-cols-[2fr_3fr] gap-3">
              <Button
                size="middle"
                block
                className="brand-foreground"
                color="primary"
                fill="outline"
                disabled={!canProbe || pending}
                loading={probe.isPending}
                onClick={() => {
                  setTested(false);
                  setFailure('');
                  void form.validateFields().then(
                    (v) => submit(v, true),
                    () => undefined,
                  );
                }}
              >
                测试连接
              </Button>
              <Form.Submit
                color="primary"
                loading={save.isPending}
                disabled={!canEdit || pending}
              >
                保存模型配置
              </Form.Submit>
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-3 bg-page">
          <div className="card-frame bg-surface py-1">
            <Form.Section title="模型服务">
              <div className="px-4 pt-3">
                <Selector
                  columns={3}
                  style={optionStyle}
                  options={providers}
                  value={[current]}
                  disabled={pending}
                  onChange={chooseProvider}
                />
                {preset && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-ui-meta text-muted">
                    <LinkOutline aria-hidden="true" fontSize={16} />

                    <span>{new URL(preset.url).hostname}</span>
                  </div>
                )}
              </div>
              <Form.Item
                name="apiKey"
                rules={
                  preset && !reuseKey
                    ? [
                        {
                          required: true,
                          whitespace: true,
                          message: '请输入 API Key',
                        },
                      ]
                    : []
                }
                label="API Key"
                description={
                  reuseKey
                    ? '密钥已加密保存，留空保留原值。'
                    : preset
                      ? undefined
                      : '无鉴权的服务可以留空。'
                }
              >
                <Input
                  type="password"
                  className="field-input"
                  autoComplete="new-password"
                  placeholder={
                    reuseKey
                      ? '已设置，输入可替换'
                      : preset
                        ? `输入 ${preset.label} 的 API Key`
                        : '输入密钥'
                  }
                />
              </Form.Item>
              {reuseKey && (
                <div className="flex items-center justify-between gap-3 px-4 py-2 text-sm text-muted">
                  保存时清除已有密钥
                  <Form.Item name="clearKey" valuePropName="checked" noStyle>
                    <Switch aria-label="保存时清除已有密钥" />
                  </Form.Item>
                </div>
              )}
              <Form.Item
                name="model"
                label="模型 ID"
                description={
                  preset && !draftKey && !reuseKey
                    ? '填写 API Key 自动获取列表，也可手动输入模型 ID。'
                    : undefined
                }
                rules={[{ required: true, whitespace: true }]}
              >
                {canFetch ? (
                  <CatalogModelField
                    key={preset.url}
                    catalog={catalog}
                    disabled={pending}
                  />
                ) : (
                  <Input
                    className="field-input"
                    placeholder="填写服务商提供的模型名称"
                  />
                )}
              </Form.Item>
              <div className="form-field-pair">
                <LimitFields fields={tokenFields} />
              </div>
              <div className="flex items-center justify-between gap-1 px-4 text-ui-meta text-muted">
                <span>
                  {known
                    ? '更换模型时自动填入，可手动修改。'
                    : '部分规格未知，通用默认值仅供参考。'}
                </span>
                <Button
                  size="small"
                  fill="none"
                  color="primary"
                  className="brand-foreground shrink-0"
                  disabled={pending}
                  onClick={() => applyLimits(modelId, defaults)}
                >
                  恢复推荐值
                </Button>
              </div>
              <Form.Item name="name" label="配置名称">
                <Input
                  className="field-input"
                  maxLength={60}
                  placeholder={preset?.label ?? '留空使用模型 ID'}
                />
              </Form.Item>
            </Form.Section>
          </div>
          <div hidden={!!preset} className="card-frame bg-surface py-1">
            <Form.Section title="接口参数">
              <Form.Item
                name="format"
                label="接口格式"
                rules={[{ required: true }]}
              >
                <Selector
                  columns={2}
                  style={optionStyle}
                  options={[
                    { label: 'OpenAI Chat', value: 'chat' },
                    { label: 'OpenAI Responses', value: 'responses' },
                    { label: 'Anthropic Messages', value: 'anthropic' },
                    { label: 'Gemini', value: 'gemini' },
                    { label: '自定义 JSON', value: 'custom' },
                  ]}
                  onChange={changeFormat}
                />
              </Form.Item>
              <Form.Item
                name="url"
                label="完整接口 URL"
                rules={[{ required: true }]}
                description="含请求路径，使用 HTTPS。更换地址或协议需重新输入或清除密钥。"
              >
                <Input
                  className="field-input"
                  autoComplete="off"
                  placeholder="https://…/v1/chat/completions"
                />
              </Form.Item>
              {format === 'custom' && (
                <>
                  <Form.Item
                    name="keyHeader"
                    label="密钥请求头"
                    rules={[{ required: true }]}
                    description="Bearer 表示 Authorization: Bearer；填写 api-key、X-API-Key 等名称时直接发送原始密钥。"
                  >
                    <Input className="field-input" />
                  </Form.Item>
                  <Form.Item
                    name="requestTemplate"
                    label="POST 请求体模板"
                    rules={[{ required: true }]}
                    description={
                      '填写 JSON 对象。用 "{{prompt}}" 表示提示词，"{{model}}" 表示模型 ID，"{{maxTokens}}" 表示数字上限。密钥仅填在上方。'
                    }
                  >
                    <TextArea rows={6} className="field-textarea" />
                  </Form.Item>
                  <Form.Item
                    name="responsePath"
                    label="响应内容路径"
                    rules={[{ required: true }]}
                    description="例如 choices.0.message.content 或 result.text。直接返回 JSON 对象时填 $。"
                  >
                    <Input className="field-input" />
                  </Form.Item>
                </>
              )}
            </Form.Section>
          </div>
          <div hidden={!!preset} className="card-frame bg-surface py-1">
            <Form.Section title="请求限制" columns={2}>
              <LimitFields fields={requestFields} />
            </Form.Section>
          </div>
          <div className="flex items-start gap-2 px-1 text-sm leading-relaxed text-muted">
            <CheckShieldOutline
              className="mt-0.5 shrink-0 text-brand-ink"
              fontSize={18}
              aria-hidden="true"
            />
            <span>
              仅向模型发送表头业务词、坐标和类型，不发送原文件或数据行。
            </span>
          </div>
        </div>
      </Form>
    </DetailPageLayout>
  );
}

/** 表单与保存接口使用相同的整数范围。 */
function LimitFields({
  fields,
}: {
  fields: ReadonlyArray<
    (typeof tokenFields)[number] | (typeof requestFields)[number]
  >;
}) {
  return (
    <>
      {fields.map(([name, label, min, max]) => (
        <Form.Item
          key={name}
          name={name}
          label={label}
          rules={[
            { required: true },
            {
              validator: (_, v) =>
                Number.isInteger(Number(v)) &&
                Number(v) >= min &&
                Number(v) <= max
                  ? Promise.resolve()
                  : Promise.reject(
                      new Error('请输入 ' + min + ' 至 ' + max + ' 的整数'),
                    ),
            },
          ]}
        >
          <Input
            className="field-input"
            aria-label={label}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
          />
        </Form.Item>
      ))}
    </>
  );
}

/** 输入暂停后读取目录，切换密钥或厂商时脱离旧请求。 */
function useModelCatalog(url?: string, apiKey?: string, id?: number) {
  const { mutate, reset, data, error, isPending } =
    useImportModelControllerCatalog({ mutation: { gcTime: 0, retry: false } });
  useEffect(() => {
    if (!url) return;
    const timer = window.setTimeout(
      () => mutate({ data: { url, apiKey, id } }),
      600,
    );
    return () => {
      window.clearTimeout(timer);
      reset();
    };
  }, [url, apiKey, id, mutate, reset]);
  return {
    data,
    error,
    isPending,
    refresh: () => {
      if (url) mutate({ data: { url, apiKey, id } });
    },
  };
}

/** 只有确认选择时才替换表单中的模型 ID。 */
function CatalogModelField({
  catalog,
  disabled,
  value,
  onChange,
}: {
  catalog: ReturnType<typeof useModelCatalog>;
  disabled: boolean;
  value?: string;
  onChange?: (model: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState('');
  const { data, error, isPending, refresh } = catalog;
  const models = data?.data.models.map((row) => row.id) ?? [];
  const visible = models.filter((model) =>
    model.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const available = models.length > 0;
  const usePicker = available && !typing;
  return (
    <>
      {usePicker ? (
        <button
          type="button"
          className="field-trigger"
          aria-haspopup="dialog"
          aria-label="选择模型 ID"
          aria-expanded={expanded}
          disabled={disabled}
          onClick={() => setExpanded(true)}
        >
          <span className="truncate">{value || '请选择模型'}</span>
          <DownOutline aria-hidden="true" />
        </button>
      ) : (
        <Input
          value={value}
          onChange={onChange}
          onFocus={() => setTyping(true)}
          disabled={disabled}
          className="field-input"
          placeholder="填写服务商提供的模型名称"
        />
      )}
      <div
        className="mt-1 flex items-center justify-between gap-2 text-sm text-muted"
        aria-live="polite"
      >
        {error ? (
          <span className="text-status-error">
            {getErrorMessage(error)}，可手动输入模型 ID
          </span>
        ) : !data || isPending ? (
          '正在获取模型列表…'
        ) : !available ? (
          '暂无可选模型，可手动输入模型 ID'
        ) : (
          <Button
            fill="none"
            size="small"
            className="brand-foreground"
            color="primary"
            disabled={disabled}
            onClick={() => {
              if (typing) setExpanded(true);
              setTyping(!typing);
            }}
          >
            {typing ? '从列表选择' : '手动输入'}
          </Button>
        )}
        {!isPending && (data || !!error) && (
          <Button
            fill="none"
            size="small"
            color="primary"
            className="brand-foreground shrink-0"
            disabled={disabled}
            onClick={refresh}
          >
            刷新列表
          </Button>
        )}
      </div>
      {available && (
        <Picker
          visible={expanded}
          mouseWheel
          destroyOnClose
          title={
            models.length > 8 ? (
              <SearchBar
                className="list-search"
                placeholder="搜索模型 ID"
                value={filter}
                onChange={setFilter}
              />
            ) : (
              '选择模型 ID'
            )
          }
          columns={[visible.map((model) => ({ label: model, value: model }))]}
          value={
            value && visible.includes(value) ? [value] : visible.slice(0, 1)
          }
          loading={!visible.length}
          loadingContent="没有匹配的模型"
          confirmText="确定"
          cancelText="取消"
          onClose={() => setExpanded(false)}
          afterClose={() => setFilter('')}
          onConfirm={([model]) => {
            if (typeof model === 'string' && visible.includes(model))
              onChange?.(model);
          }}
        />
      )}
    </>
  );
}
