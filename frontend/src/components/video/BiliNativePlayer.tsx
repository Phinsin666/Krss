import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { request } from "@/api";
import { getProxiedImageUrl } from "@/lib/image-proxy";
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const resumeAtRef = useRef(0);
  const resumePlayRef = useRef(false);
  const [data, setData] = useState<BilibiliPlayResponse | null>(null);
  const [qn, setQn] = useState(112);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(
    async (nextQn: number, keepPosition: boolean) => {
      const video = videoRef.current;
      if (keepPosition && video) {
        resumeAtRef.current = video.currentTime;
        resumePlayRef.current = !video.paused;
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

  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    if (resumeAtRef.current > 0) {
      video.currentTime = resumeAtRef.current;
      resumeAtRef.current = 0;
    }
    if (resumePlayRef.current) {
      resumePlayRef.current = false;
      void video.play().catch(() => {
        /* 浏览器策略拒绝时保持暂停，等用户点播放 */
      });
    }
  };

  return (
    <div className={cn("relative aspect-video w-full overflow-hidden rounded-xl bg-black", className)}>
      {data ? (
        <video
          ref={videoRef}
          className="size-full"
          src={getProxiedImageUrl(data.url, "https://www.bilibili.com/")}
          poster={poster}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={handleLoadedMetadata}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-sm text-white/70">
          {status === "error" ? t("video.bili_play_failed") : t("video.bili_play_loading")}
        </div>
      )}

      {data && data.options.length > 1 ? (
        <div className="absolute right-2 top-2 flex flex-wrap justify-end gap-1 rounded-lg bg-black/55 p-1 backdrop-blur-sm">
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
        <div className="pointer-events-none absolute bottom-12 left-2 rounded bg-black/55 px-2 py-1 text-[11px] text-white/80">
          {t("video.bili_no_cookie_hint")}
        </div>
      ) : null}
    </div>
  );
}
