import { useState } from 'react';
import { Dialog, Input, TextArea, Toast, Switch } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useSmsSettingsControllerSave,
  type SmsSettingsDto,
  type SaveSmsSettingsDto,
} from '@rental-hub/api-client';
import Form from '../../components/Form';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import Selector from '../../components/Selector';
import { getErrorMessage } from '../../lib/format';

const required = [{ required: true, whitespace: true }];
const providers = [
  { label: 'Spug', value: 'spug' },
  { label: '自定义接口', value: 'custom' },
] as const;
const methods = [
  { label: 'GET', value: 'GET' },
  { label: 'POST JSON', value: 'JSON' },
  { label: 'POST 表单', value: 'FORM' },
] as const;
/** 预设只需填写模板编码，切换接口时不沿用其他服务商的密钥。 */
export default function SmsSettingsEditor({
  sms,
  close,
}: {
  sms: SmsSettingsDto;
  close: () => void;
}) {
  const cache = useQueryClient();
  const [form] = Form.useForm();
  const [dirty, setDirty] = useState(false);
  const [provider, setProvider] = useState(sms.provider);
  const [method, setMethod] = useState(sms.method);
  const save = useSmsSettingsControllerSave({
    mutation: {
      gcTime: 0,
      onSuccess: async () => {
        await cache.invalidateQueries();
        close();
        Toast.show('短信配置已保存');
      },
      onError: (e) => Toast.show(getErrorMessage(e)),
    },
  });
  const preset = provider === 'spug';
  const keep = sms.provider === provider && sms.hasSecret;
  const initial = {
    ...sms,
    ...(sms.provider === 'spug'
      ? {
          url: '',
          params: '{"mobile":"{phone}","code":"{code}","ttl":"{minutes}"}',
        }
      : {}),
  };
  function changeProvider(value: SmsSettingsDto['provider']) {
    if (!value || provider === value) return;
    setProvider(value);
    setDirty(true);
    form.setFieldsValue({ secret: '', enabled: false });
  }
  /** 启用前明确提示新接口会收到所有认证短信。 */
  async function submit(values: SaveSmsSettingsDto) {
    if (save.isPending) return;
    if (
      !(await Dialog.confirm({
        title: values.enabled ? '启用此短信接口？' : '保存并停用短信验证码？',
        content:
          (values.enabled
            ? '所有验证码将发往 ' + (preset ? 'Spug' : values.url) + '。'
            : '用户可继续使用密码登录。') + '保存后已发出的验证码失效。',
      }))
    )
      return;
    const { enabled, secret } = values;
    const { url, params, header, successPath, successValue } = preset
      ? sms
      : values;
    save.mutate({
      data: {
        enabled,
        provider,
        method,
        url,
        params,
        header: header || '',
        successPath,
        successValue,
        secret: secret || undefined,
      },
    });
  }
  return (
    <FullPageTaskLayout
      visible
      label="配置短信验证码"
      hasChanges={dirty}
      onClose={save.isPending ? undefined : close}
    >
      <Form
        form={form}
        initialValues={initial}
        onValuesChange={() => setDirty(true)}
        onFinish={(values: SaveSmsSettingsDto) => void submit(values)}
        footer={
          <Form.Submit
            color="primary"
            loading={save.isPending}
            disabled={save.isPending}
          >
            保存配置
          </Form.Submit>
        }
      >
        <Form.Item label="短信服务">
          <Selector
            showCheckMark
            options={[...providers]}
            value={[provider]}
            onChange={(v) => changeProvider(v[0])}
          />
        </Form.Item>
        {preset ? (
          <Form.Section
            title="Spug 推送助手"
            note="模板示例　您的验证码是${code}，${number}分钟内有效，如非本人操作请忽略。"
          >
            <Form.Item
              name="secret"
              label="模板编码"
              rules={keep ? undefined : required}
              description="系统通过 GET 传入 to、code 和 number，有效期 10 分钟。"
            >
              <Input
                className="field-input"
                type="password"
                autoComplete="new-password"
                placeholder={
                  keep ? '留空保留原编码' : '输入 Spug 的 TEMPLATE_CODE'
                }
              />
            </Form.Item>
          </Form.Section>
        ) : (
          <>
            <Form.Section
              title="发送请求"
              note="仅支持公网 HTTPS。请把凭证填在专用字段，其他字段会回显。"
            >
              <Form.Item
                label="请求地址"
                name="url"
                rules={required}
                description="路径中的凭证用 {secret} 占位，查询参数在下方配置。"
              >
                <Input
                  className="field-input"
                  placeholder="https://sms.example.com/send"
                />
              </Form.Item>
              <Form.Item label="请求方式">
                <Selector
                  options={[...methods]}
                  value={[method]}
                  onChange={(v) => {
                    if (v.length) {
                      setMethod(v[0]);
                      setDirty(true);
                    }
                  }}
                />
              </Form.Item>
              <Form.Item
                name="params"
                label="参数映射"
                rules={required}
                description="JSON 对象，字段值用字符串。{phone} 手机号、{code} 验证码、{minutes} 有效分钟数、{secret} 凭证。"
              >
                <TextArea className="field-input" rows={4} maxLength={4096} />
              </Form.Item>
              <Form.Item
                name="header"
                label="凭证请求头"
                description="填写 X-API-Key 等头名称，或填 Bearer 使用令牌。无需请求头可留空。"
              >
                <Input className="field-input" />
              </Form.Item>
              <Form.Item
                name="secret"
                label="接口凭证"
                description="修改地址或凭证请求头后需重新填写所用凭证。"
              >
                <Input
                  className="field-input"
                  type="password"
                  autoComplete="new-password"
                  placeholder={keep ? '留空保留原凭证' : '按接口要求填写'}
                />
              </Form.Item>
            </Form.Section>
            <Form.Section
              title="成功判定"
              note="接口须返回 HTTP 2xx 和 JSON，指定字段与期望值一致才算成功。"
              columns={2}
            >
              <Form.Item name="successPath" label="响应字段" rules={required}>
                <Input className="field-input" placeholder="data.code" />
              </Form.Item>
              <Form.Item name="successValue" label="期望值" rules={required}>
                <Input className="field-input" placeholder="200" />
              </Form.Item>
            </Form.Section>
          </>
        )}
        <Form.Item
          name="enabled"
          valuePropName="checked"
          label="启用短信验证码"
          description="首次配置建议先保持停用，保存并测试后再启用。"
        >
          <Switch />
        </Form.Item>
      </Form>
    </FullPageTaskLayout>
  );
}
