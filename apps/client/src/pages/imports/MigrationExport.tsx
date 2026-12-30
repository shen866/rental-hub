import {
  getMigrationImportsControllerExportSystemDataUrl,
  readAuthenticatedFile,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { Button, Disclosure, TextInput, FormStack } from '../../components/ui';
import { Notice } from '../../components/business';
import { saveFile } from './migrationUtils';

/** 每栋单独鉴权。全部成功后才提供整包，避免部分文件被当作完整备份。 */
export function MigrationExport() {
  const { scope, can, label } = useScope();
  const choices = scope.apartments.filter((a) =>
    can(a.apartmentId, 'data:export'),
  );
  const task = useMutation({
    mutationFn: async (ids: string[]) => {
      if (!ids.length) throw Error('请选择要导出的公寓');
      const { zipSync, unzipSync } = await import('fflate');
      const files: Record<string, Uint8Array> = {};
      for (const [index, id] of ids.entries()) {
        const { request } = await scope.enter(id);
        const bytes = await readAuthenticatedFile(
          getMigrationImportsControllerExportSystemDataUrl(),
          (b) => b.arrayBuffer(),
          undefined,
          request,
        );
        const entries = Object.entries(unzipSync(new Uint8Array(bytes)));
        if (entries.length !== 1)
          throw Error(label(id) + ' 没有可导出的在管合同，请核对后重试');
        const [name, data] = entries[0];
        files[index + 1 + '-' + name.replace(/^\d+-/, '')] = data;
      }
      saveFile(
        new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
          type: 'application/zip',
        }),
        '按栋迁出.zip',
      );
    },
  });
  if (!choices.length) return null;
  return (
    <Disclosure card summary="按栋迁出">
      <FormStack
        onSubmit={(e) => {
          e.preventDefault();
          task.mutate(new FormData(e.currentTarget).getAll('apt').map(String));
        }}
      >
        {choices.map((a) => (
          <TextInput
            key={a.apartmentId}
            type="checkbox"
            name="apt"
            value={a.apartmentId}
            disabled={task.isPending}
            label={label(a.apartmentId)}
          />
        ))}
        <Button type="submit" disabled={task.isPending}>
          下载迁出压缩包
        </Button>
        {task.isError && <Notice error={task.error} />}
      </FormStack>
    </Disclosure>
  );
}
