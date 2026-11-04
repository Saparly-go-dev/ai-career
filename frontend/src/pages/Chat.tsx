import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { ApiError, api, streamChat } from "../api";
import type { ChatMessage } from "../api";
import { useAuth } from "../auth";
import { ConsentCard } from "../components/ConsentCard";
import { errorMessage, useI18n } from "../i18n";

interface Bubble {
  key: string;
  role: "user" | "assistant";
  content: string;
}

export function Chat() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    api<ChatMessage[]>("/chat/messages")
      .then((rows) => setMessages(rows.map((row) => ({ key: String(row.id), role: row.role, content: row.content }))))
      .catch(() => setError(t("common.error")));
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    const stamp = String(Date.now());
    const replyKey = `${stamp}-reply`;
    setInput("");
    setError(null);
    setBusy(true);
    setMessages((current) => [
      ...current,
      { key: stamp, role: "user", content: message },
      { key: replyKey, role: "assistant", content: "" },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await streamChat(message, lang, {
        signal: controller.signal,
        onText: (chunk) =>
          setMessages((current) =>
            current.map((bubble) =>
              bubble.key === replyKey ? { ...bubble, content: bubble.content + chunk } : bubble,
            ),
          ),
      });
    } catch (caught) {
      if (controller.signal.aborted) return;
      // На сервере неудачная пара не сохраняется, поэтому убираем её и возвращаем текст в поле ввода.
      setMessages((current) => current.filter((bubble) => bubble.key !== stamp && bubble.key !== replyKey));
      setInput(message);
      setError(errorMessage(t, caught instanceof ApiError ? caught.code : undefined));
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!window.confirm(t("chat.clearConfirm"))) return;
    try {
      await api("/chat/messages", { method: "DELETE" });
      setMessages([]);
    } catch {
      setError(t("common.error"));
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(input);
    }
  }

  const examples = [t("chat.example1"), t("chat.example2"), t("chat.example3")];

  return (
    <div className="page chat">
      <div className="section-head">
        <h1>{t("chat.title")}</h1>
        {messages.length > 0 && (
          <button type="button" className="link-button" disabled={busy} onClick={clear}>
            {t("chat.clear")}
          </button>
        )}
      </div>

      <div className="chat-log" aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-empty">
            <p className="muted">{t("chat.intro")}</p>
            <div className="chips">
              {examples.map((example) => (
                <button key={example} type="button" disabled={!user?.consent_at} onClick={() => send(example)}>
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((bubble) => (
          <div key={bubble.key} className={`bubble ${bubble.role}`}>
            {bubble.content || (
              <span className="typing" role="img" aria-label={t("common.loading")}>
                <i />
                <i />
                <i />
              </span>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {user?.consent_at ? (
        <>
          <form className="chat-form" onSubmit={onSubmit}>
            <textarea
              rows={2}
              maxLength={4000}
              aria-label={t("chat.placeholder")}
              placeholder={t("chat.placeholder")}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <button className="button primary" disabled={busy || !input.trim()}>
              {t("chat.send")}
            </button>
          </form>
          <p className="muted small">
            {t("chat.notice")} {t("chat.dataNotice")}
          </p>
        </>
      ) : (
        <ConsentCard />
      )}
    </div>
  );
}
