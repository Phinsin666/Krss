/**
 * 本文件是 feat/list-translate-video 的**临时桩**。
 *
 * 真正的实现由 feat/list-translate-base 提供（按 `[data-entry-id]` 可见性 + 顺序，
 * 用带 `poolKey` 的并发池静默批量翻「标题 + 摘要」，落 store 的 list 槽）。
 * 本 worktree 只做视频列表/详情两处接入，不重复实现那套调度；为了让 `tsc` 与
 * `vitest` 能跑通，这里放一个签名一致的**最简版**：取前 20 条 + 500ms 防抖 +
 * 调 `translateArticlesBatch(items, targetLanguage)`。
 *
 * **集成时整文件用 base 版本覆盖**（不要保留本文件的任何实现细节，只保留调用点）。
 *
 * 桩的已知差距（合并后自然消失，不要在本文件里补）：
 * - 不看可见性、不按滚动顺序：只翻列表前 N 条（`batchSize`），后面的等翻页/重排；
 * - 没有并发池：`poolKey` 只参与依赖比较，不参与调度；
 * - 没有「翻好一条就补下一条」的回收：一次只发一批。
 */

import { useEffect, useMemo, useRef } from "react";
import type { RefObject } from "react";
import { resolveEntryAutoTranslate } from "@/lib/auto-translate";
import { translateArticlesBatch } from "@/services/translation-service";
import { translationActions } from "@/stores/translation-store";
import type { Entry, Feed } from "@/types/api";

/** 防抖窗口：列表刚挂载/刚换筛选时 entries 会连跳几次，攒一下再发 */
const DEBOUNCE_MS = 500;
/** 桩的单批上限：一屏视频卡片大概就是这个量级，先看到的先出译文 */
const DEFAULT_BATCH_SIZE = 20;

export interface UseListTitleTranslationsOptions {
  /** 当前列表的条目（顺序即优先级） */
  entries: Entry[];
  /** feedId → feed（订阅级 autoTranslate 覆盖） */
  feedsById: Map<string, Feed>;
  /** 全局 autoTranslate（AI 设置） */
  autoTranslate: boolean;
  /** 目标语言（= ai.summary_language） */
  targetLanguage: string;
  /** 总开关：关掉就完全不发请求 */
  enabled: boolean;
  /** 换列表 / 换筛选 / 换视图时变，用来把上一轮作废 */
  resetKey: string;
  /** 并发池标识（多列表并存时互不打断）；桩里只作依赖，不参与调度 */
  poolKey: string;
  /** 列表滚动容器（用于算可见性）；桩里未使用 */
  containerRef?: RefObject<HTMLElement | null>;
  /** 单批条数上限 */
  batchSize?: number;
}

/**
 * 列表标题翻译的**桩**实现：只保证「有译文能进 store」这一条链路成立。
 *
 * 为什么不在这里读 store 判断「已有译文」就跳过：批量接口本身会做 single-flight 与缓存命中，
 * 重复发一次的代价是一次毫秒级往返，比在桩里维护一套账本更不容易出错。
 */
export function useListTitleTranslations({
  entries,
  feedsById,
  autoTranslate,
  targetLanguage,
  enabled,
  resetKey,
  poolKey,
  containerRef,
  batchSize = DEFAULT_BATCH_SIZE,
}: UseListTitleTranslationsOptions): void {
  /** 本轮（同一 resetKey + 同一语言）已经发过的条目：滚出滚回不重复发 */
  const sentRef = useRef<Set<string>>(new Set());
  /** 轮次号：换筛选/换语言后自增，旧一轮的定时回调据此自我作废 */
  const generationRef = useRef(0);

  // entries 每次 `flattenUniqueEntries` 都可能是新数组，直接当依赖会每帧重排防抖；
  // 用 id 串当依赖，内容真变了（翻页/刷新）才会重新计时。
  const entriesKey = useMemo(
    () => entries.map((entry) => entry.id).join(","),
    [entries],
  );

  useEffect(() => {
    sentRef.current = new Set();
    generationRef.current += 1;
  }, [resetKey, targetLanguage]);

  useEffect(() => {
    if (!enabled) return;
    if (!entriesKey) return;
    const generation = generationRef.current;
    const timer = window.setTimeout(() => {
      // 防抖窗口内换过筛选/语言 ⇒ 这一轮已经过期，直接丢掉
      if (generation !== generationRef.current) return;
      const items: Array<{ id: string; title: string; summary: string | null }> =
        [];
      for (const entry of entries) {
        if (items.length >= batchSize) break;
        if (sentRef.current.has(entry.id)) continue;
        // 与卡片「读数门」共用同一个解析器（条目级 > 订阅级 > 全局），
        // 避免出现「列表翻了却不显示 / 显示了却没人翻」的错位
        if (
          !resolveEntryAutoTranslate({
            entry,
            feed: feedsById.get(entry.feedId),
            aiSettings: { autoTranslate },
          })
        ) {
          continue;
        }
        // 用户在这一条上手动关掉翻译（正文页那颗开关）⇒ 列表也不翻
        if (translationActions.isDisabled(entry.id)) continue;
        const title = entry.title?.trim();
        if (!title) continue;
        // 已有译文（正文页流式写的 / 上一轮收回来的）就不必再发
        if (translationActions.get(entry.id, targetLanguage)?.title) continue;
        // 视频卡片只显示标题，摘要不显示 ⇒ 不把正文塞进批量请求（省 token）
        items.push({ id: entry.id, title, summary: null });
      }
      if (items.length === 0) return;
      for (const item of items) sentRef.current.add(item.id);
      // 全程静默：列表翻译失败不弹 toast（打开路径的提示原样保留）
      void translateArticlesBatch(items, targetLanguage).catch(() => undefined);
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    enabled,
    entriesKey,
    entries,
    feedsById,
    autoTranslate,
    targetLanguage,
    batchSize,
    // 桩未使用这两个：放进依赖只是为了签名对齐时不留未使用变量
    poolKey,
    containerRef,
  ]);
}
