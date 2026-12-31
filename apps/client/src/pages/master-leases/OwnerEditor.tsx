import {
  landlordsControllerCreate,
  landlordsControllerUpdate,
  type Landlord,
} from '@rental-hub/api-client';
import { useRef } from 'react';
import { useApartmentLabel } from '../../auth/useApartmentLabel';
import { useScope } from '../../auth/useScope';
import { OperatingAction } from '../../components/business';
import { ContactFields } from '../../components/business/ContactFields';
import { Card, Disclosure, Drawer, Grid, TextInput } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';

/** 保存成功后将新档案交回接管任务，避免依赖分页列表包含新记录。 */
export function OwnerEditor({
  id,
  owner,
  close,
  back,
  done,
}: {
  id: string;
  owner?: Landlord;
  close: () => void;
  back?: () => void;
  done: (saved: Landlord) => void;
}) {
  const { can } = useScope();
  const apartmentName = useApartmentLabel(id);
  const saved = useRef<Landlord>(owner);
  return (
    <Drawer
      grouped
      title={owner ? '编辑房东档案' : '新增房东'}
      onBack={back}
      onClose={close}
    >
      <OperatingAction
        id={id}
        title="保存房东"
        disabled={!can(id, 'landlord:manage')}
        done={() => done(saved.current)}
        run={async (f, r) => {
          const data = {
            name: read(f, 'name') || null,
            phone: read(f, 'phone') || null,
            idNumber: read(f, 'idNumber'),
            bankName: read(f, 'bankName'),
            bankAccount: read(f, 'bankAccount'),
            note: read(f, 'note'),
          };
          if (owner) return landlordsControllerUpdate(owner.id, data, r);
          const result = await landlordsControllerCreate(data, r);
          if (!result.data) throw Error('未收到房东信息');
          saved.current = result.data;
        }}
      >
        <strong className="tw:wrap-anywhere">所属公寓 · {apartmentName}</strong>
        <Card stack>
          <h3>基本信息</h3>
          <ContactFields
            required={false}
            label="姓名"
            name={owner?.name}
            phone={owner?.phone}
          />
        </Card>
        <Disclosure card open={!!owner} summary="补充信息（选填）">
          <Grid columns={1}>
            <TextInput
              label="证件号码"
              name="idNumber"
              defaultValue={owner?.idNumber ?? ''}
            />
            <TextInput
              label="开户行"
              name="bankName"
              defaultValue={owner?.bankName ?? ''}
            />
            <TextInput
              label="银行账号"
              name="bankAccount"
              inputMode="numeric"
              defaultValue={owner?.bankAccount ?? ''}
            />
            <TextInput
              multiline
              rows={2}
              label="备注"
              name="note"
              defaultValue={owner?.note ?? ''}
            />
          </Grid>
        </Disclosure>
      </OperatingAction>
    </Drawer>
  );
}
