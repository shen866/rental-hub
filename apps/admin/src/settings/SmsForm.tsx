import { useState } from 'react';
import {
  smsSettingsControllerSave,
  type SmsChannelDto,
} from '@rental-hub/api-client';
import { Drawer, Card, Button, TextInput } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { Submit } from '@rental-hub/frontend/Submit';
import { SmsHttpFields } from './SmsHttpFields';

import { SmsParameters } from './SmsParameters';
import { SmsPresetDialog } from './SmsPresetDialog';
import { parseParameters, parameterPayload } from './smsParameterMapping';

import { smsPresets, type SmsFields, type SmsPreset } from './smsPresets';

const blank: SmsFields = {
  url: '',
  header: '',
  method: 'JSON',
  params: JSON.stringify({ phone: '{phone}', code: '{code}' }, null, 2),
  successPath: 'code',
  successValue: '200',
};

function draftFrom({
  url,
  header,
  method,
  params,
  successPath,
  successValue,
}: SmsFields) {
  return {
    url,
    header,
    method,
    successPath,
    successValue,
    rows: parseParameters(params),
    credential: '',
  };
}

export function SmsForm({
  channel,
  revision,
  currentId,
  close,
}: {
  channel?: SmsChannelDto;
  revision: number;
  currentId: string;
  close: () => void;
}) {
  const [choosing, choose] = useState(false);
  const [draft, setDraft] = useState(() => draftFrom(channel ?? blank));
  const [previous, setPrevious] = useState<typeof draft>();
  const [formVersion, resetForm] = useState(0);
  const { rows, credential, ...fields } = draft;
  const { params, error } = parameterPayload(rows);
  const hint = smsPresets.find(
    (item) =>
      item.fields.url === fields.url && item.fields.header === fields.header,
  );
  function apply(preset?: SmsPreset) {
    if (preset) {
      if (!previous) setPrevious(draft);
      setDraft(draftFrom(preset.fields));
    } else if (previous) {
      setDraft(previous);
      setPrevious(undefined);
    }
    resetForm((v) => v + 1);
    choose(false);
  }
  function update(changes: Partial<typeof draft>) {
    setDraft((current) => ({ ...current, ...changes }));
  }
  return (
    <Drawer
      size="large"
      grouped
      title={channel ? '编辑通道' : '新建通道'}
      onClose={close}
    >
      <Submit
        disabled={!!error}
        footer
        label="保存通道"
        done={close}
        confirm={
          channel?.id === currentId
            ? '保存当前通道后，已发送的验证码将失效。确认继续？'
            : undefined
        }
        save={(f) =>
          smsSettingsControllerSave({
            ...fields,
            params,
            channelId: channel?.id,
            revision,
            name: read(f, 'name'),
            secret: credential || undefined,
          })
        }
      >
        <Card stack>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-xs">
            <h3>通用 HTTP 接口</h3>
            <Button appearance="link" onClick={() => choose(true)}>
              选择预设
            </Button>
          </div>
          <TextInput
            label="通道名称"
            required
            name="name"
            maxLength={40}
            defaultValue={channel?.name}
            placeholder="例如，登录验证码"
          />
          {!channel && (
            <small>
              {currentId
                ? '新通道将保存为备用通道。'
                : '首条通道将自动选中，短信默认停用。'}
            </small>
          )}
        </Card>
        <SmsHttpFields
          key={formVersion}
          revision={revision}
          credentialLabel={hint?.credentialLabel}
          needsCredential={
            !!fields.header ||
            fields.url.includes('{secret}') ||
            params.includes('{secret}')
          }
          draft={draft}
          update={update}
          channel={channel}
        >
          <SmsParameters
            hint={hint}
            rows={rows}
            error={error}
            change={(rows) => update({ rows })}
          />
        </SmsHttpFields>
      </Submit>
      {choosing && (
        <SmsPresetDialog
          editing={!!channel}
          select={apply}
          close={() => choose(false)}
        />
      )}
    </Drawer>
  );
}
