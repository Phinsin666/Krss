/**
 * ⚠️ 临时桩 —— 仅供 feat/list-translate-picture 分支独立通过 tsc / 测试用。
 *
 * 本文件是「列表标题译文批量翻译」钩子的**最简临时实现**。完整实现由并行子树
 * feat/list-translate-base 提供（签名一致，内部按 `[data-entry-id]` 可见性 + 列表顺序
 * 静默批量翻标题/摘要，落 translation-store 的 list 槽，失败静默、换列表自动取消）。
 *
 * **集成阶段请用 base 版本的完整实现【整文件覆盖】本文件，不要手工合并。**
 * 之所以先放一个桩，是因为图片视图要调用它、而 base 尚未合入本 worktree；不建桩会让
 * `tsc` 报「找不到模块」。桩的行为与完整版保持「同一签名 + 同一 store 槽位」，合并后
 * 消费端（PictureMasonry）无需改动。
 *
 * 桩的行为：挑出「该自动翻、还没标题译文、未手动停用」的条目，按列表顺序取前 N 条，
 * 500ms 防抖后调 `translateArticlesBatch`（只翻标题+摘要），失败静默。
 */

import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { translateArticlesBatch } from "@/services/translation-service";
import { translationActions } from "@/stores/translation-store";
import { resolveEntryAutoTranslate } from "@/lib/auto-translate";
import type { Entry, Feed } from "@/types/api";

interface UseListTitleTranslationsOptions {
  /** 当前列表条目（顺序即翻译优先级） */
  entries: Entry[];
  /** feedId → feed（订阅级 autoTranslate 覆盖） */
  feedsById: Map<string, Feed>;
  /** AI 全局自动翻译开关 */
  autoTranslate: boolean;
  /** 目标语言（= ai.summaryLanguage） */
  targetLanguage: string;
  /** 总开关 */
  enabled: boolean;
  /** 换列表 / 换筛选时变，用来取消上一轮 */
  resetKey: string;
  /** 并发池标识（完整实现据此共享并发池；桩版本不消费，仅保留签名） */
  poolKey: string;
  /** 可见性观察根（完整实现用它做 IntersectionObserver；桩版本不看可见性，仅保留签名） */
  containerRef?: RefObject<HTMLElement | null>;
  /** 单批上限 */
  batchSize?: number;
}

/** 防抖窗口：换筛选 / 翻页时把上一轮还没发出的批次取消，避免连打 */
const DEBOUNCE_MS = 500;
/** 桩版本单批上限（完整实现按可见性动态算；这里退化取前 N 条） */
const DEFAULT_BATCH_SIZE = 20;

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
  // poolKey / containerRef 在完整实现里用于「并发池 / 可见性根」；桩版本不做这两件事，
  // 显式 void 掉以免 noUnusedParameters 报错，同时保留固定签名便于整文件覆盖。
  void poolKey;
  void containerRef;

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !targetLanguage || !autoTranslate) return;

    // 只挑「该自动翻 + 有标题 + 还没标题译文 + 未手动停用」的条目，按列表顺序取前 N 条。
    const articles: Array<{
      id: string;
      title: string;
      summary: string | null;
    }> = [];
    for (const entry of entries) {
      if (articles.length >= batchSize) break;
      const feed = feedsById.get(entry.feedId);
      if (
        !resolveEntryAutoTranslate({
          entry,
          feed,
          aiSettings: { autoTranslate },
        })
      ) {
        continue;
      }
      if (translationActions.isDisabled(entry.id)) continue;
      if (!entry.title?.trim()) continue;
      // 已经有标题译文 ⇒ 不重复翻（完整实现同样只补不覆盖）
      if (translationActions.get(entry.id, targetLanguage, false)?.title) {
        continue;
      }
      articles.push({
        id: entry.id,
        title: entry.title,
        summary: null,
      });
    }
    if (articles.length === 0) return;

    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      // 静默：失败不打扰用户（与完整实现一致，异常直接吞掉）
      void translateArticlesBatch(articles, targetLanguage).catch(() => {});
    }, DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // resetKey 参与依赖：换列表时重跑 effect ⇒ 清掉上一轮未发的防抖。
  }, [
    entries,
    feedsById,
    autoTranslate,
    targetLanguage,
    enabled,
    resetKey,
    batchSize,
  ]);
}
