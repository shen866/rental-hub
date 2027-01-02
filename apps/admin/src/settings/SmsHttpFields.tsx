import type { SmsFields } from './smsPresets';
import type { ReactNode } from 'react';
import { SmsCredential } from './SmsCredential';
import type { SmsChannelDto } from '@rental-hub/api-client';
import {
  SettingGroup,
  FormItem,
  Grid,
  Segments,
  TextInput,
} from '@rental-hub/ui';

const methods = (['GET', 'JSON', 'FORM'] as const).map((value) => ({
  value,
  label: value,
}));

type Draft = Omit<SmsFields, 'params'> & { credential: string };

export function SmsHttpFields({
  credentialLabel,
  needsCredential,
  revision,
  children,
  draft,
  update,
  channel,
}: {
  credentialLabel?: string;
  needsCredential: boolean;
  revision: number;
  children: ReactNode;
  draft: Draft;
  update: (changes: Partial<Draft>) => void;
  channel?: SmsChannelDto;
}) {
  const { method } = draft;
  const sameEndpoint =
    channel?.url === draft.url && channel.header === draft.header;
  const saved = !!channel?.hasSecret && sameEndpoint;

  return (
    <>
      <SettingGroup stack title="接口连接">
        <TextInput
          label="HTTPS 接口地址"
          name="url"
          required
          maxLength={512}
          value={draft.url}
          onChange={(e) => update({ url: e.target.value, credential: '' })}
          placeholder="https://sms.example.com/send"
        />
        <FormItem label="请求方式">
          <Segments<typeof method>
            label="请求方式"
            items={methods}
            value={method}
            onChange={(method) => update({ method })}
            className="tw:mb-0"
          />
        </FormItem>

        <TextInput
          label="密钥请求头"
          name="header"
          value={draft.header}
          onChange={(e) => update({ header: e.target.value, credential: '' })}
          maxLength={64}
          placeholder="可选，如 Bearer"
        />
        <SmsCredential
          key={String(saved) + credentialLabel}
          channelId={channel?.id}
          revision={revision}
          label={credentialLabel}
          draft={draft.credential}
          change={(credential) => update({ credential })}
          saved={saved}
          required={needsCredential}
        />
        <small>
          {saved
            ? '留空保留当前凭证。'
            : channel?.hasSecret
              ? '接口地址或请求头已修改，原凭证不会沿用。'
              : draft.url.includes('{secret}')
                ? '发送时自动替换接口地址中的 {secret}。'
                : needsCredential
                  ? '发送时自动使用此凭证，请勿在参数中填写明文。'
                  : '使用密钥请求头或密钥参数时填写。'}
        </small>
      </SettingGroup>
      {children}
      <SettingGroup stack title="发送成功条件">
        <Grid columns={2}>
          <TextInput
            label="响应字段"
            name="successPath"
            value={draft.successPath}
            onChange={(e) => update({ successPath: e.target.value })}
            maxLength={120}
            required
          />
          <TextInput
            label="成功值"
            name="successValue"
            value={draft.successValue}
            onChange={(e) => update({ successValue: e.target.value })}
            maxLength={100}
            required
          />
        </Grid>
        <small>按服务商返回的 JSON 填写，嵌套字段用点号连接。</small>
      </SettingGroup>
    </>
  );
}
