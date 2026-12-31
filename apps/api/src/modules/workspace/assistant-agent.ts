import { z } from 'zod';
import type { OperatingPermission } from '../operating-scope';

export type Observation =
  | {
      status: 'ok';
      businessDay: string;
      covered: number;
      total: number;
      metrics: { label: string; value: number; unit: string }[];
    }
  | { status: 'unavailable' | 'incomplete' | 'failed' };

type Tool<C> = {
  id: string;
  name: string;
  usage: string;
  permission: OperatingPermission;
  read: (context: C) => Promise<Observation>;
};
type Skill = { id: string; name: string; usage: string; steps: string[] };

export function registerCapabilities<C>(tools: Tool<C>[], skills: Skill[]) {
  const byTool = new Map(tools.map((t) => [t.id, t]));
  const bySkill = new Map(skills.map((s) => [s.id, s]));
  const entries = [...tools, ...skills];
  if (
    new Set(entries.map((t) => t.id)).size !== entries.length ||
    entries.some((t) => !t.id.trim())
  )
    throw new Error('助手能力标识为空或重复');
  for (const { id, steps } of skills) {
    if (
      !steps.length ||
      new Set(steps).size !== steps.length ||
      steps.some((t) => !byTool.has(t))
    )
      throw new Error('助手技能步骤无效：' + id);
  }
  return {
    byTool,
    bySkill,
    permissions: [...new Set(tools.map((t) => t.permission))],
  };
}

type Registry<C> = ReturnType<typeof registerCapabilities<C>>;
export type Finding = { id: string; name: string; result: Observation };
type Run<C> = {
  registry: Registry<C>;
  context: C;
  allowed: (permission: OperatingPermission) => boolean;
  verify: () => Promise<void>;
  deadline: number;
  maxCalls: number;
  decide: (
    catalog: string,
    findings: Finding[],
    remainingMs: number,
  ) => Promise<unknown>;
};

const action = z.union([
  z.strictObject({ tool: z.string() }),
  z.strictObject({ skill: z.string() }),
  z.strictObject({ answer: z.string().trim().min(1).max(800) }),
]);

/** 超时只停止等待。已启动的数据库查询可能仍在运行，分页读取也必须检查截止时间。 */
const expired = Symbol('expired');
async function withinBudget<T>(deadline: number, work: () => Promise<T>) {
  const ms = deadline - Date.now();
  if (ms <= 0) return expired;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof expired>((resolve) => {
    timer = setTimeout(() => resolve(expired), ms);
  });
  try {
    const value = await Promise.race([work(), timeout]);
    return Date.now() >= deadline ? expired : value;
  } finally {
    clearTimeout(timer);
  }
}

/** 每轮只允许无参数的登记动作。技能复用已读结果，授权异常直接向上传递。 */
export async function runAgent<C>({
  registry,
  context,
  allowed,
  verify,
  deadline,
  maxCalls,
  decide,
}: Run<C>) {
  const tools = new Map(
    [...registry.byTool].filter(([, t]) => allowed(t.permission)),
  );
  const skills = new Map(
    [...registry.bySkill].filter(([, s]) =>
      s.steps.some((id) => tools.has(id)),
    ),
  );
  const describe = ({ id, name, usage }: Tool<C> | Skill) => ({
    id,
    name,
    usage,
  });
  const catalog = JSON.stringify({
    tools: [...tools.values()].map(describe),
    skills: [...skills.values()].map(describe),
  });
  const seen = new Map<string, Finding>();
  let order: string[] = [];
  const findings = () => order.flatMap((id) => seen.get(id) ?? []);
  let stop: 'answer' | 'invalid' | 'error' | 'repeat' | 'budget' = 'budget';
  for (let call = 0; call < maxCalls; call++) {
    if (seen.size) await verify();
    if (Date.now() >= deadline) break;
    let next: z.infer<typeof action>;
    try {
      const raw = await withinBudget(deadline, () =>
        decide(catalog, findings(), deadline - Date.now()),
      );
      if (raw === expired) break;
      const parsed = action.safeParse(raw);
      if (!parsed.success) {
        stop = 'invalid';
        break;
      }
      next = parsed.data;
    } catch {
      stop = 'error';
      break;
    }
    if ('answer' in next) {
      stop = 'answer';
      break;
    }
    const steps =
      'skill' in next
        ? skills.get(next.skill)?.steps
        : tools.has(next.tool)
          ? [next.tool]
          : undefined;
    if (!steps) {
      stop = 'invalid';
      break;
    }
    if (!steps.some((id) => !seen.has(id))) {
      stop = 'repeat';
      break;
    }
    order = [...order.filter((id) => !steps.includes(id)), ...steps];
    for (const id of steps) {
      if (seen.has(id)) continue;
      const tool = registry.byTool.get(id)!;
      const result = tools.has(id)
        ? await withinBudget(deadline, () => tool.read(context))
        : { status: 'unavailable' as const };
      if (result === expired) break;
      seen.set(id, { id, name: tool.name, result });
    }
    if (Date.now() >= deadline) break;
  }
  if (seen.size) await verify();
  return { findings: findings(), stop };
}
