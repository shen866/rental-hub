import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import { Public } from '../common/decorators/public.decorator';

/**
 * 健康检查结果。
 *
 * status 为 'ok' 之外的值时 HTTP 状态码非 2xx，供容器 healthcheck
 * 与部署流水线探活判定。
 */
export interface HealthStatus {
  /** 检查结果：ok 正常 / error 异常 */
  status: 'ok' | 'error';
  /** 进程已运行秒数 */
  uptime: number;
  /** 应用版本（构建时由 APP_VERSION 注入，缺省 unknown） */
  version: string;
  /** 构建对应的 git commit（构建时由 GIT_SHA 注入，缺省 unknown） */
  commit: string;
  /** 响应生成时间（ISO 8601） */
  timestamp: string;
}

/** 进程启动时刻，用于计算 uptime（模块加载即开始计时） */
const STARTED_AT = Date.now();

/**
 * 组装健康检查结果，补齐进程维度信息。
 *
 * 存活与就绪探针共用，仅 status 不同，避免两处重复拼装字段。
 */
function buildHealth(status: HealthStatus['status']): HealthStatus {
  return {
    status,
    uptime: Math.floor((Date.now() - STARTED_AT) / 1000),
    version: process.env.APP_VERSION ?? 'unknown',
    commit: process.env.GIT_SHA ?? 'unknown',
    timestamp: new Date().toISOString(),
  };
}

/**
 * 基础设施健康检查（ADR-003：挂在 /api 下，不带版本号前缀）。
 *
 * - `GET /api/health`：存活探针，仅校验进程本身，不访问外部资源
 * - `GET /api/health/ready`：就绪探针，额外校验数据库连通性
 *
 * 两个端点均由 app.setup.ts 从 `api/v1` 全局前缀中排除；@Public() 跳过全局
 * JWT 守卫（探活请求不携带令牌），@SkipThrottle() 跳过全局限流，
 * 以便容器 healthcheck 高频调用。
 */
@Controller('api/health')
@Public()
@SkipThrottle()
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * 存活探针：进程能响应即视为存活。
   *
   * 不查库，避免数据库抖动导致容器被误重启。
   */
  @Get()
  liveness(): HealthStatus {
    return buildHealth('ok');
  }

  /**
   * 就绪探针：数据库连通时才视为可对外服务。
   *
   * 部署流水线在滚动更新后调用此端点确认新版本可用，
   * 数据库不可用返回 503，触发自动回滚。
   */
  @Get('ready')
  async readiness(): Promise<HealthStatus> {
    if (!(await this.isDatabaseReachable())) {
      throw new ServiceUnavailableException('数据库连接不可用，服务未就绪');
    }
    return buildHealth('ok');
  }

  /**
   * 探测数据库连通性：执行最轻量的 SELECT 1。
   *
   * 任何异常（连接失败、超时、查询报错）统一收敛为 false，
   * 不让探针本身抛出未处理异常导致进程退出。
   */
  private async isDatabaseReachable(): Promise<boolean> {
    try {
      await this.dataSource.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }
}
