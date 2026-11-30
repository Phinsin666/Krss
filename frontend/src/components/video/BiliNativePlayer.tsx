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
  /** DASH 模式：mpd 为后端合成好的单档 MPD 文本（BaseURL 仍是站内相对路径）。 */
  dash?: boolean;
  mpd?: string;
}

interface BiliNativePlayerProps {
  entryUrl: string;
  feedId?: string | number;
  poster?: string;
  className?: string;
  wide?: boolean;
  onToggleWide?: () => void;
}

/**
 * B 站「应用内播放」：后端带着评论插件里保存的 Cookie 去换一条 MP4 直链，
 * 再交给原生 <video>（媒体代理补 Referer）。
 *
 * 为什么不用官方 iframe：iframe 跑在 bilibili.com 源里，第三方 Cookie 注入不进去，
 * 所以登录态和清晰度都只能靠浏览器自身；这里换直链才能真正用上我们存的 Cookie。
 */
export function BiliNativePlayer({
  entryUrl,
  feedId,
  poster,
  className,
  wide,
  onToggleWide,
}: BiliNativePlayerProps) {
  const { t } = useTranslation();
  const currentTimeRef = useRef(0);
  const playingRef = useRef(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [data, setData] = useState<BilibiliPlayResponse | null>(null);
  const [qn, setQn] = useState(112);
  const [startAt, setStartAt] = useState(0);
  const [dashSrc, setDashSrc] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const dashUrlRef = useRef<string | undefined>(undefined);

  // 把后端合成的 MPD 文本转成 blob URL 交给 dash-video；BaseURL 补上当前 origin 使其绝对化。
  const applyDashMpd = useCallback((mpd?: string) => {
    if (dashUrlRef.current) {
      URL.revokeObjectURL(dashUrlRef.current);
      dashUrlRef.current = undefined;
    }
    if (!mpd) {
      setDashSrc(undefined);
      return;
    }
    const xml = mpd.replaceAll("<BaseURL>", `<BaseURL>${window.location.origin}`);
    const url = URL.createObjectURL(new Blob([xml], { type: "application/dash+xml" }));
    dashUrlRef.current = url;
    setDashSrc(url);
  }, []);

  useEffect(
    () => () => {
      if (dashUrlRef.current) {
        URL.revokeObjectURL(dashUrlRef.current);
        dashUrlRef.current = undefined;
      }
    },
    [],
  );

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
      const body = JSON.stringify({
        url: entryUrl,
        feedId: Number(feedId) > 0 ? Number(feedId) : undefined,
        qn: nextQn,
      });
      try {
        // 先探渐进式：拿到是否带 Cookie、有哪些清晰度档。
        const prog = await request<BilibiliPlayResponse>("/api/video/bilibili/playurl", {
          method: "POST",
          body,
        });
        // 有 Cookie 且该视频支持 >720P（options 含更高档）、且用户选了 >720P，才走 DASH。
        const wantDash =
          nextQn > 64 && prog.cookieUsed && prog.options.some((o) => o.qn > 64);
        if (wantDash) {
          try {
            const dash = await request<BilibiliPlayResponse>("/api/video/bilibili/dash", {
              method: "POST",
              body,
            });
            if (dash.mpd) {
              applyDashMpd(dash.mpd);
              setData({
                ...prog,
                url: "",
                dash: true,
                mpd: dash.mpd,
                quality: dash.quality,
                qualityLabel: dash.qualityLabel,
                options: dash.options,
                cookieUsed: dash.cookieUsed,
              });
              setQn(dash.quality || nextQn);
              setStatus("ready");
              return;
            }
          } catch {
            // DASH 失败就退回渐进式，至少能播 720P。
          }
        }
        applyDashMpd(undefined);
        setData(prog);
        setQn(prog.quality || nextQn);
        setStatus("ready");
      } catch {
        setStatus("error");
      }
    },
    [entryUrl, feedId, applyDashMpd],
  );

  useEffect(() => {
    void load(112, false);
  }, [load]);

  const handleTimeUpdate = (event: SyntheticEvent<HTMLVideoElement>) => {
    currentTimeRef.current = event.currentTarget.currentTime;
  };

  const playableSrc = data ? (data.dash ? dashSrc : data.url) : undefined;

  return (
    <div className={cn("relative aspect-video w-full overflow-hidden rounded-xl bg-black", className)}>
      {data && playableSrc ? (
        <ArticleVideo
          src={playableSrc}
          dash={data.dash}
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
          qualityOptions={data.options}
          qualityValue={qn}
          onSelectQuality={(nextQn) => {
            if (nextQn !== qn) void load(nextQn, true);
          }}
          qualityAriaLabel={t("video.quality")}
          wide={wide}
          onToggleWide={onToggleWide}
          wideLabel={t("video.wide")}
          exitWideLabel={t("video.exit_wide")}
          className="my-0"
        />
      ) : (
        <div className="flex size-full items-center justify-center text-sm text-white/70">
          {status === "error" ? t("video.bili_play_failed") : t("video.bili_play_loading")}
        </div>
      )}

      {data && !data.cookieUsed ? (
        <div className="pointer-events-none absolute bottom-24 left-2 z-20 rounded bg-black/55 px-2 py-1 text-[11px] text-white/80">
          {t("video.bili_no_cookie_hint")}
        </div>
      ) : null}
    </div>
  );
}
