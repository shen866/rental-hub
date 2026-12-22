import { Button, Icon } from '../../components/ui';

/** 楼栋入口在房间列表和速览中打开同一公寓。 */
export function BuildingLink({
  name,
  open,
}: {
  name: string;
  open: () => void;
}) {
  return (
    <Button
      appearance="plain"
      className="tw:p-0 tw:text-text tw:gap-1.75"
      onClick={open}
    >
      <h3>{name}</h3>
      <Icon className="tw:text-secondary" name="Right" size={15} />
    </Button>
  );
}
