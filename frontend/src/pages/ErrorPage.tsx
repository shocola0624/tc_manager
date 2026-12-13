import { useI18n } from "../i18n/useI18n";

interface ErrorPageProps {
  code: string | null;
  /** サーバーが返した原因(設定が足りない環境変数の名前など)。あれば画面に出す */
  detail?: string | null;
}

export function ErrorPage({ code, detail }: ErrorPageProps) {
  const { t } = useI18n();

  return (
    <main>
      <h1>{t(`errors.${code ?? "unknown_error"}`)}</h1>
      {detail && <p role="alert">{detail}</p>}
    </main>
  );
}
