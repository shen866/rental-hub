import { useState, useEffect } from 'react';
import { Button, Card, Input, Switch, Toast, Dialog } from 'antd-mobile';
import { useAuth } from '../../auth/AuthContext';
import { useIsMutating } from '@tanstack/react-query';
import {
  useApartmentAdminControllerSettings,
  useApartmentAdminControllerUpdateSettings,
  type ApartmentSettingsDto,
} from '@rental-hub/api-client';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import Form from '../../components/Form';
import { getErrorMessage } from '../../lib/format';
import TeamManagement from './TeamManagement';

type Section = 'team' | 'settings';
const titles = {
  team: '成员与角色',
  settings: '公寓配置',
};

/** 独立路由只请求当前任务的数据，提交结果不确定时禁止重复操作。 */
export default function ApartmentManagementPage({
  section,
}: {
  section: Section;
}) {
  const { apartment: session } = useAuth();
  const epoch = localStorage.getItem('apartmentEpoch') ?? '';
  const goBack = usePageBack();
  const busy = useIsMutating() > 0;
  const [dirty, setDirty] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  useEffect(() => {
    function warn() {
      setUncertain(true);
    }
    window.addEventListener('apartment-write-uncertain', warn);
    return () => window.removeEventListener('apartment-write-uncertain', warn);
  }, []);
  const canConfigure =
    section === 'settings' &&
    !!session &&
    (session.isOwner || session.permissions.includes('settings:manage'));
  const request = {
    headers: {
      'X-Apartment-Epoch': epoch,
    },
  };
  const settings = useApartmentAdminControllerSettings({
    request,
    query: {
      enabled: canConfigure,
      queryKey: ['apartment', epoch, 'settings'],
      retry: false,
    },
  });
  const save = useApartmentAdminControllerUpdateSettings({
    request,
    mutation: {
      onError: (e) => Toast.show(getErrorMessage(e)),
      onSuccess: async () => {
        setDirty(false);
        Toast.show('本公寓设置已保存');
        await settings.refetch();
      },
    },
  });
  if (!session) return null;
  const canTeam =
    section === 'team' &&
    (session.isOwner || session.permissions.includes('user:manage'));
  /** 编辑中保留输入，结果未核实时须先重新加载。 */
  async function close() {
    if (busy || uncertain) return;
    if (
      dirty &&
      !(await Dialog.confirm({
        title: '放弃未保存的修改？',
        confirmText: '放弃修改',
        cancelText: '继续编辑',
      }))
    )
      return;
    goBack('/dashboard');
  }
  function leave() {
    localStorage.setItem('apartmentEpoch', crypto.randomUUID());
    window.location.replace(import.meta.env.BASE_URL + 'my-apartments');
  }
  return (
    <DetailPageLayout
      inShell={section === 'team'}
      title={titles[section]}
      back={() => void close()}
    >
      <div className="page-sections w-full min-w-0 max-w-200 mx-auto">
        {!canConfigure && !canTeam && <p>当前角色没有此管理权限。</p>}
        {uncertain && (
          <Card className="card-frame" title="提交结果待核对">
            <p>
              请先核对当前公寓的最新记录，避免重复提交。刷新将放弃未保存的修改。
            </p>
            <Button
              size="small"
              disabled={busy}
              onClick={() => window.location.reload()}
            >
              刷新后重新进入核对
            </Button>
          </Card>
        )}
        <fieldset
          disabled={uncertain}
          className="page-sections m-0 w-full min-w-0 border-0 p-0"
        >
          {canConfigure && (
            <AsyncContent
              loading={settings.isLoading}
              error={settings.error}
              onRetry={() => void settings.refetch()}
            >
              {settings.data && (
                <Card className="card-frame" title="本公寓经营设置">
                  <Form
                    inlineFooter
                    className="card-full-width"
                    initialValues={settings.data.data}
                    onValuesChange={() => setDirty(true)}
                    onFinish={(v: ApartmentSettingsDto) => {
                      if (busy || uncertain) return;
                      save.mutate({
                        data: {
                          ...v,
                          billingLeadDays: Number(v.billingLeadDays),
                          meterReadingReminderDays: Number(
                            v.meterReadingReminderDays,
                          ),
                        },
                      });
                    }}
                    footer={
                      <Form.Submit
                        block
                        loading={save.isPending}
                        disabled={busy || uncertain}
                        color="primary"
                      >
                        保存设置
                      </Form.Submit>
                    }
                  >
                    <p className="px-4 supporting-text">
                      可提前 0 至 30 天，填 0 表示当天。例如每月 10 日付款，提前
                      4 天即 6 日出账。
                    </p>
                    <div className="form-field-pair">
                      {[
                        ['billingLeadDays', '提前出账天数'],
                        ['meterReadingReminderDays', '提前抄表提醒天数'],
                      ].map(([name, label]) => (
                        <Form.Item
                          key={name}
                          name={name}
                          label={label}
                          rules={[
                            { required: true },
                            {
                              pattern: /^(?:[0-9]|[12][0-9]|30)$/,
                              message: '请输入 0 至 30 之间的整数',
                            },
                          ]}
                        >
                          <Input
                            className="field-input"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={30}
                          />
                        </Form.Item>
                      ))}
                    </div>
                    <Form.Item
                      name="skipWorkOrderAcceptance"
                      valuePropName="checked"
                      label="无费用工单跳过验收"
                      extra={
                        <span className="supporting-text">仅当前公寓</span>
                      }
                    >
                      <Switch />
                    </Form.Item>
                  </Form>
                </Card>
              )}
            </AsyncContent>
          )}
          {canTeam && !uncertain && (
            <TeamManagement
              owner={session.isOwner}
              request={request}
              epoch={epoch}
              leave={leave}
            />
          )}
        </fieldset>
      </div>
    </DetailPageLayout>
  );
}
