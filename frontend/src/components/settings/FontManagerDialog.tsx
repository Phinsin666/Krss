import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertDialog, Button } from "@heroui/react";
import { Loader2, Trash2, UploadCloud } from "lucide-react";

import { deleteFont, uploadFont } from "@/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { reloadLocalFonts, useLocalFonts } from "@/hooks/useLocalFonts";
import { localFontValue, resolveReadingFontStack } from "@/lib/reading-fonts";
import { showToast } from "@/stores/toast-store";

const MAX_FONT_BYTES = 30 * 1024 * 1024;
const ACCEPT = ".woff2,.woff,.ttf,.otf";
const ALLOWED_EXT = /\.(woff2|woff|ttf|otf)$/i;

interface FontManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * 自托管字体管理（issue #6）：上传 / 查看 / 删除 data/fonts 下的字体。
 * 上传与「直接把文件放进挂载目录」两条入口共用同一目录，这里只是前者的图形入口。
 */
export function FontManagerDialog({ open, onOpenChange }: FontManagerDialogProps) {
  const { t } = useTranslation();
  const fonts = useLocalFonts();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleFiles = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    if (!ALLOWED_EXT.test(file.name)) {
      showToast(t("appearance_reading.font_invalid"));
      return;
    }
    if (file.size > MAX_FONT_BYTES) {
      showToast(t("appearance_reading.font_too_large"));
      return;
    }
    setUploading(true);
    try {
      const saved = await uploadFont(file);
      await reloadLocalFonts();
      showToast(t("appearance_reading.font_upload_ok", { name: saved.name }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      showToast(message || t("appearance_reading.font_upload_failed"));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteFont(pendingDelete);
      await reloadLocalFonts();
      showToast(t("appearance_reading.font_delete_ok"));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      showToast(message || t("appearance_reading.font_delete_failed"));
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("appearance_reading.font_manage_title")}</DialogTitle>
            <DialogDescription>{t("appearance_reading.font_manage_desc")}</DialogDescription>
          </DialogHeader>

          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(event) => void handleFiles(event.target.files)}
          />

          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              if (!uploading) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (!uploading) void handleFiles(event.dataTransfer.files);
            }}
            className={`mt-4 flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
              dragging
                ? "border-primary bg-primary/5"
                : "border-border/70 hover:border-primary/60 hover:bg-content2/40"
            } ${uploading ? "cursor-wait opacity-70" : "cursor-pointer"}`}
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-content2 text-muted-foreground">
              {uploading ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <UploadCloud className="size-5" />
              )}
            </span>
            <span className="text-sm font-medium text-foreground">
              {uploading ? t("appearance_reading.font_uploading") : t("appearance_reading.font_drop_hint")}
            </span>
            <span className="text-xs text-muted-foreground">
              {t("appearance_reading.font_drop_sub")}
            </span>
          </button>

          <div className="mt-5 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t("appearance_reading.font_count", { count: fonts.length })}
            </span>
          </div>

          <div className="mt-2 max-h-[38vh] space-y-2 overflow-y-auto pr-1">
            {fonts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                {t("appearance_reading.font_empty")}
              </p>
            ) : (
              fonts.map((font) => {
                const stack =
                  resolveReadingFontStack(localFontValue(font.id)) ?? undefined;
                return (
                  <div
                    key={font.id}
                    className="group flex items-center gap-4 rounded-xl border border-border/60 bg-content1/50 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate text-base text-foreground"
                        style={{ fontFamily: stack }}
                      >
                        {t("appearance_reading.font_preview_sample")}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="max-w-[16rem] truncate text-foreground/80">
                          {font.name}
                        </span>
                        <span aria-hidden>·</span>
                        <span className="uppercase">{font.format}</span>
                        <span aria-hidden>·</span>
                        <span>{formatSize(font.size)}</span>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      isIconOnly
                      className="text-muted-foreground hover:text-danger"
                      aria-label={t("appearance_reading.font_delete")}
                      onPress={() => setPendingDelete(font.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                );
              })
            )}
          </div>

          <DialogFooter className="mt-5 justify-end">
            <Button size="sm" variant="tertiary" onPress={() => onOpenChange(false)}>
              {t("appearance_reading.font_close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog>
        <Button className="hidden" aria-hidden />
        <AlertDialog.Backdrop
          isOpen={pendingDelete !== null}
          onOpenChange={(next) => !next && setPendingDelete(null)}
        >
          <AlertDialog.Container>
            <AlertDialog.Dialog className="max-w-md">
              <AlertDialog.Header>
                <AlertDialog.Heading>
                  {t("appearance_reading.font_delete_confirm_title")}
                </AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <div className="text-sm text-muted-foreground">
                  {t("appearance_reading.font_delete_confirm_body")}
                </div>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button size="sm" variant="ghost" onPress={() => setPendingDelete(null)}>
                  {t("actions.cancel")}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  isDisabled={deleting}
                  onPress={() => void confirmDelete()}
                >
                  {t("appearance_reading.font_delete")}
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </>
  );
}
