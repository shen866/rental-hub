import {
  type SmsChannelDto,
  smsSettingsControllerTest,
} from '@rental-hub/api-client';
import { Drawer, TextInput } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { Submit } from '@rental-hub/frontend/Submit';

export function SmsTestDialog({
  channel,
  revision,
  close,
}: {
  channel: SmsChannelDto;
  revision: number;
  close: () => void;
}) {
  return (
    <Drawer size="compact" title="测试短信" onClose={close}>
      <Submit
        footer
        preserveDraft
        label="发送测试短信"
        confirm={(f) =>
          `确认使用「${channel.name}」向 ${read(f, 'phone')} 发送真实短信？`
        }
        save={(f) =>
          smsSettingsControllerTest({
            channelId: channel.id,
            revision,
            phone: read(f, 'phone'),
          })
        }
        done={close}
      >
        <p className="tw:text-secondary tw:text-caption">
          使用「{channel.name}」的已保存配置，测试短信不能用于登录。
        </p>
        <TextInput
          label="接收手机号"
          placeholder="请输入 11 位手机号"
          name="phone"
          type="tel"
          pattern="1[3-9][0-9]{9}"
          maxLength={11}
          required
        />
      </Submit>
    </Drawer>
  );
}
