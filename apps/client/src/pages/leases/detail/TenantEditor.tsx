import type { FormEvent } from 'react';
import {
  tenantsControllerUpdate,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { ContactFields } from '../../../components/business/ContactFields';
import { OperationError } from '../../../components/business';
import {
  DrawerFooter,
  Disclosure,
  Grid,
  Card,
  Button,
  FormStack,
  TextInput,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { useLeaseWrite } from './useLeaseWrite';
import { optionalTenantFields } from './tenantFields';

export function TenantEditor({
  tenant,
  apartmentId,
  changed,
  loading,
  close,
}: {
  tenant: LeaseDetailResponseDto['tenant'];
  apartmentId: string;
  changed: () => Promise<void>;
  loading: boolean;
  close: () => void;
}) {
  const write = useLeaseWrite(apartmentId, changed);
  const busy = write.isPending || loading;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);

    write.mutate(
      (req) =>
        tenantsControllerUpdate(
          tenant.id,
          {
            name: read(form, 'name') || null,
            phone: read(form, 'phone') || null,
            idNumber: read(form, 'idNumber') || null,
            emergencyContact: read(form, 'emergencyContact') || null,
            note: read(form, 'note') || null,
          },
          req,
        ),
      { onSuccess: close },
    );
  }
  return (
    <>
      <OperationError error={write.error} />
      <FormStack onSubmit={submit}>
        <Card stack>
          <h3>租客信息</h3>
          <ContactFields
            required={false}
            label="租客姓名"
            name={tenant.name}
            phone={tenant.phone}
          />
        </Card>
        <Disclosure card open summary="补充信息（选填）">
          <Grid columns={1}>
            {optionalTenantFields.map(([key, label]) => (
              <TextInput
                key={key}
                label={label}
                name={key}
                defaultValue={tenant[key] ?? ''}
              />
            ))}
          </Grid>
        </Disclosure>
        <DrawerFooter>
          <Button type="submit" disabled={busy}>
            保存租客档案
          </Button>
        </DrawerFooter>
      </FormStack>
    </>
  );
}
