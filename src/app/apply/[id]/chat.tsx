"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

import { retryMessage, sendMessage } from "../actions";
import { unsaved } from "./unsaved";

type Props = {
  /** Null until the document is written. */
  documentId: string | null;
  name: "resume" | "letter";
  messages: { id: string; mine: boolean; text: string; changed: boolean }[];
  busy: boolean;
  /** What Claude is doing, or why it waits. */
  status: string | null;
  error: string | null;
};

const TIPS = {
  resume: ["Tailor the summary to this posting", "Make the summary shorter", "Put the most relevant skills first", "Make the points shorter", "Fit the job titles to this posting", "Fix the grammar"],
  letter: ["Make it shorter", "Make it less formal", "Say more clearly why I fit", "Rewrite the opening", "Fix the grammar"],
} as const;

/** Requests to Claude about one document, and questions about its job; every answer that changes the document makes a new version. */
export function Chat({ documentId, name, messages, busy, status, error }: Props) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, start] = useTransition();
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages.length, status]);

  const lines = text.split("\n");
  /** A tip goes into the box as a line of its own, and a second press takes it out. */
  const toggle = (tip: string) => {
    setText((lines.includes(tip) ? lines.filter((line) => line !== tip) : [...lines.filter((line, index) => line || index < lines.length - 1), tip]).join("\n"));
    setProblem(null);
    box.current?.focus();
  };

  const blocked = !documentId || busy || sending;
  const send = () => {
    if (blocked || !text.trim()) return;
    if (unsaved.has(documentId)) return setProblem("You have edits by hand that aren’t saved. Save them first, so they aren’t lost.");
    setProblem(null);
    start(async () => {
      const result = await sendMessage(documentId, text);
      if (result.error) setProblem(result.error);
      else setText("");
    });
  };

  return (
    <Card className="gap-0 overflow-hidden py-0 lg:h-full">
      <h2 className="border-b px-4 py-3 font-medium">Ask Claude about the job or the {name}</h2>
      <div ref={log} role="log" aria-label={`Chat about the ${name}`} tabIndex={0} className="relative min-h-40 flex-1 space-y-3 overflow-y-auto p-4 text-sm max-lg:max-h-96">
        {messages.length === 0 && <p className="text-muted-foreground">Ask for a change, or paste a question from the employer to get an answer from your experience. Claude uses only facts from your profile. Each message is one request to your Claude plan.</p>}
        {messages.map((message) => (
          <div key={message.id} className={message.mine ? "ml-8 rounded-lg bg-accent px-3 py-2 text-accent-foreground" : "mr-4"}>
            <span className="sr-only">{message.mine ? "You: " : "Claude: "}</span>
            <p className="break-words whitespace-pre-line">{message.text}</p>
            {!message.mine && <p className="mt-0.5 text-xs text-muted-foreground">{message.changed ? "Saved as a new version" : "Nothing changed"}</p>}
          </div>
        ))}
        {status && <p className="text-muted-foreground">{status}</p>}
        {error && documentId && (
          <div role="alert" className="text-destructive">
            <p className="break-words">{error}</p>
            <Button type="button" variant="link" className="h-auto p-0" disabled={sending} onClick={() => start(() => retryMessage(documentId))}>Try again</Button>
          </div>
        )}
        {!status && (
          <div role="group" aria-label={`Ready requests about the ${name}`} className="mr-4 flex flex-wrap gap-1.5 pt-1">
            {TIPS[name].map((tip) => (
              <Button key={tip} type="button" variant="outline" size="sm" aria-pressed={lines.includes(tip)} disabled={!documentId} className="h-7 rounded-full px-2.5 text-xs font-normal aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground dark:aria-pressed:border-primary dark:aria-pressed:bg-accent" onClick={() => toggle(tip)}>{tip}</Button>
            ))}
          </div>
        )}
      </div>
      <form className="space-y-2 border-t p-3" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <Textarea
          ref={box}
          aria-label={`A change to the ${name}, or a question about the job`} className="max-h-40 min-h-16" maxLength={4000} value={text} disabled={!documentId}
          placeholder={documentId ? "A change, or a question about this job" : "You can ask for changes once it’s written."}
          onChange={(event) => { setText(event.target.value); setProblem(null); }}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }}
        />
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">Enter sends, Shift+Enter starts a line</span>
          <Button disabled={blocked || !text.trim()}>{sending ? "Sending…" : "Send"}</Button>
        </div>
      </form>
    </Card>
  );
}
