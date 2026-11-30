import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { SandboxFrame } from "./SandboxFrame";
import { useContributions } from "./useContributions";
import type { Surface } from "./surfaces";

/**
 * 富面板挂点（`entry.detail.footer`）的前端容器。
 *
 * 插件可以在贡献里声明 `page`（插件包内的 HTML 入口）+ 可选的 `match`（主机后缀）。
 * 这里把「声明了 page、且当前条目 URL 命中 match（或没写 match）」的贡献挑出来，
 * 每条渲染成一个沙箱 iframe 面板；没有命中就渲染 `fallback`（回落到原本的占位文案）。
 *
 * 后端已经做完安全校验：只有声明了 `ui:custom` 权限的插件、且 surface 是
 * `entry.detail.footer` 的贡献才会带上 `page`（见 registry.go 的 sanitizeContributions），
 * 所以这里可以放心把 page 塞进沙箱。
 */
export type PluginPanelEntry = {
  id: string;
  title?: string;
  url?: string;
};

export type PluginPanelProps = {
  /** 面板挂点，目前只有 `entry.detail.footer` */
  surface: Surface;
  /** 当前条目：只给身份，插件正文自己按权限走 bridge 拿 */
  entry: PluginPanelEntry;
  /** 没有匹配插件时渲染的内容（例如「评论即将上线」占位 + 去原站链接） */
  fallback?: ReactNode;
};

/**
 * 主机后缀匹配：`hostMatches("https://www.bilibili.com/video/x", "bilibili.com")` → true。
 *
 * `match` 支持用逗号分隔多个后缀（如 `youtube.com,youtu.be`），命中任意一个即可。
 * 取 `new URL(url).hostname` 小写后比较：等于后缀，或以 `.`+后缀 结尾。
 * 这么比避免 `evil-bilibili.com` 命中 `bilibili.com`；url 非法（空 / 相对 / 非 http）返回 false。
 */
export function hostMatches(url: string | undefined, match: string): boolean {
  if (!url || !match) return false;
  let hostname: string;
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return match.split(",").some((raw) => {
    const target = raw.trim().toLowerCase().replace(/^\.+/, "");
    if (!target) return false;
    return hostname === target || hostname.endsWith(`.${target}`);
  });
}

export function PluginPanel({ surface, entry, fallback = null }: PluginPanelProps) {
  const { i18n } = useTranslation();
  const items = useContributions(surface).filter(
    (it) => Boolean(it.page) && (!it.match || hostMatches(entry.url, it.match)),
  );

  if (items.length === 0) {
    return <>{fallback}</>;
  }

  return (
    <>
      {items.map((it) => (
        <section
          key={`${it.plugin}/${it.id}`}
          data-slot="entry.video.comments"
          className="mt-6 rounded-xl border border-border/60 bg-card/50 p-4"
        >
          {it.label ? (
            <h2 className="mb-3 text-base font-semibold text-foreground">
              {it.label}
            </h2>
          ) : null}
          <div className="h-[480px] w-full overflow-hidden rounded-lg">
            <SandboxFrame
              pluginId={it.plugin}
              page={it.page}
              title={it.label || "plugin panel"}
              permissions={it.permissions}
              entry={entry}
              locale={i18n.language}
              className="h-full w-full"
            />
          </div>
        </section>
      ))}
    </>
  );
}
