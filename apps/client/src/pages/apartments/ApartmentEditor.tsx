import { ApartmentAddress } from '../../components/business/ApartmentAddress';
import { read } from '@rental-hub/frontend/read';
import {
  type Apartment,
  apartmentsControllerUpdate,
  getAccountAccessControllerChoicesQueryKey,
  getApartmentGroupsControllerListQueryKey,
  type UpdateApartmentDto,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { UtilityRates } from '../../components/business/UtilityRates';
import { useScope } from '../../auth/useScope';
import { OperationError } from '../../components/business';
import {
  DrawerFooter,
  Card,
  Button,
  FieldStack,
  FormStack,
  TextInput,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';

/** 档案和楼栋配置共用校验与写入，单独调价时不覆盖名称和地址。 */
export function ApartmentEditor({
  id,
  apartment: a,
  utilitiesOnly = false,
  onSaved,
}: {
  id: string;
  apartment: Apartment;
  utilitiesOnly?: boolean;
  onSaved: () => void;
}) {
  const { scope, rename } = useScope();
  const client = useQueryClient();
  const success = useSuccess();
  const update = useMutation({
    mutationFn: async (input: UpdateApartmentDto) =>
      apartmentsControllerUpdate(id, input, (await scope.enter(id)).request),
    onSuccess: (_, input) => {
      if (utilitiesOnly) {
        void client.invalidateQueries({ queryKey: scope.queryKey });
        success('已保存水电单价');
        onSaved();
        return;
      }
      for (const queryKey of [
        getAccountAccessControllerChoicesQueryKey(),
        getApartmentGroupsControllerListQueryKey(),
      ])
        void client.invalidateQueries({ queryKey });
      success('已保存公寓档案');
      onSaved();
      rename(id, input.name ?? a.name);
    },
  });
  useDrawerBusy(update.isPending);
  /** 清空默认单价时显式传 null，仅影响后续新签。 */
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (update.isPending) return;
    const fields = new FormData(e.currentTarget);
    update.mutate({
      ...(!utilitiesOnly && {
        name: read(fields, 'name'),
        ...(fields.has('address') && {
          address: read(fields, 'address'),
          countyCode: read(fields, 'county'),
        }),
      }),
      defaultWaterUnitPrice: Number(fields.get('water')) || null,
      defaultPowerUnitPrice: Number(fields.get('power')) || null,
    });
  }
  return (
    <FormStack className="" onSubmit={submit}>
      <FieldStack disabled={update.isPending}>
        {!utilitiesOnly && (
          <Card stack>
            <h3>基本信息</h3>
            <TextInput
              label="公寓名称"
              name="name"
              defaultValue={a.name}
              required
              maxLength={100}
              pattern=".*\S.*"
            />
            <ApartmentAddress apartment={a} />
          </Card>
        )}
        <UtilityRates
          water={a.defaultWaterUnitPrice}
          power={a.defaultPowerUnitPrice}
        />
        <OperationError error={update.error} />
        <DrawerFooter>
          <Button type="submit">
            {utilitiesOnly ? '保存水电单价' : '保存档案'}
          </Button>
        </DrawerFooter>
      </FieldStack>
    </FormStack>
  );
}
