/** 列表分页默认每页条数（与后端 DEFAULT_PAGE_SIZE 保持一致） */
export const DEFAULT_PAGE_SIZE = 20;

/**
 * 字典接口（*ControllerListOptions）单次拉取条数上限。
 * 字典数据量小，取满后端上限即可，避免下拉选项缺失。
 */
export const DICTIONARY_PAGE_SIZE = 1000;

/**
 * 需要「全量」结果的场景（汇总统计、历史读数基线、批量选择）单次拉取条数上限。
 * 与后端 pageSize 上限一致；语义上表示「按上限取」，不是常规分页。
 */
export const MAX_PAGE_SIZE = 1000;
