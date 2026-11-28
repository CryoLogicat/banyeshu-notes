import type { ReactNode } from "react";
import katex from "katex";

function renderKatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return expr;
  }
}

function inline(text: string): ReactNode[] {
  const tokens = text.split(
    /(`[^`]+`|\\\([^)]+\\\)|\$(?!\s)(?:[^$\n]|\\\$)*?(?<!\s)\$|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g,
  );

  return tokens.filter(Boolean).map((token, index) => {
    if (token.startsWith("`") && token.endsWith("`")) {
      return <code key={index}>{token.slice(1, -1)}</code>;
    }
    if (token.startsWith("\\(") && token.endsWith("\\)")) {
      return (
        <span
          key={index}
          className="math-inline"
          dangerouslySetInnerHTML={{ __html: renderKatex(token.slice(2, -2), false) }}
        />
      );
    }
    if (token.startsWith("$") && token.endsWith("$") && token.length >= 2) {
      return (
        <span
          key={index}
          className="math-inline"
          dangerouslySetInnerHTML={{ __html: renderKatex(token.slice(1, -1), false) }}
        />
      );
    }
    if (token.startsWith("**") && token.endsWith("**")) {
      return <strong key={index}>{token.slice(2, -2)}</strong>;
    }
    const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link && /^(https?:\/\/|\/)/.test(link[2])) {
      return (
        <a href={link[2]} key={index}>
          {link[1]}
        </a>
      );
    }
    return token;
  });
}

export function Markdown({ source }: { source: string }) {
  const lines = source.replaceAll("\r\n", "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) {
      index += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const language = trimmed.slice(3).trim();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        code.push(lines[index++]);
      }
      index += 1;
      blocks.push(
        <pre key={blocks.length}>
          <code data-language={language || undefined}>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // Single-line block math: $$ ... $$ or \[ ... \]
    if (
      (trimmed.startsWith("$$") && trimmed.endsWith("$$") && trimmed.length > 4) ||
      (trimmed.startsWith("\\[") && trimmed.endsWith("\\]") && trimmed.length > 4)
    ) {
      const expr = trimmed.slice(2, -2);
      blocks.push(
        <div
          key={blocks.length}
          className="math-block"
          dangerouslySetInnerHTML={{ __html: renderKatex(expr, true) }}
        />,
      );
      index += 1;
      continue;
    }

    // Multi-line block math: $$ ... $$ or \[ ... \]
    if (trimmed === "$$" || trimmed === "\\[") {
      const closer = trimmed === "$$" ? "$$" : "\\]";
      const mathLines: string[] = [];
      index += 1;
      while (index < lines.length && lines[index].trim() !== closer) {
        mathLines.push(lines[index++]);
      }
      index += 1;
      blocks.push(
        <div
          key={blocks.length}
          className="math-block"
          dangerouslySetInnerHTML={{ __html: renderKatex(mathLines.join("\n"), true) }}
        />,
      );
      continue;
    }

    if (trimmed === "---" || trimmed === "***") {
      blocks.push(<hr key={blocks.length} />);
      index += 1;
      continue;
    }

    if (line.startsWith("## ")) {
      blocks.push(<h2 key={blocks.length}>{inline(line.slice(3))}</h2>);
      index += 1;
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push(<h3 key={blocks.length}>{inline(line.slice(4))}</h3>);
      index += 1;
      continue;
    }
    if (line.startsWith("> ")) {
      blocks.push(<blockquote key={blocks.length}>{inline(line.slice(2))}</blockquote>);
      index += 1;
      continue;
    }

    if (/^- /.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^- /.test(lines[index])) {
        items.push(lines[index++].slice(2));
      }
      blocks.push(
        <ul key={blocks.length}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{inline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\. /.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\. /.test(lines[index])) {
        items.push(lines[index++].replace(/^\d+\. /, ""));
      }
      blocks.push(
        <ol key={blocks.length}>
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{inline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{2,3} |```|> |- |\d+\. |\$\$|\\\[|---|\*\*\*)/.test(lines[index].trim())
    ) {
      paragraph.push(lines[index++]);
    }
    blocks.push(<p key={blocks.length}>{inline(paragraph.join(" "))}</p>);
  }

  return <div className="markdown">{blocks}</div>;
}
