import { createContext } from 'react';

/** 最近一层全屏页面的操作区。弹层隔离此上下文，使提交始终属于当前任务。 */
export const PageFooterContext = createContext<HTMLDivElement | null>(null);
export const FormOwnerContext = createContext<string | undefined>(undefined);

/** 当前表单是否位于统一任务容器。 */
export const TaskFormContext = createContext(false);
