import { modelIntent } from './assistant-privacy';
import { OperatingScopeService } from '../operating-scope';
import { hasPermission } from '../identity/permissions.constants';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ImportModelService, ask } from '../ai';
import { businessToday } from '../../common/utils/date.util';
import type { User } from '../identity/entities/user.entity';
import { WorkspaceService } from './workspace.service';
import type { AssistantQuestionDto, AssistantAnswerDto } from './assistant.dto';
import { workspaceCapabilities, workspaceContext } from './assistant-tools';
import { runAgent, type Observation, type Finding } from './assistant-agent';

function display(result: Observation) {
  if (result.status === 'unavailable') return '当前范围无可查看数据';
  if (result.status === 'incomplete') return '读取不完整，未统计';
  if (result.status !== 'ok') return '查询失败，请稍后重试';
  const values = result.metrics.map(
    (m) => m.label + ' ' + m.value + ' ' + m.unit,
  );
  return (
    result.businessDay +
    ' · ' +
    result.covered +
    '/' +
    result.total +
    ' 栋 · ' +
    values.join('，')
  );
}

function prompt(
  question: string,
  catalog: string,
  findings: Finding[],
  previous: string[][],
) {
  const results = Object.fromEntries(
    findings.map((f) => [f.id, { status: f.result.status }]),
  );
  return [
    '你是小栖，公寓经营只读助手。只输出一个 JSON 动作，不执行写入。可用能力：' +
      catalog,
    '单项用 {"tool":"工具ID"}，综合概览用 {"skill":"技能ID"}。不要重复查询。完成或无法支持时用 {"answer":"结束"}，系统根据查询结果生成回答。',
    ...(previous.length
      ? [
          'previous 按时间从早到晚列出本会话此前查询的主题，仅用于理解追问。指代不清时结束，不猜测。历史没有当前事实，必须重新查工具。',
        ]
      : []),
    JSON.stringify({
      question,
      previous: previous.length ? previous : undefined,
      results,
    }),
  ].join('\n');
}

function render({
  findings,
  stop,
}: Awaited<ReturnType<typeof runAgent>>): AssistantAnswerDto {
  if (!findings.length)
    return {
      answer: stop === 'answer' ? '' : '模型暂时无法回答，请稍后重试。',
      sources: [],
    };
  const lines = findings.map((f) => f.name + ' · ' + display(f.result));
  let summary: string | undefined;
  if (stop === 'budget' || stop === 'error' || stop === 'invalid')
    summary = '本轮仅返回已查询的项目。';
  else if (findings.length === 1 && findings[0].result.status === 'ok')
    summary = '已核对' + findings[0].name + '情况';
  return {
    answer: [summary, ...lines].filter(Boolean).join('\n'),
    sources: findings.map((f) => f.name),
    summary,
    cards: findings.map(({ id, name, result }) => ({ id, name, ...result })),
  };
}

@Injectable()
export class AssistantService {
  constructor(
    private models: ImportModelService,
    private workspace: WorkspaceService,
    private operating: OperatingScopeService,
  ) {}

  async run(
    user: User,
    { question, context, session, ...selection }: AssistantQuestionDto,
  ): Promise<AssistantAnswerDto> {
    if (session?.fallback === 'clarify')
      return {
        answer: '请指定当前组合中唯一的公寓，或输入“全部公寓”再查。',
        sources: [],
        local: true,
      };
    const model = await this.models.active('assistant');
    if (!model && !session) return { answer: '', sources: [] };
    const scopeSnapshot = async () => {
      const { scopes, groupVersion } = await this.operating.resolve(
        user,
        selection,
        workspaceCapabilities.permissions,
      );
      if (!scopes.length && (model || !session))
        throw new ForbiddenException('当前范围没有可查询的公寓');
      const version = JSON.stringify([
        groupVersion,
        scopes.map((s) => [
          s.apartmentId,
          s.membershipId,
          s.memberVersion,
          s.accessVersion,
          s.permissions,
        ]),
      ]);
      return { scopes, version };
    };
    const initial = await scopeSnapshot();
    const allowed = (permission: string) =>
      initial.scopes.some((s) => hasPermission(s.permissions, permission));
    // 仅把仍获授权的工具转换成服务端名称，不信任客户端提供的历史内容。
    const previous = (context ?? [])
      .map((turn) =>
        turn.tools.flatMap((id) => {
          const tool = workspaceCapabilities.byTool.get(id);
          return tool && allowed(tool.permission) ? [tool.name] : [];
        }),
      )
      .filter((turn) => turn.length);
    const day = businessToday();
    const verify = async () => {
      if (initial.version !== (await scopeSnapshot()).version)
        throw new ConflictException('公寓范围或权限已变化，请重新提问');
      if (day !== businessToday())
        throw new ConflictException('业务日已变化，请重新提问');
    };
    const intent = modelIntent(
      question,
      initial.scopes.length === 1 ? initial.scopes[0].name : undefined,
    );
    const input =
      intent === '继续上次查询' && !previous.length ? undefined : intent;
    const deadline = Date.now() + (model?.timeoutSeconds ?? 30) * 1000;
    const result =
      model && input
        ? render(
            await runAgent({
              registry: workspaceCapabilities,
              context: workspaceContext(
                this.workspace,
                user,
                selection,
                day,
                deadline,
              ),
              allowed,
              verify,
              deadline,
              maxCalls: model.maxCalls,
              decide: (catalog, findings, remainingMs) =>
                ask(
                  {
                    ...model,
                    timeoutSeconds: Math.ceil(remainingMs / 1000),
                    maxOutputTokens: Math.min(768, model.maxOutputTokens),
                  },
                  prompt(input, catalog, findings, previous),
                ),
            }),
          )
        : { answer: '', sources: [] };
    if (!session || result.answer) return result;
    const tool =
      input && session.fallback
        ? workspaceCapabilities.byTool.get(session.fallback)
        : undefined;
    if (!tool)
      return {
        answer: input
          ? '暂不支持这个问题，可前往业务页面查看。'
          : '本次提问未发送给外部模型。请使用快捷查询或前往业务页面查看。',
        guide: true,
        local: true,
        sources: [],
      };
    const observation = allowed(tool.permission)
      ? await tool.read(
          workspaceContext(this.workspace, user, selection, day, deadline),
        )
      : { status: 'unavailable' as const };
    await verify();
    return {
      ...render({
        findings: [{ id: tool.id, name: tool.name, result: observation }],
        stop: 'answer',
      }),
      local: true,
    };
  }
}
