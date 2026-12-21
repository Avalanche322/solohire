"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

/** Copies a text, for forms that take no files. */
export function CopyText({ text }: { text: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 2500);
    return () => clearTimeout(timer);
  }, [result]);
  const copy = () => navigator.clipboard.writeText(text).then(() => setResult("copied"), () => setResult("failed"));
  return (
    <>
      <Button type="button" variant="outline" onClick={copy}>{result === "copied" ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}{result === "copied" ? "Copied" : result === "failed" ? "Couldn’t copy" : "Copy text"}</Button>
      <span role="status" className="sr-only">{result === "copied" ? "The letter is copied" : result === "failed" ? "The letter couldn’t be copied" : ""}</span>
    </>
  );
}
