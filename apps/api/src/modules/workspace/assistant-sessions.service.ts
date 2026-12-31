import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { historyQuestion, safeTitle } from './assistant-privacy';
import { createHash, createHmac } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import type { User } from '../identity/entities/user.entity';
import {
  OperatingScopeService,
  type ScopeSelectionDto,
} from '../operating-scope';
import type {
  AssistantHistoryDto,
  AssistantHistoryQueryDto,
  DeleteAssistantSessionDto,
  RenameAssistantSessionDto,
  AssistantQuestionDto,
  AssistantAnswerDto,
  AssistantSessionDto,
  AssistantSessionInputDto,
  AssistantTurnDto,
} from './assistant.dto';
import { AssistantService } from './assistant.service';
import { workspaceCapabilities } from './assistant-tools';

const missing = () => new NotFoundException('会话不存在或当前范围不可用');
const changed = () => new ConflictException('会话已更新，请刷新后重试');

@Injectable()
export class AssistantSessionsService {
  constructor(
    private db: DataSource,
    private config: ConfigService,
    private operating: OperatingScopeService,
    private assistant: AssistantService,
  ) {}

  /** 绑定组合内的实际成员和可见权限。登录凭证轮换和本轮单栋筛选不改变会话归属。 */
  private async partition(user: User, { type, id }: ScopeSelectionDto) {
    const { scopes } = await this.operating.resolve(
      user,
      { type, id },
      workspaceCapabilities.permissions,
    );
    const members = scopes
      .map((s) => [s.apartmentId, s.membershipId, ...s.permissions.toSorted()])
      .sort(([a], [b]) => a.localeCompare(b));
    return createHash('sha256')
      .update(JSON.stringify([type, id?.toLowerCase(), members]))
      .digest('hex');
  }

  async history(
    user: User,
    input: AssistantHistoryQueryDto,
  ): Promise<AssistantHistoryDto> {
    const key = await this.partition(user, input);
    const result = await this.db.transaction('REPEATABLE READ', async (m) => {
      const sessions = await m.query<AssistantSessionDto[]>(
        `
        SELECT id,title,revision,updated_at AS "updatedAt" FROM assistant_sessions
        WHERE account_id=$1 AND scope_key=$2 ORDER BY updated_at DESC,id`,
        [user.id, key],
      );
      const active = input.sessionId ?? sessions[0]?.id;
      if (!active) return { sessions, turns: [] };
      if (!sessions.some((s) => s.id === active)) throw missing();
      const turns = await m.query<AssistantTurnDto[]>(
        `
        SELECT ordinal,question AS input,apartment_id AS "apartmentId",created_at AS "createdAt",answer AS reply
        FROM assistant_turns WHERE account_id=$1 AND session_id=$2 ORDER BY ordinal`,
        [user.id, active],
      );
      return { sessions, active, turns };
    });
    if (key !== (await this.partition(user, input))) throw changed();
    return result;
  }

  rename(user: User, input: RenameAssistantSessionDto) {
    return this.editSession(user, input, async (m) => {
      if (!safeTitle(input.title))
        throw new BadRequestException(
          '请使用业务主题命名，例如“今日空房”或“待收跟进”，请勿填写个人信息',
        );
      await m.query(
        'UPDATE assistant_sessions SET title=$3 WHERE account_id=$1 AND id=$2',
        [user.id, input.sessionId, input.title],
      );
    });
  }

  remove(user: User, input: DeleteAssistantSessionDto) {
    return this.editSession(user, input, async (m) => {
      await m.query(
        'DELETE FROM assistant_sessions WHERE account_id=$1 AND id=$2',
        [user.id, input.sessionId],
      );
    });
  }

  /** 与追加问答共用行锁，只允许操作用户确认时看到的标题和轮数。 */
  private async editSession(
    user: User,
    input: DeleteAssistantSessionDto,
    write: (m: EntityManager) => Promise<void>,
  ) {
    const key = await this.partition(user, input);
    await this.db.transaction(async (m) => {
      const [row] = await m.query<
        Pick<AssistantSessionDto, 'revision' | 'title'>[]
      >(
        'SELECT revision,title FROM assistant_sessions WHERE account_id=$1 AND id=$2 AND scope_key=$3 FOR UPDATE',
        [user.id, input.sessionId, key],
      );
      if (!row) throw missing();
      if (row.title !== input.expectedTitle || row.revision !== input.revision)
        throw changed();
      await write(m);
    });
  }

  /** 同一请求重试直接复用已提交回答。不同请求须从客户端看到的版本继续。 */
  private async check(
    m: EntityManager,
    userId: string,
    key: string,
    session: AssistantSessionInputDto,
    digest: string,
    lock = false,
  ) {
    const [row] = await m.query<{ revision: number }[]>(
      `
      SELECT revision FROM assistant_sessions WHERE account_id=$1 AND id=$2 AND scope_key=$3
      ${lock ? 'FOR UPDATE' : ''}`,
      [userId, session.id, key],
    );
    if (!row) {
      if (lock || session.revision !== 0) throw missing();
      return;
    }
    if (row.revision === session.revision) return;
    const [prior] = await m.query<{ answer: AssistantAnswerDto }[]>(
      `
      SELECT answer FROM assistant_turns WHERE account_id=$1 AND session_id=$2 AND request_id=$3 AND ordinal=$4
      AND request_digest=$5`,
      [userId, session.id, session.requestId, session.revision + 1, digest],
    );
    if (!prior) throw changed();
    return prior.answer;
  }

  async ask(
    user: User,
    input: AssistantQuestionDto,
    session: AssistantSessionInputDto,
  ) {
    if (input.apartmentIds && input.apartmentIds.length !== 1)
      throw new BadRequestException('会话只支持单栋或整个组合');
    const key = await this.partition(user, input);
    // 绑定请求和业务参数，避免不同原文脱敏为同一主题后误用旧回答。
    const digest = createHmac(
      'sha256',
      this.config.getOrThrow<string>('app.jwtSecret'),
    )
      .update(
        JSON.stringify([
          'assistant-turn-v1',
          user.id,
          session.id,
          session.requestId,
          input.question,
          input.apartmentIds?.[0]?.toLowerCase(),
          session.fallback,
        ]),
      )
      .digest('hex');
    const saved = await this.check(
      this.db.manager,
      user.id,
      key,
      session,
      digest,
    );
    if (saved) return saved;
    // 模型调用不占用数据库事务。上下文只取本会话已完成的工具，不取问题原文和历史金额。
    const recent = session.revision
      ? await this.db.query<{ tools: string[] }[]>(
          `
      SELECT ARRAY(SELECT card->>'id' FROM jsonb_array_elements(answer->'cards') card WHERE card->>'status'='ok') AS tools
      FROM assistant_turns WHERE account_id=$1 AND session_id=$2 AND ordinal<=$3
        AND answer->'cards' @> '[{"status":"ok"}]'::jsonb
      ORDER BY ordinal DESC LIMIT 5`,
          [user.id, session.id, session.revision],
        )
      : [];
    const answer = await this.assistant.run(user, {
      ...input,
      context: recent.reverse(),
    });
    if (key !== (await this.partition(user, input))) throw changed();
    const question = historyQuestion(input.question, answer.sources);
    return this.db.transaction(async (m) => {
      if (!session.revision)
        await m.query(
          `
        INSERT INTO assistant_sessions(account_id,id,scope_key,title) VALUES($1,$2,$3,$4)
        ON CONFLICT DO NOTHING`,
          [user.id, session.id, key, question],
        );
      const replay = await this.check(m, user.id, key, session, digest, true);
      if (replay) return replay;
      const inserted = await m.query<{ ordinal: number }[]>(
        `
        INSERT INTO assistant_turns(account_id,session_id,ordinal,request_id,question,apartment_id,answer,request_digest)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING ordinal`,
        [
          user.id,
          session.id,
          session.revision + 1,
          session.requestId,
          question,
          input.apartmentIds?.[0] ?? null,
          JSON.stringify(answer),
          digest,
        ],
      );
      if (!inserted.length) throw changed();
      await m.query(
        'UPDATE assistant_sessions SET revision=revision+1,updated_at=clock_timestamp() WHERE account_id=$1 AND id=$2',
        [user.id, session.id],
      );
      return answer;
    });
  }
}
