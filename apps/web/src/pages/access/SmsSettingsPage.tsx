import { useState } from 'react';
import { Button, Card, List, Toast, Input, Tag } from 'antd-mobile';
import {
  useSmsSettingsControllerSettings,
  useSmsSettingsControllerTest,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import Form from '../../components/Form';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import { getErrorMessage } from '../../lib/format';
import SmsSettingsEditor from './SmsSettingsEditor';

/** 测试使用已保存的接口，不改变登录方式。 */
export default function SmsSettingsPage() {
  const [editing, setEditing] = useState(false);
  const [testing, setTesting] = useState(false);
  const settings = useSmsSettingsControllerSettings({
    query: { retry: false },
  });
  const test = useSmsSettingsControllerTest({
    mutation: {
      onSuccess: () => {
        setTesting(false);
        Toast.show('接口已接受请求，请检查手机是否收到短信');
      },
      onError: (e) => Toast.show(getErrorMessage(e)),
    },
  });
  const sms = settings.data?.data;
  const preset = sms?.provider === 'spug';
  const configured = !preset || sms.hasSecret;
  return (
    <DetailPageLayout title="短信验证码" back="/platform">
      <div className="page-sections w-full min-w-0 max-w-200 mx-auto">
        <AsyncContent
          loading={settings.isLoading}
          error={settings.error}
          onRetry={() => void settings.refetch()}
        >
          {sms && (
            <>
              <Card
                className="card-frame"
                title={preset ? 'Spug 推送助手' : '自定义短信接口'}
                extra={
                  <Tag
                    color={sms.enabled ? 'success' : 'default'}
                    fill="outline"
                  >
                    {sms.enabled ? '已启用' : configured ? '已停用' : '待配置'}
                  </Tag>
                }
              >
                <p className="review-summary mb-3">
                  {sms.enabled
                    ? '注册、登录、找回密码、换绑和改密共用此接口。启用状态不代表短信已送达。'
                    : '停用期间保留密码登录。建议先保存配置，发送测试短信后再启用。'}
                </p>
                <List mode="default">
                  <List.Item
                    description={<span className="break-all">{sms.url}</span>}
                  >
                    请求地址
                  </List.Item>
                  <List.Item
                    extra={
                      sms.method === 'GET' ? 'GET' : 'POST · ' + sms.method
                    }
                  >
                    请求方式
                  </List.Item>
                  <List.Item
                    extra={
                      sms.fromEnvironment
                        ? '来自环境变量'
                        : sms.hasSecret
                          ? '已保存'
                          : preset
                            ? '未填写'
                            : '未使用'
                    }
                  >
                    {preset ? '模板编码' : '接口凭证'}
                  </List.Item>
                  <List.Item extra={sms.successPath + ' = ' + sms.successValue}>
                    成功条件
                  </List.Item>
                  <List.Item extra="6 位数字 · 10 分钟有效">验证码</List.Item>
                </List>
                <div className="flex flex-wrap gap-3 mt-3">
                  <Button
                    color="primary"
                    size="middle"
                    onClick={() => setEditing(true)}
                  >
                    {configured ? '编辑配置' : '配置接口'}
                  </Button>
                  {configured && (
                    <Button
                      color="primary"
                      fill="outline"
                      size="middle"
                      onClick={() => setTesting(true)}
                    >
                      发送测试短信
                    </Button>
                  )}
                </div>
              </Card>
              {editing && (
                <SmsSettingsEditor sms={sms} close={() => setEditing(false)} />
              )}
              {testing && (
                <FullPageTaskLayout
                  visible
                  label="发送测试短信"
                  onClose={test.isPending ? undefined : () => setTesting(false)}
                >
                  <Form
                    onFinish={({ phone }: { phone: string }) => {
                      if (!test.isPending) test.mutate({ data: { phone } });
                    }}
                    footer={
                      <Form.Submit
                        color="primary"
                        loading={test.isPending}
                        disabled={test.isPending}
                      >
                        确认发送
                      </Form.Submit>
                    }
                  >
                    <Form.Item
                      label="接收手机号"
                      name="phone"
                      rules={[
                        {
                          required: true,
                          pattern: /^1[3-9]\d{9}$/,
                          message: '请输入正确的手机号',
                        },
                      ]}
                      description="将发送一条真实短信，可能产生费用。测试码无法用于登录，每分钟限一次。"
                    >
                      <Input
                        className="field-input"
                        inputMode="tel"
                        maxLength={11}
                      />
                    </Form.Item>
                  </Form>
                </FullPageTaskLayout>
              )}
            </>
          )}
        </AsyncContent>
      </div>
    </DetailPageLayout>
  );
}
