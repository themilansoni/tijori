"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatSession } from "firebase/ai";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "@/lib/auth-context";
import { buildFinanceSummary } from "@/lib/ai/finance-summary";
import { isAiConfigured, startFinanceChat } from "@/lib/ai/chat";
import { Button } from "@/components/ui/button";

type Message = { role: "user" | "ai" | "error"; text: string };

const CONSENT_KEY = "tijori-ai-consent";

const SUGGESTIONS = [
  "Where did I spend the most this month?",
  "Compare this month with last month",
  "Am I over any budget?",
  "Explain my FIRE numbers",
];

function explainError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  if (/app.?check|\b403\b/i.test(message))
    return `Google refused the request. Check the App Check setup for this site. (${message})`;
  if (/429|quota|exhausted/i.test(message)) return "The free limit is used up for now. Try again later.";
  return `Couldn't get an answer. (${message})`;
}

export default function AssistantPage() {
  const { user } = useAuth();
  const [consented, setConsented] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const chatRef = useRef<ChatSession | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const storageKey = `${CONSENT_KEY}:${user?.uid}`;

  useEffect(() => {
    setConsented(localStorage.getItem(storageKey) === "1");
  }, [storageKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  function setConsent(value: boolean) {
    if (value) localStorage.setItem(storageKey, "1");
    else localStorage.removeItem(storageKey);
    setConsented(value);
    clearChat();
  }

  function clearChat() {
    chatRef.current = null;
    setMessages([]);
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy || !user || !consented) return;
    setBusy(true);
    setInput("");
    setMessages((m) => [...m, { role: "user", text: question }, { role: "ai", text: "" }]);
    const setReply = (reply: Message) => setMessages((m) => [...m.slice(0, -1), reply]);

    try {
      chatRef.current ??= await startFinanceChat(await buildFinanceSummary(user.uid));
      const result = await chatRef.current.sendMessageStream(question);
      let answer = "";
      for await (const chunk of result.stream) {
        answer += chunk.text();
        setReply({ role: "ai", text: answer });
      }
    } catch (e) {
      setReply({ role: "error", text: explainError(e) });
    } finally {
      setBusy(false);
    }
  }

  if (consented === null) return null;

  // Google's reCAPTCHA check, which the AI needs, only works on the website, not inside the Android app.
  if (Capacitor.isNativePlatform()) {
    return (
      <div>
        <h1 className="text-2xl font-bold">AI Assistant</h1>
        <div className="mt-4 rounded-xl border border-border bg-surface p-5 text-[13.5px] text-muted">
          The assistant works on the website only for now.{" "}
          <a href="https://tijori-148e4.web.app/assistant" target="_blank" rel="noreferrer" className="font-medium text-accent">
            Open it in your browser
          </a>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">AI Assistant</h1>

      {!isAiConfigured ? (
        <div className="mt-4 rounded-xl border border-dashed border-border p-5 text-[13.5px] text-muted">
          The assistant isn&apos;t set up yet. It needs Firebase AI Logic turned on and a reCAPTCHA site key added to
          the app.
        </div>
      ) : !consented ? (
        <div className="mt-4 rounded-xl border border-border bg-surface p-5 text-[13.5px]">
          <p className="font-medium text-foreground">Before you start</p>
          <p className="mt-2 text-muted">
            When you send a message, a summary of your money data goes to Google&apos;s Gemini AI: balances,
            investments, loans, budgets, your FIRE plan, and each transaction&apos;s date, category and amount. Your
            email, the names of accounts, loans and investments, and descriptions and notes are not included.
          </p>
          <p className="mt-2 text-muted">
            This uses Google&apos;s free tier. Google may use what you send to improve its products, people at Google
            may read it, and Google&apos;s terms say not to send sensitive or personal information to it. What has
            been sent can&apos;t be taken back.
          </p>
          <div className="mt-4">
            <Button onClick={() => setConsent(true)}>I understand, turn it on</Button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-2 text-[12.5px] text-muted">
            Ask about your spending, budgets, loans or FIRE plan. AI can make mistakes — check important figures.
          </p>

          <div className="mt-4 flex flex-col gap-3">
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="rounded-full border border-border bg-surface px-3.5 py-2 text-[13px] text-muted transition hover:text-foreground"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[14px] ${
                  m.role === "user"
                    ? "self-end bg-accent text-accent-foreground"
                    : m.role === "error"
                    ? "self-start bg-danger/10 text-danger"
                    : "self-start border border-border bg-surface text-foreground"
                }`}
              >
                {m.text || "Thinking…"}
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="sticky bottom-0 mt-4 flex gap-2 bg-background py-3"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your money…"
              aria-label="Your question"
              maxLength={1000}
              className="min-w-0 flex-1 rounded-[10px] border border-border bg-surface px-3.5 py-2.5 text-[14px] text-foreground outline-none focus:border-accent"
            />
            <Button type="submit" disabled={busy || !input.trim()}>
              Send
            </Button>
          </form>

          <div className="flex gap-4 text-[12.5px] text-muted">
            <button type="button" onClick={clearChat} disabled={busy} className="transition hover:text-foreground">
              New chat
            </button>
            <button type="button" onClick={() => setConsent(false)} disabled={busy} className="transition hover:text-foreground">
              Turn off AI
            </button>
          </div>
        </>
      )}
    </div>
  );
}
