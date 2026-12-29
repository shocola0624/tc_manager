import { useState } from "react";
import { useConfirmActivity, useConfirmPreview } from "../api/hooks";
import { Button } from "../components/Button";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n/useI18n";
import { contentLength, parsePreview } from "./confirmPreviewModel";
import styles from "./ConfirmPostDialog.module.css";

interface ConfirmPostDialogProps {
  activityId: string;
  onClose: () => void;
}

/** 活動の確定で Discord へ投稿する内容を見せて、送信する。直すときは戻って活動を編集する。 */
export function ConfirmPostDialog({ activityId, onClose }: ConfirmPostDialogProps) {
  const { t } = useI18n();
  const preview = useConfirmPreview(activityId);
  const confirmActivity = useConfirmActivity();
  const [isUpdated, setIsUpdated] = useState(false);

  const data = preview.data;
  const length = data ? contentLength(data.content) : 0;
  const over = data ? Math.max(0, length - data.limit) : 0;
  const error = preview.error ?? confirmActivity.error;

  function handleSend() {
    if (!data) return;
    setIsUpdated(false);
    confirmActivity.mutate(
      { activityId, content: data.content },
      {
        onSuccess: onClose,
        onError: (sendError) => {
          if (sendError.code !== "confirm_content_changed") return;
          confirmActivity.reset();
          setIsUpdated(true);
          void preview.refetch();
        },
      },
    );
  }

  return (
    <Modal
      title={t("activities.confirmPreviewTitle")}
      onClose={onClose}
      headerExtra={
        data && (
          <span className={over > 0 ? styles.countOver : styles.count}>
            {length.toLocaleString("ja-JP")} / {data.limit}
          </span>
        )
      }
      footer={
        <div className={styles.footer}>
          <Button onClick={onClose}>{t("activities.confirmBack")}</Button>
          <Button
            variant="primary"
            className={styles.send}
            disabled={!data || over > 0 || preview.isFetching || confirmActivity.isPending}
            onClick={handleSend}
          >
            {t("activities.confirmSend")}
          </Button>
        </div>
      }
    >
      {over > 0 && <p className={styles.notice}>{t("activities.confirmOver", { count: over })}</p>}
      {isUpdated && <p className={styles.notice}>{t("activities.confirmUpdated")}</p>}
      {error && <p className={styles.notice}>{t(`errors.${error.code}`)}</p>}
      {preview.isPending && <p>{t("common.loading")}</p>}
      {data && (
        <div className={styles.message}>
          {parsePreview(data.content, data.names).map((line, lineIndex) => (
            <div key={lineIndex} className={styles[line.kind]}>
              {line.parts.map((part, partIndex) => (
                <span key={partIndex} className={part.mention ? styles.mention : undefined}>
                  {part.text}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
