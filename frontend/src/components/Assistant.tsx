import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bot, LoaderCircle, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { askAssistant, type AssistantMessage } from "../services/api";

const greeting: AssistantMessage = {
  role: "assistant",
  content: "Hi, I’m CrystalForge Assistant. Ask me about a material, a voltage prediction, or how the project works.",
};

export default function Assistant({ hasCompare = false }: { hasCompare?: boolean }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([greeting]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const location = useLocation();
  const catalogId = location.pathname.match(/^\/materials\/(cf-\d{5})$/)?.[1];
  const queryId = new URLSearchParams(location.search).get("id");
  const materialId = catalogId || (queryId && /^cf-\d{5}$/.test(queryId) ? queryId : undefined);

  useEffect(() => {
    setMessages([greeting]);
    setError("");
  }, [materialId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy, open]);

  async function sendMessage(value: string) {
    const text = value.trim();
    if (!text || busy || !user) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next.slice(-30));
    setDraft("");
    setError("");
    setBusy(true);
    try {
      const history = next.slice(1).slice(-10);
      const result = await askAssistant(history, materialId);
      setMessages((current) => [...current, { role: "assistant" as const, content: result.answer }].slice(-30));
    } catch (reason: any) {
      setError(reason?.message || "The assistant could not answer right now.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  if (!open) {
    return (
      <button
        type="button"
        className={`assistant-launcher${hasCompare ? " above-compare" : ""}`}
        aria-label="Open CrystalForge Assistant"
        aria-haspopup="dialog"
        title="Ask CrystalForge"
        onClick={() => setOpen(true)}
      >
        <MessageCircle size={19} />
      </button>
    );
  }

  return (
    <section className={`assistant-panel${hasCompare ? " above-compare" : ""}`} role="dialog" aria-label="CrystalForge Assistant">
      <header className="assistant-header">
        <div className="assistant-heading-icon"><Sparkles size={18} /></div>
        <div className="assistant-heading-copy">
          <strong>CrystalForge Assistant</strong>
          <span>{materialId ? `Context: ${materialId}` : "Materials research helper"}</span>
        </div>
        <button className="assistant-close" type="button" aria-label="Close assistant" onClick={() => setOpen(false)}>
          <X size={18} />
        </button>
      </header>

      {!user ? (
        <div className="assistant-signin">
          <div className="assistant-empty-icon"><Bot size={24} /></div>
          <h2>Sign in to chat</h2>
          <p>Sign in to ask questions about materials and predictions.</p>
          <Link className="button" to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`}>
            Sign in to continue
          </Link>
        </div>
      ) : (
        <>
          <div className="assistant-messages" role="log" aria-live="polite" aria-relevant="additions text">
            {messages.map((message, index) => (
              <div className={`assistant-message ${message.role}`} key={`${index}-${message.role}`}>
                {message.role === "assistant" && <span className="assistant-avatar"><Sparkles size={13} /></span>}
                <p>{message.content}</p>
              </div>
            ))}
            {messages.length === 1 && (
              <div className="assistant-prompts">
                <span>Try asking</span>
                {(materialId ? ["Explain this material", "What does its voltage interval mean?"] : ["How does a voltage prediction work?", "Explain MAE in simple terms."]).map((prompt) => (
                  <button key={prompt} type="button" disabled={busy} onClick={() => void sendMessage(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
            )}
            {busy && <div className="assistant-thinking"><LoaderCircle size={15} className="assistant-spinner" /> Thinking…</div>}
            <div ref={endRef} />
          </div>
          {error && <p className="assistant-error" role="alert">{error}</p>}
          <form className="assistant-compose" onSubmit={submit}>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask about materials or predictions…"
              aria-label="Message CrystalForge Assistant"
              rows={2}
              maxLength={1200}
              disabled={busy}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage(draft);
                }
              }}
            />
            <button type="submit" aria-label="Send message" disabled={busy || !draft.trim()}>
              {busy ? <LoaderCircle size={17} className="assistant-spinner" /> : <Send size={17} />}
            </button>
          </form>
          <p className="assistant-privacy">Sent to Gemini for a reply; CrystalForge doesn’t save this chat. Don’t share passwords or secrets.</p>
        </>
      )}
    </section>
  );
}
