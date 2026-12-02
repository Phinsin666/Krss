import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertDialog, Button } from "@heroui/react";
import { Trash2, Upload } from "lucide-react";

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
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("appearance_reading.font_manage_title")}</DialogTitle>
            <DialogDescription>
              {t("appearance_reading.font_manage_desc")}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">
              {t("appearance_reading.font_count", { count: fonts.length })}
            </span>
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(event) => void handleFiles(event.target.files)}
              />
              <Button
                size="sm"
                variant="primary"
                isDisabled={uploading}
                onPress={() => inputRef.current?.click()}
              >
                <Upload className="size-4" />
                {uploading
                  ? t("appearance_reading.font_uploading")
                  : t("appearance_reading.font_upload")}
              </Button>
            </div>
          </div>

          <div className="mt-3 max-h-[45vh] space-y-2 overflow-y-auto">
            {fonts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                {t("appearance_reading.font_empty")}
              </p>
            ) : (
              fonts.map((font) => (
                <div
                  key={font.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                >
                  <div className="min-w-0">
                    <div
                      className="truncate text-sm font-medium text-foreground"
                      style={{
                        fontFamily:
                          resolveReadingFontStack(localFontValue(font.id)) ??
                          undefined,
                      }}
                    >
                      {font.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {font.format} · {formatSize(font.size)}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    aria-label={t("appearance_reading.font_delete")}
                    onPress={() => setPendingDelete(font.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
            )}
          </div>

          <DialogFooter className="mt-4 justify-end">
            <Button
              size="sm"
              variant="tertiary"
              onPress={() => onOpenChange(false)}
            >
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
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => setPendingDelete(null)}
                >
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
