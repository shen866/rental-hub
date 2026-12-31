import { useId, useState } from 'react';
import { smsSettingsControllerRevealCredential } from '@rental-hub/api-client';
import { Button, FormItem, TextInput } from '../../components/ui';
import { Notice } from '../../components/business';

type Props = {
  channelId?: string;
  label?: string;
  revision: number;
  saved: boolean;
  required: boolean;
};

export function SmsCredential({
  label = '接口密钥',
  revision,
  channelId,
  saved,
  required,
  draft,
  change,
}: Props & { draft: string; change: (v: string) => void }) {
  const id = useId();
  const [visible, show] = useState(false);
  const [original, setOriginal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  async function toggle() {
    setError(undefined);
    if (visible) {
      show(false);
      setOriginal('');
    } else if (draft || !saved || !channelId) show(true);
    else {
      setBusy(true);
      try {
        const { data } = await smsSettingsControllerRevealCredential({
          revision,
          channelId,
        });
        setOriginal(data.credential);
        show(true);
      } catch (e) {
        setError(e);
      } finally {
        setBusy(false);
      }
    }
  }
  return (
    <FormItem label={label} htmlFor={id}>
      <div className="tw:relative tw:min-w-0">
        <TextInput
          id={id}
          name={original ? undefined : 'secret'}
          type={visible ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          data-1p-ignore="true"
          data-lpignore="true"
          className="tw:pr-12"
          placeholder={saved ? '••••••••' : undefined}
          value={original || draft}
          readOnly={busy}
          required={required && !saved}
          maxLength={512}
          onChange={(e) => {
            setOriginal('');
            change(e.target.value);
            setError(undefined);
            if (!e.target.value && saved) show(false);
          }}
        />
        <Button
          appearance="plain"
          className="tw:absolute tw:top-0 tw:right-0 tw:size-11"
          icon={visible ? 'EyeOff' : 'Eye'}
          label={(visible ? '隐藏' : '显示') + label}
          disabled={busy}
          onClick={() => void toggle()}
        />
      </div>
      {!!error && <Notice error={error} />}
    </FormItem>
  );
}
