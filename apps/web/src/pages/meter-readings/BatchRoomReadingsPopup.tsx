import {
  DownlandOutline,
  UploadOutline,
  RedoOutline,
  SearchOutline,
  CheckOutline,
} from 'antd-mobile-icons';
import { TextArea, Button, Popup, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import {
  getMeterReadingsControllerListTasksQueryKey,
  useMeterReadingsControllerListTasks,
  useMeterReadingsControllerRecordBatch,
} from '@rental-hub/api-client';
import usePopupVisible from '../../hooks/usePopupVisible';
import type { PopupTransition } from '../../hooks/usePopupTarget';
import SheetFormLayout from '../../components/SheetFormLayout/SheetFormLayout';
import { getErrorMessage } from '../../lib/format';
import {
  downloadReadingTemplate,
  IMPORT_COLUMNS,
  matchReadingImport,
} from './reading-import';

const MAX_IMPORT_FILE_BYTES = 1024 * 1024;

/** 导入固定格式记录，自动匹配任务，预览确认后逐项保存。 */
export default function BatchRoomReadingsPopup({
  transition,
  onClose,
}: {
  transition: PopupTransition;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const popupVisible = usePopupVisible(transition.visible);
  const fileInput = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof matchReadingImport>>(
    [],
  );
  const [results, setResults] = useState<
    Record<string, { success: boolean; error?: string }>
  >({});
  const [readingFile, setReadingFile] = useState(false);
  const tasks = useMeterReadingsControllerListTasks({
    upcomingDays: 60,
    pageSize: 1000,
  });
  const mutation = useMeterReadingsControllerRecordBatch({
    mutation: {
      onSuccess: async (response, variables) => {
        const updates = Object.fromEntries(
          response.data.map((result, index) => {
            const reading = variables.data.readings[index];
            return [`${reading.leaseId}:${reading.month}`, result];
          }),
        );
        setResults((current) => ({ ...current, ...updates }));
        await queryClient.invalidateQueries({
          queryKey: getMeterReadingsControllerListTasksQueryKey(),
          refetchType: 'none',
        });
        if (response.data.every((result) => result.success)) {
          Toast.show({
            icon: 'success',
            content: `已录入 ${response.data.length} 条读数`,
          });
          onClose();
        } else
          Toast.show({
            content: '部分记录未保存，请查看失败原因；已成功记录不会重复提交',
          });
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const busy = mutation.isPending || readingFile;
  const close = () => {
    if (!busy) onClose();
  };
  const changeSource = (value: string) => {
    setSource(value);
    setPreview([]);
  };
  const parse = () => {
    try {
      setPreview(matchReadingImport(source, tasks.data?.data.items ?? []));
    } catch (error) {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    }
  };
  /** 读取用户选取的 UTF-8 CSV 或 TSV 文件，失败时保留原输入。 */
  const importFile = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      Toast.show({ content: '文件不能超过 1 MB' });
      return;
    }
    setReadingFile(true);
    try {
      changeSource(await file.text());
    } catch (error) {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    } finally {
      setReadingFile(false);
    }
  };
  const pendingRows = preview.filter(
    (row) => row.task && !row.error && !results[row.task.taskId]?.success,
  );
  const errorCount = preview.filter((row) => row.error).length;
  /** 只提交预览中通过校验且尚未保存成功的任务。 */
  const submit = () => {
    if (busy || errorCount || !pendingRows.length) return;
    mutation.mutate({
      data: {
        readings: pendingRows.flatMap((row) =>
          row.task
            ? [
                {
                  roomId: row.task.roomId,
                  leaseId: row.task.leaseId,
                  month: row.task.month,
                  waterValue: row.waterValue,
                  powerValue: row.powerValue,
                },
              ]
            : [],
        ),
      },
    });
  };
  return (
    <Popup
      visible={popupVisible}
      afterClose={transition.afterClose}
      onClose={close}
      onMaskClick={close}
      bodyClassName="bottom-sheet scope-popup-bottom-sheet-body-list [--sheet-height:75dvh]"
      destroyOnClose
    >
      <SheetFormLayout
        title="导入抄表记录"
        onClose={!busy ? close : undefined}
        action={
          preview.length > 0 && (
            <Button
              size="small"
              color="primary"
              loading={mutation.isPending}
              disabled={busy || errorCount > 0 || !pendingRows.length}
              onClick={submit}
            >
              <CheckOutline aria-hidden="true" />
              确认导入 {pendingRows.length} 条读数
            </Button>
          )
        }
      >
        <p className="text-muted text-ui-secondary leading-ui-body [margin:-4px_0_var(--space-16)]">
          上传 UTF-8 CSV / TSV
          文件，或粘贴表格内容。按公寓、房间、月份自动匹配已到期及未来 60
          天的分表任务，一次最多 100 条。
        </p>
        <div className="flex flex-wrap items-center gap-2 py-4 px-0 [border-top:1px_solid_var(--line)] [&_h3]:mb-3">
          <Button size="small" onClick={downloadReadingTemplate}>
            <DownlandOutline aria-hidden="true" />
            下载模板
          </Button>
          <Button
            size="small"
            disabled={busy}
            loading={readingFile}
            onClick={() => fileInput.current?.click()}
          >
            <UploadOutline aria-hidden="true" />
            选择文件
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,.tsv,text/csv,text/tab-separated-values"
            hidden
            onChange={(event) => {
              void importFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
        <p className="text-muted text-ui-meta leading-ui-body mt-1">
          固定表头：{IMPORT_COLUMNS.join('、')}。房间号需保留前导零。
        </p>
        <TextArea
          className="field-textarea"
          aria-label="抄表导入内容"
          placeholder="粘贴含表头的记录，列之间用逗号或制表符分隔"
          value={source}
          onChange={changeSource}
          disabled={busy}
          rows={7}
        />
        {tasks.error && (
          <div className="py-4 px-0 [border-top:1px_solid_var(--line)] [&_h3]:mb-3">
            <p role="alert">任务加载失败，请重试</p>
            <Button size="small" onClick={() => void tasks.refetch()}>
              <RedoOutline aria-hidden="true" />
              重新加载
            </Button>
          </div>
        )}
        <Button
          size="middle"
          block
          disabled={
            busy || !source.trim() || tasks.isFetching || Boolean(tasks.error)
          }
          onClick={parse}
        >
          <SearchOutline aria-hidden="true" />
          解析并匹配任务
        </Button>
        {preview.length > 0 && (
          <>
            <p role="status">
              共 {preview.length} 条，可提交 {pendingRows.length}
              条，格式或匹配异常 {errorCount} 条
            </p>
            <div className="flex flex-col gap-0 py-4 px-0 [border-top:1px_solid_var(--line)] [&_h3]:mb-3">
              {preview.map((row) => {
                const result = row.task ? results[row.task.taskId] : undefined;
                return (
                  <div
                    className="min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0"
                    key={row.line}
                  >
                    <strong>
                      第 {row.line} 行 · {row.label}
                    </strong>
                    <span className="text-muted text-ui-meta leading-ui-body mt-1">
                      水表 {row.waterValue} · 电表 {row.powerValue}
                    </span>
                    <span className="text-muted text-ui-meta leading-ui-body mt-1">
                      {row.error ??
                        (result
                          ? result.success
                            ? '录入成功'
                            : `录入失败：${result.error ?? '请重试'}`
                          : '已匹配，待提交')}
                    </span>
                  </div>
                );
              })}
            </div>
            {errorCount > 0 && (
              <p role="alert">请修正异常记录后重新解析，再提交。</p>
            )}
          </>
        )}
      </SheetFormLayout>
    </Popup>
  );
}
