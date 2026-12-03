import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entry, Feed } from "@/types/api";

/**
 * **临时桩**的单测（`useListTitleTranslations.ts` 文件头写明：集成时整文件用
 * feat/list-translate-base 的版本覆盖）。文件名带 `.stub.` 后缀，避免与 base 分支
 * 的同名测试在合并时冲突；本文件随桩一起删。
 *
 * 只验证桩的三条承诺：防抖、批量上限、按 autoTranslate 门过滤。
 */

const batch = vi.hoisted(() =>
  vi.fn(
    async (
      _items: Array<{ id: string; title: string; summary: string | null }>,
      _targetLanguage: string,
    ) => undefined,
  ),
);

vi.mock("@/services/translation-service", () => ({
  translateArticlesBatch: batch,
}));

import { useListTitleTranslations } from "./useListTitleTranslations";
import { useTranslationStore } from "@/stores/translation-store";

function makeEntry(id: string, overrides: Partial<Entry> = {}): Entry {
  return {
    id,
    feedId: "10",
    title: `标题 ${id}`,
    content: "",
    read: false,
    starred: false,
    muted: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  } as Entry;
}

const feedsById = new Map<string, Feed>([
  ["10", { id: "10", title: "频道", type: "video" } as unknown as Feed],
]);

function renderStub(entries: Entry[], overrides: Partial<Parameters<typeof useListTitleTranslations>[0]> = {}) {
  return renderHook(() =>
    useListTitleTranslations({
      entries,
      feedsById,
      autoTranslate: true,
      targetLanguage: "zh-CN",
      enabled: true,
      resetKey: "all:video",
      poolKey: "video",
      ...overrides,
    }),
  );
}

describe("useListTitleTranslations（临时桩）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    batch.mockClear();
    useTranslationStore.setState({
      data: {},
      disabled: new Set<string>(),
      statuses: {},
      aiSummaryStatuses: {},
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("500ms 防抖后才发一批，且只发标题（视频卡不显示摘要）", async () => {
    renderStub([makeEntry("a")]);
    expect(batch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(499);
    expect(batch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledWith(
      [{ id: "a", title: "标题 a", summary: null }],
      "zh-CN",
    );
  });

  it("单批最多 20 条（桩的退化行为，base 版会按可见性补齐）", async () => {
    const entries = Array.from({ length: 30 }, (_, index) => makeEntry(`e${index}`));
    renderStub(entries);
    await vi.advanceTimersByTimeAsync(500);
    const items = batch.mock.calls[0]?.[0];
    expect(items).toHaveLength(20);
  });

  it("订阅级 autoTranslate 为 false 且全局关闭时不发请求", async () => {
    renderStub([makeEntry("a")], { autoTranslate: false });
    await vi.advanceTimersByTimeAsync(500);
    expect(batch).not.toHaveBeenCalled();
  });

  it("已有译文的条目不重复发（正文页翻过的直接复用）", async () => {
    useTranslationStore
      .getState()
      .setTranslation("a", "zh-CN", { title: "已翻好", summary: null });
    renderStub([makeEntry("a"), makeEntry("b")]);
    await vi.advanceTimersByTimeAsync(500);
    const items = batch.mock.calls[0]?.[0] ?? [];
    expect(items.map((item) => item.id)).toEqual(["b"]);
  });

  it("enabled=false 时完全静默", async () => {
    renderStub([makeEntry("a")], { enabled: false });
    await vi.advanceTimersByTimeAsync(500);
    expect(batch).not.toHaveBeenCalled();
  });
});
