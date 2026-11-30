import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@heroui/react";
import { useEntry, useMarkAsRead, useMarkAsStarred } from "@/hooks/useEntries";
import { useFeeds } from "@/hooks/useFeeds";
import { useUISettingKey } from "@/hooks/useUISettings";
import { useAuthedImageUrl } from "@/lib/use-authed-image";
import { getProxiedImageUrl, toAbsoluteUrl } from "@/lib/image-proxy";
import { formatRelativeTime } from "@/lib/date-utils";
import { stripHtml } from "@/lib/html-utils";
import { isDirectVideoUrl } from "@/lib/video-embed";
import {
  ArticleIframe,
  resolveIframeSrc,
  type BilibiliPlayerMode,
} from "@/components/ui/article-iframe";
import { BackIcon, ClockIcon, GlobeIcon, UserIcon, VideoIcon } from "@/components/ui/icons";
import { ExternalLink, Play, Star } from "lucide-react";
import { BiliNativePlayer } from "@/components/video/BiliNativePlayer";
import { PluginPanel } from "@/plugins/PluginPanel";
import { PluginSlot } from "@/plugins/PluginSlot";
import { readToggleAction } from "@/components/entry-list/read-toggle-action";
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
  const { mutate: markAsStarred } = useMarkAsStarred();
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
  const directVideoRef = useRef<HTMLVideoElement | null>(null);
  // 首次播放前盖一个大播放键：移动端原生 controls 的点击热区在部分机型/浏览器里点不动，
  // 盖一层整块可点的按钮，点一下就用 video.play()（用户手势内）起播，起播后自动撤掉。
  const [hasStarted, setHasStarted] = useState(false);
  const playDirect = () => {
    const video = directVideoRef.current;
    if (!video) return;
    void video.play().catch(() => {
      /* 自动播放策略拒绝时保持盖层，等用户再点 */
    });
  };
  const directSrc = entry?.url
    ? toAbsoluteUrl(entry.url, entry.url) ?? undefined
    : undefined;
  // B 站优先用官方外链播放器（带清晰度菜单）；加载不出来（白屏/被拒嵌）时回落到移动播放页。
  // external=官方外链（默认，有清晰度菜单）；mobile=移动播放页（白屏/拒嵌回落）；
  // native=应用内原生播放（后端用已保存 Cookie 换直链，才能真正用上登录态）。
  const [biliPlayer, setBiliPlayer] = useState<BilibiliPlayerMode | "native">("external");
  const frameLoadedRef = useRef(false);
  const iframeSrc = entry?.url
    ? resolveIframeSrc(entry.url, extraHosts, {
        bilibiliPlayer: biliPlayer === "mobile" ? "mobile" : "external",
      })
    : null;
  const isBilibili = useMemo(() => {
    if (!entry?.url) return false;
    try {
      const host = new URL(entry.url, window.location.origin).hostname.toLowerCase();
      return (
        host === "player.bilibili.com" ||
        host === "bilibili.com" ||
        host.endsWith(".bilibili.com") ||
        host === "b23.tv"
      );
    } catch {
      return false;
    }
  }, [entry?.url]);

  // 官方播放器挂载后 10 秒仍没走到 onLoad（被拒嵌/白屏）→ 自动切移动播放页。
  useEffect(() => {
    if (!isBilibili || biliPlayer !== "external" || !iframeSrc) return;
    frameLoadedRef.current = false;
    const timer = window.setTimeout(() => {
      if (!frameLoadedRef.current) setBiliPlayer("mobile");
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [isBilibili, biliPlayer, iframeSrc]);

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

  const readAction = readToggleAction(!entry?.read);

  return (
    <div className="flex h-full flex-col bg-background">
      <header
        className={cn(
          "sticky top-0 z-10 flex h-11 items-center gap-1 border-b border-foreground/10 bg-overlay/80 px-1.5 backdrop-blur-xl",
          isMobile && "pt-[env(safe-area-inset-top)]",
        )}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label={t("video.back")}
          className="-ml-1 flex size-9 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-item-hover active:bg-item-hover"
        >
          <BackIcon className="size-5" />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <div className="truncate text-[15px] font-semibold leading-5 tracking-[-0.01em] text-foreground">
            {entry?.title || feed?.title || t("entry.untitled")}
          </div>
        </div>
        {entry ? (
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => markAsStarred({ id: entry.id, starred: !entry.starred })}
              aria-label={entry.starred ? t("entry.remove_from_starred") : t("entry.add_to_starred")}
              className={cn(
                "flex size-9 items-center justify-center rounded-full transition-colors active:scale-95",
                entry.starred
                  ? "text-amber-500 hover:bg-amber-500/10"
                  : "text-muted-foreground hover:bg-item-hover hover:text-foreground",
              )}
            >
              <Star className="size-5" fill={entry.starred ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              onClick={() => markAsRead({ id: entry.id, read: !entry.read })}
              aria-label={t(readAction.labelKey)}
              className={cn(
                "flex size-9 items-center justify-center rounded-full transition-colors active:scale-95",
                entry.read
                  ? "text-muted-foreground hover:bg-item-hover hover:text-foreground"
                  : "bg-item-active text-foreground",
              )}
            >
              <readAction.Icon className="size-5" />
            </button>
            {entry.url ? (
              <button
                type="button"
                onClick={() => window.open(entry.url!, "_blank", "noopener,noreferrer")}
                aria-label={t("entry.open_original")}
                className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-item-hover hover:text-foreground active:scale-95"
              >
                <ExternalLink className="size-5" />
              </button>
            ) : null}
            <PluginSlot
              surface="entry.reader.toolbar"
              variant="toolbar"
              selection={{ entryIds: [entry.id] }}
            />
          </div>
        ) : null}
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
                  ref={directVideoRef}
                  className="size-full"
                  src={directSrc}
                  poster={authedThumbnail}
                  controls
                  playsInline
                  preload="metadata"
                  onPlay={() => setHasStarted(true)}
                />
                {!hasStarted && (
                  <button
                    type="button"
                    onClick={playDirect}
                    aria-label={t("video.play")}
                    className="absolute inset-0 flex items-center justify-center bg-black/10 transition-colors hover:bg-black/20"
                  >
                    <span className="flex size-16 items-center justify-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur-sm">
                      <Play className="ml-0.5 size-7 fill-current" />
                    </span>
                  </button>
                )}
              </div>
            ) : isBilibili && biliPlayer === "native" && entry.url ? (
              <BiliNativePlayer
                entryUrl={entry.url}
                feedId={entry.feedId}
                poster={authedThumbnail}
                className="my-0"
              />
            ) : iframeSrc ? (
              <ArticleIframe
                src={entry.url}
                bilibiliPlayer={biliPlayer === "mobile" ? "mobile" : "external"}
                onLoad={() => {
                  frameLoadedRef.current = true;
                }}
                className="my-0"
              />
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
              {isBilibili && !isDirect && biliPlayer !== "native" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() =>
                    setBiliPlayer((mode) => (mode === "external" ? "mobile" : "external"))
                  }
                >
                  {biliPlayer === "external"
                    ? t("video.player_switch_mobile")
                    : t("video.player_switch_external")}
                </Button>
              ) : null}
              {isBilibili && !isDirect ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() =>
                    setBiliPlayer((mode) => (mode === "native" ? "external" : "native"))
                  }
                >
                  {biliPlayer === "native"
                    ? t("video.player_switch_external")
                    : t("video.bili_play_native")}
                </Button>
              ) : null}
            </div>

            {/* 评论面板完全由插件贡献（自带卡片与标题）；没有启用的评论插件时整块不渲染。 */}
            <PluginPanel
              surface="entry.detail.footer"
              entry={{
                id: entry.id,
                title: entry.title,
                url: entry.url,
                feedId: entry.feedId,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
