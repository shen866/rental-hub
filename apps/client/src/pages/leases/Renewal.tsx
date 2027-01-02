import {
  ApiError,
  leasesControllerPreviewRenewal,
  leasesControllerRenew,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import {
  DrawerFooter,
  Button,
  DateField,
  FormItem,
  FormStack,
  Info,
  Note,
  TextInput,
  useDrawerBusy,
  useSuccess,
  LoadingState,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { read } from '@rental-hub/frontend/read';
import { useRead } from '../../auth/useRead';

/** 原合同只续期，核对过的退房预约随续约一起取消。 */
export default function Renewal({
  lease,
  apartmentId,
  done,
  edit,
}: {
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  done: () => void;
  edit: () => void;
}) {
  const { scope } = useScope();
  const client = useQueryClient();
  const { id } = lease;
  const preview = useRead(
    apartmentId,
    ['renewal', id, lease.endDate, lease.checkoutPlan?.terminateDate],
    (request) => leasesControllerPreviewRenewal(id, request),
  );
  const terms = preview.data;
  const success = useSuccess();
  const renew = useMutation({
    mutationFn: async (form: FormData) => {
      const input = {
        endDate: read(form, 'end'),
        renewalNote: read(form, 'note') || undefined,
        expectedEndDate: terms.currentEndDate,
        expectedMonthlyRent: terms.monthlyRent,
        cancelCheckoutDate: terms.checkoutDate,
      };
      await leasesControllerRenew(
        id,
        input,
        (await scope.enter(apartmentId)).request,
      );
      return input;
    },

    onSuccess: (input) => {
      success('续租完成 · 已续至 ' + input.endDate);
      done();
      void client.invalidateQueries({ queryKey: scope.queryKey });
    },
  });
  useDrawerBusy(renew.isPending);
  if (preview.error)
    return (
      <Notice
        message={
          preview.error instanceof ApiError && preview.error.status === 400
            ? preview.error.message
            : undefined
        }
        error={preview.error}
        busy={preview.isFetching}
        retry={() => void preview.refetch()}
      />
    );
  if (!terms) return <LoadingState>正在核对续租条款…</LoadingState>;

  return (
    <FormStack
      onChangeCapture={edit}
      onSubmit={(event) => {
        event.preventDefault();
        if (!preview.isFetching && !renew.isPending)
          renew.mutate(new FormData(event.currentTarget));
      }}
    >
      <Info label="原到期日">{terms.currentEndDate}</Info>
      <Info label="续租月租">{money(terms.monthlyRent)}</Info>
      <small>
        沿用原合同的租金、押金和费用约定。需要改价时，请另办合同变更。
      </small>
      <FormItem label="续租至">
        <DateField
          key={terms.currentEndDate}
          label="续租至"
          name="end"
          onChange={edit}

          min={terms.minimumEndDate}
          max={terms.maximumEndDate}
          defaultValue={terms.suggestedEndDate}
          required
        />
        <small>最晚可续至 {terms.maximumEndDate}</small>
      </FormItem>
      <TextInput
        multiline
        label="续租备注（选填）"
        name="note"
        rows={2}
        maxLength={300}
      />
      {terms.checkoutDate && (
        <Note>确认续租后将取消 {terms.checkoutDate} 的退房预约。</Note>
      )}
      <OperationError error={renew.error} />
      <DrawerFooter>
        <Button type="submit" disabled={renew.isPending || preview.isFetching}>
          {renew.isPending ? '正在续租…' : '确认续租'}
        </Button>
      </DrawerFooter>
    </FormStack>
  );
}
