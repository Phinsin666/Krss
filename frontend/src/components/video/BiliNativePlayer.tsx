import { useCallback, useEffect, useRef, useState } from "react";
import type { SyntheticEvent } from "react";
import { useTranslation } from "react-i18next";
import { request } from "@/api";
import { ArticleVideo } from "@/components/ui/article-video";
import { cn } from "@/lib/utils";

interface BilibiliQualityOption {
  qn: number;
  label: string;
}

interface BilibiliPlayResponse {
  url: string;
  quality: number;
  qualityLabel: string;
  options: BilibiliQualityOption[];
  cid: number;
  cookieUsed: boolean;
}

interface BiliNativePlayerProps {
  entryUrl: string;
  feedId?: string | number;
  poster?: string;
  className?: string;
}

/**
 * B 站「应用内播放」：后端带着评论插件里保存的 Cookie 去换一条 MP4 直链，
 * 再交给原生 <video>（媒体代理补 Referer）。
 *
 * 为什么不用官方 iframe：iframe 跑在 bilibili.com 源里，第三方 Cookie 注入不进去，
 * 所以登录态和清晰度都只能靠浏览器自身；这里换直链才能真正用上我们存的 Cookie。
 */
export function BiliNativePlayer({ entryUrl, feedId, poster, className }: BiliNativePlayerProps) {
  const { t } = useTranslation();
  const currentTimeRef = useRef(0);
  const playingRef = useRef(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [data, setData] = useState<BilibiliPlayResponse | null>(null);
  const [qn, setQn] = useState(112);
  const [startAt, setStartAt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(
    async (nextQn: number, keepPosition: boolean) => {
      if (keepPosition) {
        setStartAt(currentTimeRef.current);
        setAutoPlay(playingRef.current);
      } else {
        setStartAt(0);
        setAutoPlay(false);
      }
      setStatus("loading");
      try {
        const result = await request<BilibiliPlayResponse>("/api/video/bilibili/playurl", {
          method: "POST",
          body: JSON.stringify({
            url: entryUrl,
            feedId: Number(feedId) > 0 ? Number(feedId) : undefined,
            qn: nextQn,
          }),
        });
        setData(result);
        setQn(result.quality || nextQn);
        setStatus("ready");
      } catch {
        setStatus("error");
      }
    },
    [entryUrl, feedId],
  );

  useEffect(() => {
    void load(112, false);
  }, [load]);

  const handleTimeUpdate = (event: SyntheticEvent<HTMLVideoElement>) => {
    currentTimeRef.current = event.currentTarget.currentTime;
  };

  return (
    <div className={cn("relative aspect-video w-full overflow-hidden rounded-xl bg-black", className)}>
      {data ? (
        <ArticleVideo
          src={data.url}
          poster={poster}
          referer="https://www.bilibili.com/"
          startTime={startAt}
          autoPlay={autoPlay}
          onTimeUpdate={handleTimeUpdate}
          onPlay={() => {
            playingRef.current = true;
          }}
          onPause={() => {
            playingRef.current = false;
          }}
          showSource={false}
          className="my-0"
        />
      ) : (
        <div className="flex size-full items-center justify-center text-sm text-white/70">
          {status === "error" ? t("video.bili_play_failed") : t("video.bili_play_loading")}
        </div>
      )}

      {data && data.options.length > 1 ? (
        <div className="pointer-events-none absolute bottom-12 right-2 z-20 flex flex-wrap justify-end gap-1 rounded-lg bg-black/55 p-1 opacity-0 backdrop-blur-sm transition-opacity group-hover/player:pointer-events-auto group-hover/player:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100">
          {data.options.map((option) => (
            <button
              key={option.qn}
              type="button"
              onClick={() => {
                if (option.qn !== qn) void load(option.qn, true);
              }}
              className={cn(
                "rounded px-1.5 py-0.5 text-[11px] leading-4 transition-colors",
                option.qn === qn
                  ? "bg-white text-black"
                  : "text-white/80 hover:bg-white/15 hover:text-white",
              )}
            >
              {option.label || `qn${option.qn}`}
            </button>
          ))}
        </div>
      ) : null}

      {data && !data.cookieUsed ? (
        <div className="pointer-events-none absolute bottom-24 left-2 z-20 rounded bg-black/55 px-2 py-1 text-[11px] text-white/80">
          {t("video.bili_no_cookie_hint")}
        </div>
      ) : null}
    </div>
  );
}
