import { useAccountAccessControllerChoices } from '@rental-hub/api-client';
import { ListRow } from '@rental-hub/ui';

type Apartment = { apartmentId: string; name: string };

/** 调用方提供已授权的候选项，账号资料只用于补充地址和识别同名楼栋。 */
export function ApartmentChoices({
  items,
  onSelect,
  tail,
}: {
  items: readonly Apartment[];
  onSelect: (id: string) => void;
  tail?: (id: string) => string | undefined;
}) {
  const choices = useAccountAccessControllerChoices();
  const addresses = new Map(
    choices.data?.data.map((a) => [a.apartmentId, a.addressDetail]),
  );
  return (
    <>
      {items.map(({ apartmentId: id, name }) => (
        <ListRow
          key={id}
          icon="Building"
          title={name}
          description={addresses.get(id)}
          tail={tail?.(id)}
          onClick={() => onSelect(id)}
        />
      ))}
    </>
  );
}
