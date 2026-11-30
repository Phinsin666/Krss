import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, TextArea } from "@heroui/react";
import { ApiError } from "@/api";
import { fetchPluginSettings, savePluginSettings } from "@/plugins/api";
import { useSettingsDirty } from "@/stores/settings-dirty-store";

/**
 * B 站评论插件设置段。
 *
 * 存的是插件自己的设置（键 plugin.bilicomments.bili_cookie），与视频详情下方评论面板里
 * 那个「登录 B 站」折叠框**共用同一份值**：两边改任一处，另一端下次打开即生效。
 *
 * Cookie 只在评论插件请求 bilibili.com 时使用，宿主自己的请求从不带它。
 */
const PLUGIN_ID = "bilicomments";
const COOKIE_KEY = "bili_cookie";

export function BiliCommentsSettingsSection() {
  const { t } = useTranslation();
  const [cookie, setCookie] = useState("");
  const [savedCookie, setSavedCookie] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    fetchPluginSettings(PLUGIN_ID)
      .then((values) => {
        if (!alive) return;
        const stored = values[COOKIE_KEY] ?? "";
        setCookie(stored);
        setSavedCookie(stored);
      })
      .catch(() => {
        // 读不出来就当没配过：页面还能填、能存
      });
    return () => {
      alive = false;
    };
  }, []);

  const isDirty = cookie.trim() !== savedCookie;

  const handleSave = useCallback(async () => {
    setIsSaving(true);
    setStatus(null);
    try {
      const values = await savePluginSettings(PLUGIN_ID, {
        [COOKIE_KEY]: cookie.trim(),
      });
      const stored = values[COOKIE_KEY] ?? "";
      setCookie(stored);
      setSavedCookie(stored);
      setStatus({ kind: "ok", text: t("plugins.bili_comments.saved") });
    } catch (error) {
      setStatus({
        kind: "error",
        text:
          error instanceof ApiError
            ? error.message
            : t("plugins.bili_comments.save_failed"),
      });
    } finally {
      setIsSaving(false);
    }
  }, [cookie, t]);

  useSettingsDirty(
    "bilicomments",
    isDirty,
    t("plugins.bili_comments.dirty_label"),
    handleSave,
  );

  return (
    <section className="space-y-2.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">
          {t("plugins.bili_comments.label")}
        </div>
        <div className="text-xs leading-relaxed text-muted-foreground">
          {t("plugins.bili_comments.description")}
        </div>
      </div>

      <TextArea
        aria-label={t("plugins.bili_comments.label")}
        value={cookie}
        onChange={(event) => setCookie(event.target.value)}
        rows={2}
        className="w-full font-mono text-xs"
        placeholder="SESSDATA=...; bili_jct=..."
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          isDisabled={isSaving || !isDirty}
          onPress={() => void handleSave()}
        >
          {t("actions.save")}
        </Button>
        {status && (
          <span
            className={
              status.kind === "ok"
                ? "text-xs text-muted-foreground"
                : "text-xs text-destructive"
            }
          >
            {status.text}
          </span>
        )}
      </div>
    </section>
  );
}
