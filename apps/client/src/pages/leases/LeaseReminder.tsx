import { Button, Icon } from '../../components/ui';

/** 在租列表统一展示当前公寓组合的到期和待退数量。 */
export function LeaseReminder({
  expiring,
  checkouts,
  open,
}: {
  expiring?: number;
  checkouts?: number;
  open: () => void;
}) {
  if (expiring == null || checkouts == null) return null;
  if (!expiring && !checkouts)
    return (
      <small className="tw:block tw:mt-sm">7 天内无到期租约 · 暂无待退房</small>
    );
  return (
    <Button
      appearance="soft"
      className="tw:mt-2.5 tw:w-full tw:px-md tw:text-label tw:max-narrow:text-micro tw:[&>span]:w-full"
      onClick={open}
    >
      <span className="tw:flex tw:items-center tw:gap-1.75 tw:text-left">
        <Icon name="Bell" size={18} />7 天内到期 {expiring} 份 · 待退房{' '}
        {checkouts} 份
        <Icon
          name="Right"
          size={15}
          className="tw:ml-auto tw:flex-none tw:text-secondary"
        />
      </span>
    </Button>
  );
}
