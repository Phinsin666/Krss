import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useEntriesInfinite,
  useMarkManyAsRead,
  useUnreadCounts,
} from "@/hooks/useEntries";
import { useFeeds } from "@/hooks/useFeeds";
import { useFolders } from "@/hooks/useFolders";
import { selectionToParams, type SelectionType } from "@/hooks/useSelection";
import { useScrollToTop } from "@/hooks/useScrollToTop";
import { flattenUniqueEntries } from "@/lib/entry-pagination";
import { cn } from "@/lib/utils";
import { EntryListHeader } from "@/components/entry-list/EntryListHeader";
import { MobileDocumentHeader } from "@/components/layout/MobileDocumentHeader";
import { useEntryListScrollSurface } from "@/components/entry-list/scroll-surface";
import { useViewRefresh } from "@/hooks/useViewRefresh";
import { VideoIcon } from "@/components/ui/icons";
import { VideoCard } from "./VideoCard";
import { MobileEntryActions } from "@/components/mobile/MobileEntryActions";
import type { ContentType, Entry, Feed } from "@/types/api";

interface VideoGridProps {
  selection: SelectionType;
  contentType: ContentType;
  unreadOnly: boolean;
  onToggleUnreadOnly: () => void;
  onMarkAllRead: () => void;
  selectedEntryId?: string | null;
  onSelectEntry: (entryId: string | null) => void;
  isMobile?: boolean;
  onMenuClick?: () => void;
  isTablet?: boolean;
  onToggleSidebar?: () => void;
  sidebarVisible?: boolean;
  onSelectFeedFromEntry?: (feedId: string) => void;
  feedJumpBackHref?: string | null;
  onBackFromFeedJump?: () => void;
  onSearchClick?: () => void;
}

/** 响应式视频卡片网格。列表常驻、点击打开详情由上层（App）负责。 */
export function VideoGrid({
  selection,
  contentType,
  unreadOnly,
  onToggleUnreadOnly,
  onMarkAllRead,
  onSelectEntry,
  isMobile,
  onMenuClick,
  isTablet,
  onToggleSidebar,
  sidebarVisible,
  onSelectFeedFromEntry,
  feedJumpBackHref,
  onBackFromFeedJump,
  onSearchClick,
}: VideoGridProps) {
  const { t } = useTranslation();
  const params = selectionToParams(selection, contentType);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const usesDocumentScroll = Boolean(isMobile);
  const scrollSurface = useEntryListScrollSurface({
    documentScroll: usesDocumentScroll,
    containerRef: scrollContainerRef,
    headerRef,
  });
  const scrollToTop = useCallback(() => {
    scrollSurface.scrollTo(0, "smooth");
  }, [scrollSurface]);
  useScrollToTop(scrollToTop, "video");

  const { data: feeds = [] } = useFeeds();
  const { data: folders = [] } = useFolders();
  const { onRefresh, isRefreshing, refreshTotal, refreshCompleted } =
    useViewRefresh(selection, contentType);
  const { data: unreadCounts } = useUnreadCounts();
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } =
    useEntriesInfinite({ ...params, unreadOnly });
  const { mutate: markManyAsRead } = useMarkManyAsRead();

  const entries = useMemo(() => flattenUniqueEntries(data?.pages), [data]);
  const feedsMap = useMemo(() => {
    const map = new Map<string, Feed>();
    for (const feed of feeds) map.set(feed.id, feed);
    return map;
  }, [feeds]);
  const foldersMap = useMemo(() => {
    const map = new Map<string, { name: string }>();
    for (const folder of folders) map.set(folder.id, folder);
    return map;
  }, [folders]);

  const title = useMemo(() => {
    switch (selection.type) {
      case "all":
        return t("entry_list.all_videos");
      case "feed":
        return feedsMap.get(selection.feedId)?.title || t("entry_list.feed");
      case "folder":
        return foldersMap.get(selection.folderId)?.name || t("entry_list.folder");
      case "starred":
        return t("entry_list.starred");
    }
  }, [selection, feedsMap, foldersMap, t]);

  const unreadCount = useMemo(() => {
    if (!unreadCounts) return 0;
    const counts = unreadCounts.counts;
    switch (selection.type) {
      case "all":
        return feeds
          .filter((feed) => feed.type === contentType)
          .reduce((sum, feed) => sum + (counts[feed.id] ?? 0), 0);
      case "feed":
        return counts[selection.feedId] ?? 0;
      case "folder":
        return feeds
          .filter(
            (feed) =>
              feed.folderId === selection.folderId && feed.type === contentType,
          )
          .reduce((sum, feed) => sum + (counts[feed.id] ?? 0), 0);
      case "starred":
        return 0;
    }
  }, [unreadCounts, selection, feeds, contentType]);

  // 触底加载下一页：统一走 scrollSurface（元素滚动 / 文档滚动都适用）。
  const handleScroll = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    if (scrollSurface.getDistanceToBottom() < 400) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, scrollSurface, fetchNextPage]);

  useEffect(() => {
    handleScroll();
    return scrollSurface.subscribe(handleScroll);
  }, [handleScroll, scrollSurface]);

  const handleOpen = useCallback(
    (entryId: string) => onSelectEntry(entryId),
    [onSelectEntry],
  );

  // 右键「标记上方为已读」：按当前网格顺序把该条之前的未读一次标掉（与信息流一致）。
  const handleMarkAboveEntry = useCallback(
    (entryId: string) => {
      const index = entries.findIndex((entry) => entry.id === entryId);
      if (index <= 0) return;
      const ids = entries
        .slice(0, index)
        .filter((entry) => !entry.read)
        .map((entry) => entry.id);
      if (ids.length === 0) return;
      markManyAsRead({ ids, read: true });
    },
    [entries, markManyAsRead],
  );

  // 移动端长按：记录触点与条目，交给 MobileEntryActions 渲染操作面板（与信息流条目一致）。
  const [mobileActions, setMobileActions] = useState<{
    entry: Entry;
    point: { x: number; y: number };
  } | null>(null);
  const handleEntryLongPress = useCallback(
    (entry: Entry, point: { x: number; y: number }) => {
      setMobileActions({ entry, point });
    },
    [],
  );

  return (
    <div
      ref={wrapperRef}
      className={cn(
        usesDocumentScroll ? "min-h-[var(--app-dvh)]" : "flex h-full flex-col",
      )}
    >
      <MobileDocumentHeader
        enabled={usesDocumentScroll}
        headerRef={headerRef}
        testId="video-grid-header"
      >
        <EntryListHeader
          title={title}
          onBackFromFeedJump={
            feedJumpBackHref ? onBackFromFeedJump : undefined
          }
          unreadCount={unreadCount}
          unreadOnly={unreadOnly}
          onToggleUnreadOnly={onToggleUnreadOnly}
          onMarkAllRead={onMarkAllRead}
          scrollToTopScope="video"
          onRefresh={onRefresh}
          isRefreshing={isRefreshing}
          refreshTotal={refreshTotal}
          refreshCompleted={refreshCompleted}
          isMobile={isMobile}
          onMenuClick={onMenuClick}
          isTablet={isTablet}
          onToggleSidebar={onToggleSidebar}
          sidebarVisible={sidebarVisible}
          onSearchClick={onSearchClick}
        />
      </MobileDocumentHeader>

      <div
        ref={scrollContainerRef}
        className={cn(
          "[overflow-anchor:none]",
          usesDocumentScroll
            ? "min-h-[calc(var(--app-dvh)-3.5rem)]"
            : "min-h-0 flex-1 overflow-y-auto",
        )}
      >
        {isLoading ? (
          <VideoGridSkeleton />
        ) : entries.length === 0 ? (
          <div className="flex min-h-[40vh] flex-col items-center justify-center gap-2 p-8 text-sm text-muted-foreground opacity-70">
            <VideoIcon className="size-10" />
            <span>{t("entry_list.no_videos")}</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 sm:gap-4 sm:p-4 lg:grid-cols-3 xl:grid-cols-4">
            {entries.map((entry: Entry) => (
              <VideoCard
                key={entry.id}
                entry={entry}
                feed={feedsMap.get(entry.feedId)}
                onOpen={handleOpen}
                onSelectFeedFromEntry={onSelectFeedFromEntry}
                isMobile={isMobile}
                onMarkAboveEntry={handleMarkAboveEntry}
                onLongPress={handleEntryLongPress}
              />
            ))}
          </div>
        )}

        {isFetchingNextPage && (
          <div className="flex items-center justify-center py-6">
            <div className="size-6 animate-spin rounded-full border-2 border-muted-foreground/20 border-t-muted-foreground/60" />
          </div>
        )}
      </div>

      {mobileActions && (
        <MobileEntryActions
          entry={mobileActions.entry}
          anchor={mobileActions.point}
          open
          onOpenChange={(next) => {
            if (!next) setMobileActions(null);
          }}
          onMarkAbove={handleMarkAboveEntry}
        />
      )}
    </div>
  );
}

function VideoGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 sm:gap-4 sm:p-4 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, index) => (
        <div
          key={index}
          className="flex flex-col overflow-hidden rounded-xl border border-border/50 bg-card"
        >
          <div className="aspect-video w-full animate-pulse bg-secondary" />
          <div className="flex flex-col gap-2 px-2.5 py-2">
            <div className="h-3.5 w-4/5 animate-pulse rounded bg-secondary" />
            <div className="h-3 w-2/5 animate-pulse rounded bg-secondary" />
          </div>
        </div>
      ))}
    </div>
  );
}
