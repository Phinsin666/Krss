import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@heroui/react";
import { useEntry, useMarkAsRead } from "@/hooks/useEntries";
import { useFeeds } from "@/hooks/useFeeds";
import { useUISettingKey } from "@/hooks/useUISettings";
import { useAuthedImageUrl } from "@/lib/use-authed-image";
import { getProxiedImageUrl, toAbsoluteUrl } from "@/lib/image-proxy";
import { formatRelativeTime } from "@/lib/date-utils";
import { stripHtml } from "@/lib/html-utils";
import { isDirectVideoUrl } from "@/lib/video-embed";
import { ArticleIframe, resolveIframeSrc } from "@/components/ui/article-iframe";
import { BackIcon, ClockIcon, GlobeIcon, UserIcon, VideoIcon } from "@/components/ui/icons";
import { PluginPanel } from "@/plugins/PluginPanel";
import { cn } from "@/lib/utils";

interface VideoDetailProps {
  entryId: string;
  onBack: () => void;
  isMobile?: boolean;
}

/**
 * 视频详情：顶部播放器 + 元信息 + 简介 + 原站链接 + 稳定评论挂载容器。
 *
 * 播放器口径：
 * - 直链视频（isDirectVideoUrl）→ 原生 <video controls>（直链不需要媒体代理/鉴权 blob）；
 * - bilibili / youtube 等 → 复用 article-iframe 的 resolveIframeSrc + ArticleIframe（既有内嵌逻辑，别重造）；
 * - 都没有 → 缩略图占位 + 提示。
 */
export function VideoDetail({ entryId, onBack, isMobile }: VideoDetailProps) {
  const { t } = useTranslation();
  const { data: entry, isLoading } = useEntry(entryId);
  const { data: feeds = [] } = useFeeds();
  const { mutate: markAsRead } = useMarkAsRead();
  const extraHosts = useUISettingKey("iframeVideoHosts") ?? [];

  const feed = useMemo(
    () => (entry ? feeds.find((item) => item.id === entry.feedId) : undefined),
    [entry, feeds],
  );

  // 打开详情即标已读（视频视图没有正文滚动标已读，进入即读）。
  useEffect(() => {
    if (entry && !entry.read) {
      markAsRead({ id: entry.id, read: true, skipInvalidate: true });
    }
  }, [entry, markAsRead]);

  const authedThumbnail = useAuthedImageUrl(
    entry?.thumbnailUrl
      ? getProxiedImageUrl(entry.thumbnailUrl, entry.url ?? undefined)
      : undefined,
  );

  const isDirect = Boolean(entry?.url && isDirectVideoUrl(entry.url));
  const directSrc = entry?.url
    ? toAbsoluteUrl(entry.url, entry.url) ?? undefined
    : undefined;
  const iframeSrc = entry?.url ? resolveIframeSrc(entry.url, extraHosts) : null;

  const description = useMemo(() => {
    const raw = entry?.readableContent || entry?.content || "";
    const text = stripHtml(raw).trim();
    if (!text) return "";
    return text.length > 800 ? `${text.slice(0, 800).trimEnd()}…` : text;
  }, [entry?.readableContent, entry?.content]);

  const openOriginal = () => {
    if (entry?.url) {
      window.open(entry.url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="flex h-full flex-col bg-background">
      <header
        className={cn(
          "sticky top-0 z-10 flex items-center gap-2 border-b border-border/45 bg-background/90 px-3 py-2 backdrop-blur-xl",
          isMobile && "pt-[calc(0.5rem+env(safe-area-inset-top))]",
        )}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label={t("video.back")}
          className="-ml-1 flex size-8 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-secondary"
        >
          <BackIcon className="size-5" />
        </button>
        <span className="truncate text-sm font-medium text-foreground">
          {feed?.title || t("entry.unknown_feed")}
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex h-full items-center justify-center py-16">
            <div className="size-6 animate-spin rounded-full border-2 border-muted-foreground/20 border-t-muted-foreground/60" />
          </div>
        ) : !entry ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-16 text-sm text-muted-foreground opacity-70">
            <VideoIcon className="size-10" />
            <span>{t("video.select_video")}</span>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl px-4 py-4 sm:px-6">
            {isDirect && directSrc ? (
              <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
                <video
                  className="size-full"
                  src={directSrc}
                  poster={authedThumbnail}
                  controls
                  playsInline
                  preload="metadata"
                />
              </div>
            ) : iframeSrc ? (
              <ArticleIframe src={entry.url} className="my-0" />
            ) : (
              <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-xl bg-black text-muted-foreground">
                {authedThumbnail && (
                  <img
                    src={authedThumbnail}
                    alt=""
                    className="absolute inset-0 size-full object-cover opacity-40"
                  />
                )}
                <VideoIcon className="relative size-10" />
                <span className="relative text-xs">{t("video.no_thumbnail")}</span>
              </div>
            )}

            <h1 className="mt-4 text-lg font-semibold leading-snug text-foreground sm:text-xl">
              {entry.title?.trim() || t("video.open_video")}
            </h1>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {entry.author && (
                <span className="inline-flex items-center gap-1">
                  <UserIcon className="size-3.5" />
                  {entry.author}
                </span>
              )}
              {entry.publishedAt && (
                <span className="inline-flex items-center gap-1">
                  <ClockIcon className="size-3.5" />
                  {formatRelativeTime(entry.publishedAt, t)}
                </span>
              )}
            </div>

            {description && (
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-foreground/80">
                {description}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onPress={openOriginal}>
                <GlobeIcon className="size-4" />
                {t("video.view_on_original")}
              </Button>
            </div>

            <section className="mt-6 rounded-xl border border-border/60 bg-card/50 p-4">
              <h2 className="mb-3 text-base font-semibold text-foreground">
                {t("video.comments")}
              </h2>
              <PluginPanel
                surface="entry.detail.footer"
                entry={{ id: entry.id, title: entry.title, url: entry.url }}
                fallback={
                  <div className="space-y-2">
                    <p className="text-sm text-muted-foreground">
                      {t("video.comments_placeholder")}
                    </p>
                    {entry.url && (
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block text-sm font-medium text-primary underline-offset-2 hover:underline"
                      >
                        {t("video.view_comments_on_original")}
                      </a>
                    )}
                  </div>
                }
              />
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
