import { useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useDeleteItem, useItems } from "../api/hooks";
import { useAuth } from "../auth/AuthProvider";
import { DetailHeader } from "../components/DetailHeader";
import { PageHeader } from "../components/PageHeader";
import { useI18n } from "../i18n/useI18n";
import { ItemForm } from "./ItemForm";
import { canEditItem } from "./permissions";

/** 持ち物の編集の専用ページ(一覧の行をタップして開く)。 */
export function ItemEditPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { itemId } = useParams<{ itemId: string }>();
  const itemsQuery = useItems();
  const deleteItem = useDeleteItem();
  const item = useMemo(
    () => (itemsQuery.data?.data ?? []).find((x) => x.item_id === itemId),
    [itemsQuery.data, itemId],
  );

  if (itemsQuery.isPending || !user) return <p>{t("common.loading")}</p>;
  if (!item || !canEditItem(item, user)) return <p>{t("common.notFound")}</p>;

  const done = () => navigate("/items", { replace: true });
  return (
    <>
      <DetailHeader label={t("nav.items")} fallbackTo="/items" />
      <main>
        <PageHeader title={t("items.modalEditTitle")} />
        <ItemForm
          mode="edit"
          item={item}
          currentUser={user}
          onDone={done}
          onRequestDelete={() => {
            if (window.confirm(t("items.deleteConfirm"))) deleteItem.mutate(item.item_id, { onSuccess: done });
          }}
        />
      </main>
    </>
  );
}
