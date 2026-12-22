import { clsx } from 'clsx';
import { linkClasses } from '../../components/ui/styles';
import { Button, Icon } from '../../components/ui';

export function DepositLink({ open }: { open: () => void }) {
  return (
    <Button
      appearance="plain"
      className={clsx(linkClasses, 'tw:p-0 tw:gap-1.75')}
      onClick={open}
    >
      押金台账
      <Icon name="Right" size={14} />
    </Button>
  );
}
