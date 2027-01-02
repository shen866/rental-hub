import * as api from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Notice from '@rental-hub/frontend/Notice';
import { useState } from 'react';
import {
  Button,
  SettingGroup,
  Card,
  DrawerFooter,
  FieldStack,
  Grid,
  Icon,
  LoadingState,
  Tag,
  SettingToggle,
  useConfirmation,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';
import { SmsTestDialog } from './SmsTestDialog';
import { SmsForm } from './SmsForm';

type Task = { revision: number } & (
  | { kind: 'edit'; channel?: api.SmsChannelDto }
  | { kind: 'test'; channel: api.SmsChannelDto }
);

export function SmsSettings() {
  const q = api.useSmsSettingsControllerSettings();
  const [task, open] = useState<Task>();
  const ask = useConfirmation();
  const success = useSuccess();
  const client = useQueryClient();
  const action = useMutation({
    mutationFn: (dto: api.SelectSmsChannelDto) =>
      api.smsSettingsControllerSelect(dto),
    retry: false,
    onSuccess: async () => {
      await client.invalidateQueries();
      success('短信设置已更新');
    },
  });
  useDrawerBusy(action.isPending);
  const d = q.data?.data;
  if (q.error || !d)
    return q.error ? (
      <Notice
        error={q.error}
        busy={q.isFetching}
        retry={() => void q.refetch()}
      />
    ) : (
      <LoadingState>正在读取短信设置…</LoadingState>
    );
  const current = d.channels.find((c) => c.id === d.currentId);
  const others = d.channels.filter((c) => c.id !== d.currentId);
  const { revision, enabled } = d;
  function select(channel: api.SmsChannelDto, next: boolean) {
    const message =
      channel.id === current?.id
        ? next
          ? '启用短信服务'
          : '停用短信服务'
        : '切换到「' + channel.name + '」' + (next ? '' : '，短信仍保持停用');
    void ask(message + '？已发送的验证码将失效。').then((ok) => {
      if (ok) action.mutate({ revision, enabled: next, channelId: channel.id });
    });
  }
  function card(c: api.SmsChannelDto) {
    const selected = c.id === current?.id;
    return (
      <Card stack key={c.id}>
        <div className="tw:flex tw:items-center tw:gap-sm">
          <span className="tw:grid tw:size-10 tw:shrink-0 tw:place-items-center tw:rounded-control tw:bg-selected tw:text-accent">
            <Icon name="Mail" />
          </span>
          <div className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
            <h3>{c.name}</h3>
            <small>
              {c.method + ' · ' + new URL(c.url).hostname}
              {c.fromEnvironment ? ' · 环境配置' : ''}
            </small>
          </div>
          {selected ? (
            <Tag tone="success">当前通道</Tag>
          ) : (
            <Button appearance="link" onClick={() => select(c, enabled)}>
              切换
            </Button>
          )}
        </div>
        <Grid columns={2} gap="sm">
          <Button
            appearance="soft"
            onClick={() => open({ kind: 'edit', channel: c, revision })}
          >
            编辑配置
          </Button>
          <Button
            appearance="soft"
            icon="Send"
            onClick={() => open({ kind: 'test', channel: c, revision })}
          >
            测试短信
          </Button>
        </Grid>
      </Card>
    );
  }
  return (
    <>
      <FieldStack disabled={action.isPending}>
        <SettingGroup title="短信服务">
          <SettingToggle
            label="启用短信"
            checked={enabled}
            disabled={!current}
            onChange={(v) => current && select(current, v)}
            description={
              !current
                ? '请先新建短信通道，再启用短信。'
                : enabled
                  ? '登录、注册和账号验证使用当前通道。'
                  : '短信已停用，仍可测试已保存的通道。'
            }
          />
        </SettingGroup>
        {action.error && <Notice error={action.error} />}
        {current && (
          <section>
            <h2 className="tw:mb-sm tw:text-label tw:text-secondary">
              短信通道
            </h2>
            {card(current)}
          </section>
        )}
        {others.length > 0 && (
          <>
            <h2 className="tw:text-label tw:text-secondary">备用通道</h2>
            {others.map(card)}
          </>
        )}
        <DrawerFooter>
          <Button icon="Add" onClick={() => open({ kind: 'edit', revision })}>
            新建通道
          </Button>
        </DrawerFooter>
      </FieldStack>
      {task?.kind === 'edit' && (
        <SmsForm
          channel={task.channel}
          revision={task.revision}
          currentId={d.currentId}
          close={() => open(undefined)}
        />
      )}
      {task?.kind === 'test' && (
        <SmsTestDialog
          channel={task.channel}
          revision={task.revision}
          close={() => open(undefined)}
        />
      )}
    </>
  );
}
