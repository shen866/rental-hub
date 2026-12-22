import { leaseContractsControllerUpload } from '@rental-hub/api-client';
import { OperationError } from '../../../components/business';
import {
  DrawerFooter,
  Button,
  FormStack,
  TextInput,
} from '../../../components/ui';
import { MAX_FILES } from './contractFilesLimit';
import { useLeaseWrite } from './useLeaseWrite';

/** 上传成功后刷新当前合同，失败保留已选择的文件。 */
export function UploadContract({
  id,
  apartmentId,
  changed,
  close,
}: {
  id: string;
  apartmentId: string;
  changed: () => Promise<void>;
  close: () => void;
}) {
  const write = useLeaseWrite(apartmentId, changed);
  const busy = write.isPending;
  return (
    <>
      <OperationError error={write.error} />
      <FormStack
        onSubmit={(e) => {
          e.preventDefault();
          const file = new FormData(e.currentTarget).get('file') as File;
          if (busy) return;
          write.mutate(
            (req) =>
              leaseContractsControllerUpload(
                id,
                { file },
                { side: 'TENANT' },
                req,
              ),
            { onSuccess: close },
          );
        }}
      >
        <TextInput
          label="添加图片或 PDF"
          aria-label="选择合同文件"
          type="file"
          required
          accept="image/jpeg,image/png,image/webp,application/pdf"
          name="file"
        />
        <small>最多 {MAX_FILES} 份，每份不超过 10 MB</small>
        <DrawerFooter>
          <Button type="submit" disabled={busy}>
            上传附件
          </Button>
        </DrawerFooter>
      </FormStack>
    </>
  );
}
