import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export interface VideoQualityOption {
  qn: number;
  label: string;
}

interface VideoControlExtrasProps {
  /** 包含 Video.js 皮肤的容器；在这里面找原生控制条插入按钮。 */
  hostRef: RefObject<HTMLElement | null>;
  qualityOptions?: VideoQualityOption[];
  qualityValue?: number;
  onSelectQuality?: (qn: number) => void;
  qualityAriaLabel?: string;
  wide?: boolean;
  onToggleWide?: () => void;
  wideLabel?: string;
  exitWideLabel?: string;
}

function MaximizeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

function MinimizeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 3v3a2 2 0 0 1-2 2H3M16 3v3a2 2 0 0 0 2 2h3M8 21v-3a2 2 0 0 0-2-2H3M16 21v-3a2 2 0 0 1 2-2h3" />
    </svg>
  );
}

function HdIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 10v4M7 12h2.5M9.5 10v4M13 10v4h1.4a2 2 0 0 0 0-4H13" strokeLinecap="round" />
    </svg>
  );
}

/**
 * 把清晰度 / 宽屏做成 Video.js 控制条里的原生按钮（`media-button`），
 * 跟随控制条一起出现、隐藏和进入全屏。
 *
 * 打包皮肤没有公开“往控制条塞按钮”的 API，所以用 portal 挂到皮肤自己的
 * `.video-controls-content` 上；按钮样式沿用皮肤的 `media-button`。
 */
export function VideoControlExtras({
  hostRef,
  qualityOptions,
  qualityValue,
  onSelectQuality,
  qualityAriaLabel,
  wide,
  onToggleWide,
  wideLabel,
  exitWideLabel,
}: VideoControlExtrasProps) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let raf = 0;
    let observer: MutationObserver | null = null;

    const find = () => {
      const host = hostRef.current;
      if (!host) {
        raf = requestAnimationFrame(find);
        return;
      }
      const next = host.querySelector<HTMLElement>(".video-controls-content");
      if (next) {
        setTarget((current) => (current === next ? current : next));
        return;
      }
      raf = requestAnimationFrame(find);
    };

    find();
    const host = hostRef.current;
    if (host && typeof MutationObserver !== "undefined") {
      observer = new MutationObserver(() => {
        const next = host.querySelector<HTMLElement>(".video-controls-content");
        if (next) setTarget((current) => (current === next ? current : next));
      });
      observer.observe(host, { childList: true, subtree: true });
    }

    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [hostRef]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [menuOpen]);

  const toggleMenu = useCallback(() => setMenuOpen((value) => !value), []);

  if (!target) return null;

  const hasQuality = Boolean(
    qualityOptions && qualityOptions.length > 1 && onSelectQuality,
  );
  if (!hasQuality && !onToggleWide) return null;

  return createPortal(
    <>
      {hasQuality ? (
        <div ref={rootRef} className="relative flex items-center">
          <button
            type="button"
            className="media-button video-control-extras-button inline-flex items-center justify-center"
            aria-label={qualityAriaLabel}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title={qualityAriaLabel}
            onClick={toggleMenu}
          >
            <HdIcon />
          </button>
          {menuOpen ? (
            <div
              role="menu"
              className="absolute right-0 bottom-[calc(100%+10px)] z-50 min-w-24 overflow-hidden rounded-lg border border-white/10 bg-black/85 p-1 text-xs text-white shadow-xl backdrop-blur-md"
            >
              {qualityOptions?.map((option) => (
                <button
                  key={option.qn}
                  type="button"
                  role="menuitemradio"
                  aria-checked={option.qn === qualityValue}
                  onClick={() => {
                    setMenuOpen(false);
                    if (option.qn !== qualityValue) onSelectQuality?.(option.qn);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left transition-colors",
                    option.qn === qualityValue
                      ? "bg-white text-black"
                      : "text-white/85 hover:bg-white/15 hover:text-white",
                  )}
                >
                  <span>{option.label || `qn${option.qn}`}</span>
                  {option.qn === qualityValue ? <span aria-hidden="true">✓</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {onToggleWide ? (
        <button
          type="button"
          className="media-button video-control-extras-button inline-flex items-center justify-center"
          aria-label={wide ? exitWideLabel : wideLabel}
          aria-pressed={wide}
          title={wide ? exitWideLabel : wideLabel}
          onClick={onToggleWide}
        >
          {wide ? <MinimizeIcon /> : <MaximizeIcon />}
        </button>
      ) : null}
    </>,
    target,
  );
}
