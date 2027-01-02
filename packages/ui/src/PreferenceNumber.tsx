import { useState } from 'react';
import { useFeedback } from './FeedbackProvider/FeedbackProvider';
import { SettingNumber } from './SettingNumber';

/** 独立保存的整数偏好，失焦或回车时提交。 */
export function PreferenceNumber({
  value,
  onSave,
  min,
  max,
  ...props
}: {
  value: number;
  onSave: (value: number) => void;
  min: number;
  max: number;
  label: string;
  unit: string;
  name?: string;
  'aria-label'?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string>();
  const feedback = useFeedback();
  function commit() {
    if (draft === undefined) return;
    setDraft(undefined);
    const next = Number(draft);
    if (!draft.trim() || !Number.isInteger(next) || next < min || next > max) {
      feedback(props.label + '需为 ' + min + ' 至 ' + max + ' 的整数', 'error');
      return;
    }
    if (next !== value) onSave(next);
  }
  return (
    <SettingNumber
      {...props}
      min={min}
      max={max}
      value={draft ?? String(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}
