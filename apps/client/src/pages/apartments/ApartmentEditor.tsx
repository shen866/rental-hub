import {
  type Apartment,
  apartmentsControllerUpdate,
  getAccountAccessControllerChoicesQueryKey,
  getApartmentGroupsControllerListQueryKey,
  type UpdateApartmentDto,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import { OperationError } from '../../components/business';
import {
  DrawerFooter,
  Button,
  FieldStack,
  FormStack,
  TextInput,
  useDrawerBusy,
  useSuccess,
} from '../../components/ui';

/** 档案和楼栋配置共用校验与写入，单独调价时不覆盖名称和地址。 */
export function ApartmentEditor({
  id,
  apartment: a,
  utilitiesOnly = false,
}: {
  id: string;
  apartment: Apartment;
  utilitiesOnly?: boolean;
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
        return;
      }
      for (const queryKey of [
        getAccountAccessControllerChoicesQueryKey(),
        getApartmentGroupsControllerListQueryKey(),
      ])
        void client.invalidateQueries({ queryKey });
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
        name: (fields.get('name') as string).trim(),
        address: (fields.get('address') as string).trim(),
      }),
      defaultWaterUnitPrice: Number(fields.get('water')) || null,
      defaultPowerUnitPrice: Number(fields.get('power')) || null,
    });
  }
  return (
    <FormStack className="" onSubmit={submit}>
      <FieldStack disabled={update.isPending}>
        {!utilitiesOnly && (
          <>
            <TextInput
              label="公寓名称"
              name="name"
              defaultValue={a.name}
              required
              maxLength={100}
              pattern=".*\S.*"
            />
            <TextInput
              label="详细地址"
              name="address"
              defaultValue={a.address}
              required
              maxLength={200}
              pattern=".*\S.*"
            />
          </>
        )}
        <TextInput
          decimal
          label="水费（元/吨）"
          name="water"
          min="0.01"
          max="99999999.99"
          defaultValue={a.defaultWaterUnitPrice ?? ''}
        />
        <TextInput
          decimal
          label="电费（元/度）"
          name="power"
          min="0.01"
          max="99999999.99"
          defaultValue={a.defaultPowerUnitPrice ?? ''}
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
