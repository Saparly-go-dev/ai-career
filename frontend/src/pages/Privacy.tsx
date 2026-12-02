import { useEffect, useState } from "react";
import { api } from "../api";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n";

const PROVIDER_NAMES: Record<string, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI",
  gemini: "Google (Gemini)",
};
const SECTIONS = ["collect", "sent", "notSent", "storage", "rights"] as const;

export function Privacy() {
  const { t } = useI18n();
  const [provider, setProvider] = useState<string | null>(null);

  useEffect(() => {
    api<{ llm_provider: string }>("/config")
      .then((config) => setProvider(PROVIDER_NAMES[config.llm_provider] ?? config.llm_provider))
      .catch(() => undefined);
  }, []);

  return (
    <div className="page narrow-wide">
      <h1>{t("privacy.title")}</h1>
      <p className="lead">{t("privacy.lead")}</p>
      {provider && (
        <p className="provider-note">
          {t("privacy.provider")} <b>{provider}</b>
        </p>
      )}
      {SECTIONS.map((section) => (
        <section key={section} className="privacy-section">
          <h2>{t(`privacy.${section}.title` as StringKey)}</h2>
          <p>{t(`privacy.${section}.text` as StringKey)}</p>
        </section>
      ))}
    </div>
  );
}
