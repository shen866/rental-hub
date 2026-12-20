import { Icon, type IconName } from './Icon';
import { Badge } from './Controls';
export type Action = {
  icon: IconName;
  label: string;
  count?: number;
  description?: string;
  onClick: () => void;
};
export function SummaryPanel({
  children,
  className = 'card stack',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}
export function ActionGrid({
  items,
  quick = false,
}: {
  items: Action[];
  quick?: boolean;
}) {
  return (
    <div className={quick ? 'card quick' : 'aptActions'}>
      {items.map(({ icon, label, count, description, onClick }) => (
        <button key={label} type="button" onClick={onClick}>
          <span className={quick ? 'qi' : 'symbol'}>
            <Icon name={icon} size={quick ? 23 : 21} />
            <Badge count={count} />
          </span>
          {quick ? label : <b>{label}</b>}
          {description && <small>{description}</small>}
        </button>
      ))}
    </div>
  );
}
