// Reads a private text file (e.g. a Disk Recovery session log) as a formatted page:
// /log-viewer?uri=private/<id>/<name>&name=<file name>. Markdown logs get headings, lists and
// boxed command output; JSON is pretty-printed; anything else is shown as plain text.
// Staff only (it sits inside the signed-in app); the file itself is fetched through a short-lived signed link.
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Loader2, Download, Printer, FileText, Code2, Search } from "lucide-react";

const MD = {
  h1: (p) => <h1 className="text-2xl font-bold mt-2 mb-4 pb-2 border-b border-border" {...p} />,
  h2: (p) => <h2 className="text-xl font-semibold mt-8 mb-3 pb-1 border-b border-border text-teal-700 dark:text-teal-300" {...p} />,
  h3: (p) => <h3 className="text-base font-semibold mt-5 mb-2" {...p} />,
  h4: (p) => <h4 className="text-sm font-semibold mt-4 mb-1" {...p} />,
  p: (p) => <p className="my-2 leading-relaxed" {...p} />,
  ul: (p) => <ul className="my-2 pl-6 list-disc space-y-1" {...p} />,
  ol: (p) => <ol className="my-2 pl-6 list-decimal space-y-1" {...p} />,
  li: (p) => <li className="leading-relaxed" {...p} />,
  strong: (p) => <strong className="font-semibold text-foreground" {...p} />,
  em: (p) => <em className="italic" {...p} />,
  hr: () => <hr className="my-6 border-border" />,
  blockquote: (p) => <blockquote className="my-3 border-l-4 border-border pl-3 text-muted-foreground" {...p} />,
  a: ({ node, ...p }) => <a className="text-blue-600 dark:text-blue-400 underline" target="_blank" rel="noopener noreferrer" {...p} />,
  // Command output: a scrollable box. Inline `code` gets a light tint.
  pre: (p) => <pre className="my-3 rounded-md border border-border bg-muted/60 p-3 overflow-x-auto text-[12.5px] leading-snug font-mono whitespace-pre [&_code]:bg-transparent [&_code]:p-0 print:whitespace-pre-wrap" {...p} />,
  code: ({ node, className, ...p }) => <code className={`font-mono text-[0.9em] rounded bg-muted px-1 py-0.5 ${className || ""}`} {...p} />,
};

// Logs are written line by line, so keep single line breaks (Markdown would join them),
// except inside ``` blocks and before list items, headings and blank lines.
function keepLineBreaks(md) {
  return md.replace(/\r\n/g, "\n").split(/(^```[^\n]*\n[\s\S]*?^```[ \t]*$)/m)
    .map((part, i) => (i % 2 ? part : part.replace(/([^\n])\n(?!\n|\s*([-*+]|\d+\.)\s|#|```)/g, "$1  \n")))
    .join("");
}

export default function LogViewer() {
  const [params] = useSearchParams();
  const uri = params.get("uri") || "";
  const name = params.get("name") || uri.split("/").pop() || "file";
  const [text, setText] = useState(null);
  const [error, setError] = useState("");
  const [raw, setRaw] = useState(false);
  const [find, setFind] = useState("");
  const kind = /\.json$/i.test(name) ? "json" : /\.(md|markdown)$/i.test(name) ? "md" : "text";

  useEffect(() => { document.title = name; }, [name]);

  useEffect(() => {
    if (!/^private\/[A-Za-z0-9]+\/[^/]+$/.test(uri)) { setError("This link doesn't point to a stored file."); return; }
    (async () => {
      try {
        const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: uri, expires_in: 120 });
        // Same host as this page (the signed link names the public host; /files/ works on both).
        const u = new URL(signed_url);
        const r = await fetch(u.pathname + u.search, { credentials: "same-origin" });
        if (!r.ok) throw new Error(r.status === 404 ? "File not found" : `Couldn't load the file (${r.status})`);
        setText(await r.text());
      } catch (e) {
        setError(e?.message || "Couldn't load the file");
      }
    })();
  }, [uri]);

  const shown = useMemo(() => {
    if (text == null || kind !== "json") return text;
    try { return JSON.stringify(JSON.parse(text.replace(/^﻿/, "")), null, 2); } catch { return text; }
  }, [text, kind]);

  const matches = useMemo(() => {
    if (!find.trim() || shown == null) return null;
    const q = find.trim().toLowerCase();
    return shown.split("\n").map((line, i) => ({ line, n: i + 1 })).filter((l) => l.line.toLowerCase().includes(q));
  }, [find, shown]);

  const download = () => {
    const blob = new Blob([text ?? ""], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur print:hidden">
        <div className="mx-auto max-w-5xl px-4 py-2 flex flex-wrap items-center gap-2">
          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className="font-mono text-sm font-medium break-all mr-auto">{name}</span>
          <div className="relative">
            <Search className="h-3.5 w-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find lines…"
              className="h-8 w-44 rounded-md border border-input bg-background pl-7 pr-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring" />
          </div>
          {kind === "md" && (
            <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={() => setRaw(!raw)}>
              <Code2 className="h-3.5 w-3.5" /> {raw ? "Formatted" : "Plain text"}
            </Button>
          )}
          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={() => window.print()} disabled={text == null}>
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={download} disabled={text == null}>
            <Download className="h-3.5 w-3.5" /> Download
          </Button>
        </div>
      </div>

      <main className="mx-auto max-w-5xl px-4 py-6 text-sm">
        {error ? <p className="text-red-600 dark:text-red-400">{error}</p>
          : text == null ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          : matches ? (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground mb-2">{matches.length} line{matches.length === 1 ? "" : "s"} containing “{find.trim()}”</p>
              {matches.map((m) => (
                <div key={m.n} className="flex gap-3 font-mono text-[12.5px]">
                  <span className="w-10 shrink-0 text-right text-muted-foreground select-none">{m.n}</span>
                  <span className="whitespace-pre-wrap break-words">{m.line}</span>
                </div>
              ))}
            </div>
          )
          : kind === "md" && !raw ? <article><ReactMarkdown components={MD}>{keepLineBreaks(text)}</ReactMarkdown></article>
          : <pre className="font-mono text-[12.5px] leading-snug whitespace-pre-wrap break-words">{shown}</pre>}
      </main>
    </div>
  );
}
