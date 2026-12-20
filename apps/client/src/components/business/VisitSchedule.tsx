import { DateField } from '../ui/DateField';

export function VisitSchedule({
  value,
  today,
  onChange,
  conflict,
  disabled,
}: {
  value: string;
  today: string;
  onChange: (value: string) => void;
  conflict?: string;
  disabled?: boolean;
}) {
  return (
    <div className="stack">
      <DateField
        name="startsAt"
        label="带看时间（北京时间）"
        withTime
        today={today}
        min={today}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      {conflict && <small role="alert">{conflict}</small>}
    </div>
  );
}
