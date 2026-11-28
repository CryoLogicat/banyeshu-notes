"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Markdown } from "../../components/Markdown";
import { ThemeToggle } from "../../components/ThemeToggle";
import {
  decryptSecret,
  encryptSecret,
  fetchRemotePostContent,
  listRemotePosts,
  publishPostToGitHub,
  sha256Hex,
  type RemotePostItem,
} from "../../lib/editor-crypto";

const STORAGE_PASS_HASH = "banyeshu_editor_pass_hash";
const STORAGE_ENC_TOKEN = "banyeshu_editor_enc_token";
const STORAGE_DRAFT = "banyeshu_editor_draft_v1";
const BUILD_PASS_HASH = process.env.NEXT_PUBLIC_EDITOR_PASS_HASH?.trim() || "";

type DraftState = {
  title: string;
  slug: string;
  category: string;
  date: string;
  description: string;
  content: string;
};

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function estimateReadingTime(text: string): number {
  const chars = text.replace(/\s+/g, "").length;
  return Math.max(1, Math.ceil(chars / 350));
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseFrontmatter(raw: string): Partial<DraftState> {
  const normalized = raw.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    return { content: normalized.trim() };
  }
  const meta: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return {
    title: meta.title || "",
    slug: meta.slug || "",
    category: meta.category || "人工智能",
    date: meta.date || todayISO(),
    description: meta.description || "",
    content: match[2].trim(),
  };
}

export default function WritePage() {
  const [unlocked, setUnlocked] = useState(false);
  const [hasStoredPass, setHasStoredPass] = useState<boolean | null>(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [confirmInput, setConfirmInput] = useState("");
  const [sessionPassword, setSessionPassword] = useState("");
  const [authError, setAuthError] = useState("");

  const [githubToken, setGithubToken] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [syncHomepage, setSyncHomepage] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [remotePosts, setRemotePosts] = useState<RemotePostItem[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);

  const [draft, setDraft] = useState<DraftState>({
    title: "",
    slug: "",
    category: "人工智能",
    date: todayISO(),
    description: "",
    content: "## 引言\n\n在这里开始写作...\n",
  });

  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    try {
      const storedHash = localStorage.getItem(STORAGE_PASS_HASH);
      setHasStoredPass(Boolean(BUILD_PASS_HASH || storedHash));

      const savedDraft = localStorage.getItem(STORAGE_DRAFT);
      if (savedDraft) {
        setDraft((prev) => ({ ...prev, ...JSON.parse(savedDraft) }));
      }
    } catch {
      setHasStoredPass(Boolean(BUILD_PASS_HASH));
    }
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    try {
      localStorage.setItem(STORAGE_DRAFT, JSON.stringify(draft));
    } catch {}
  }, [draft, unlocked]);

  const readingTime = useMemo(() => estimateReadingTime(draft.content), [draft.content]);

  const effectiveSlug = useMemo(() => {
    const raw = slugify(draft.slug) || slugify(draft.title);
    if (!raw) return `note-${draft.date}`;
    return draft.slug.trim() ? raw : `${raw}-${draft.date}`;
  }, [draft.slug, draft.title, draft.date]);

  const fullMarkdown = useMemo(() => {
    return [
      "---",
      `title: ${draft.title.trim() || "未命名笔记"}`,
      `slug: ${effectiveSlug}`,
      `description: ${draft.description.trim() || "个人学习笔记"}`,
      `date: ${draft.date || todayISO()}`,
      `category: ${draft.category.trim() || "随笔"}`,
      `readingTime: ${readingTime}`,
      "---",
      "",
      draft.content.trim(),
      "",
    ].join("\n");
  }, [draft, effectiveSlug, readingTime]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");

    if (!passwordInput.trim()) {
      setAuthError("请输入密码");
      return;
    }

    try {
      const targetHash = BUILD_PASS_HASH || localStorage.getItem(STORAGE_PASS_HASH) || "";

      if (!targetHash) {
        if (passwordInput.length < 4) {
          setAuthError("密码长度至少为 4 位");
          return;
        }
        if (passwordInput !== confirmInput) {
          setAuthError("两次输入的密码不一致");
          return;
        }
        const newHash = await sha256Hex(passwordInput);
        localStorage.setItem(STORAGE_PASS_HASH, newHash);
        setHasStoredPass(true);
        setSessionPassword(passwordInput);
        setUnlocked(true);
        setPasswordInput("");
        setConfirmInput("");
        return;
      }

      const enteredHash = await sha256Hex(passwordInput);
      if (enteredHash !== targetHash) {
        setAuthError("密码不正确");
        return;
      }

      const encToken = localStorage.getItem(STORAGE_ENC_TOKEN);
      if (encToken) {
        try {
          const decrypted = await decryptSecret(encToken, passwordInput);
          setGithubToken(decrypted);
        } catch {
          setGithubToken("");
        }
      }

      setSessionPassword(passwordInput);
      setUnlocked(true);
      setPasswordInput("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "解锁失败");
    }
  }

  function handleLock() {
    setUnlocked(false);
    setSessionPassword("");
    setGithubToken("");
    setStatusMsg(null);
  }

  async function handleSaveToken(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) return;
    try {
      const encrypted = await encryptSecret(cleaned, sessionPassword);
      localStorage.setItem(STORAGE_ENC_TOKEN, encrypted);
      setGithubToken(cleaned);
      setTokenInput("");
      setShowSettings(false);
      setStatusMsg({ type: "ok", text: "GitHub Token 已使用你的密码加密保存在本地浏览器。" });
    } catch (err) {
      setStatusMsg({ type: "err", text: err instanceof Error ? err.message : "保存 Token 失败" });
    }
  }

  function handleClearToken() {
    localStorage.removeItem(STORAGE_ENC_TOKEN);
    setGithubToken("");
    setStatusMsg({ type: "ok", text: "已清除本地保存的 GitHub Token。" });
  }

  function handleResetPassword() {
    if (BUILD_PASS_HASH) {
      setStatusMsg({ type: "err", text: "当前密码由构建环境变量锁定，请在本地环境变量修改。" });
      return;
    }
    localStorage.removeItem(STORAGE_PASS_HASH);
    localStorage.removeItem(STORAGE_ENC_TOKEN);
    setHasStoredPass(false);
    handleLock();
  }

  function handleImportFile(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const parsed = parseFrontmatter(text);
      setDraft((prev) => ({
        title: parsed.title ?? (prev.title || file.name.replace(/\.md$/i, "")),
        slug: parsed.slug ?? (prev.slug || file.name.replace(/\.md$/i, "")),
        category: parsed.category ?? prev.category,
        date: parsed.date ?? prev.date,
        description: parsed.description ?? prev.description,
        content: parsed.content ?? text,
      }));
      setStatusMsg({ type: "ok", text: `已导入文件：${file.name}` });
    };
    reader.readAsText(file, "utf-8");
  }

  function handleDownloadMarkdown() {
    const blob = new Blob([fullMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${effectiveSlug}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleLoadRemoteList() {
    if (!githubToken) {
      setShowSettings(true);
      setStatusMsg({ type: "err", text: "请先配置 GitHub Token 后再加载线上文章。" });
      return;
    }
    setLoadingRemote(true);
    try {
      const items = await listRemotePosts(githubToken);
      setRemotePosts(items);
      setStatusMsg({ type: "ok", text: `已加载 ${items.length} 篇线上文章。` });
    } catch (err) {
      setStatusMsg({ type: "err", text: err instanceof Error ? err.message : "获取文章列表失败" });
    } finally {
      setLoadingRemote(false);
    }
  }

  async function handleSelectRemotePost(path: string) {
    if (!githubToken) return;
    setLoadingRemote(true);
    try {
      const raw = await fetchRemotePostContent(githubToken, path);
      const parsed = parseFrontmatter(raw);
      setDraft((prev) => ({
        title: parsed.title ?? prev.title,
        slug: parsed.slug ?? path.split("/").pop()?.replace(/\.md$/i, "") ?? prev.slug,
        category: parsed.category ?? prev.category,
        date: parsed.date ?? prev.date,
        description: parsed.description ?? prev.description,
        content: parsed.content ?? raw,
      }));
      setStatusMsg({ type: "ok", text: `已载入线上文章：${path}` });
    } catch (err) {
      setStatusMsg({ type: "err", text: err instanceof Error ? err.message : "读取文章失败" });
    } finally {
      setLoadingRemote(false);
    }
  }

  async function handlePublish() {
    if (!draft.title.trim()) {
      setStatusMsg({ type: "err", text: "请先填写文章标题。" });
      return;
    }
    if (!githubToken) {
      setShowSettings(true);
      setStatusMsg({ type: "err", text: "请先在「GitHub 配置」中填入 Personal Access Token。" });
      return;
    }

    setPublishing(true);
    setStatusMsg(null);
    try {
      const res = await publishPostToGitHub({
        token: githubToken,
        fileName: `${effectiveSlug}.md`,
        markdownWithFrontmatter: fullMarkdown,
        commitMessage: `Publish note: ${draft.title.trim()}`,
        syncHomepage,
      });

      if (res.homepageSynced) {
        setStatusMsg({
          type: "ok",
          text: `已发布到 GitHub（${res.blogCommitSha.slice(0, 7)}），并已同步触发博客自动部署！约 1–2 分钟后生效。`,
        });
      } else if (res.syncError) {
        setStatusMsg({
          type: "ok",
          text: `文章已提交到博客仓库（${res.blogCommitSha.slice(0, 7)}），但自动同步主页失败：${res.syncError}`,
        });
      } else {
        setStatusMsg({
          type: "ok",
          text: `文章已提交到博客仓库（${res.blogCommitSha.slice(0, 7)}）。`,
        });
      }
    } catch (err) {
      setStatusMsg({ type: "err", text: err instanceof Error ? err.message : "发布失败" });
    } finally {
      setPublishing(false);
    }
  }

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <Link className="brand" href="/" aria-label="半页书首页">
            <span className="brand-mark" aria-hidden="true">半</span>
            <span>半页书</span>
            <span className="brand-sub">写作台</span>
          </Link>

          <div className="nav-right">
            <Link className="back-link" href="/">← 返回博客</Link>
            {unlocked && (
              <button type="button" className="theme-toggle" onClick={handleLock}>
                锁定
              </button>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      {!unlocked ? (
        <main className="lock-shell">
          <form className="lock-card" onSubmit={handleUnlock}>
            <span className="pill accent">PROTECTED WORKSPACE</span>
            <h1>{hasStoredPass ? "输入密码进入写作台" : "首次使用 · 设置写作密码"}</h1>
            <p className="lock-desc">
              {hasStoredPass
                ? "验证密码后可撰写文章、上传 Markdown 文件，并解密本地保存的 GitHub 发布凭证。"
                : "设置一个本地管理密码，用于保护写作台并加密存储你的 GitHub 发布 Token。"}
            </p>

            <label className="field">
              <span>管理密码</span>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="请输入密码"
                autoFocus
              />
            </label>

            {hasStoredPass === false && (
              <label className="field">
                <span>确认密码</span>
                <input
                  type="password"
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                  placeholder="再次输入密码"
                />
              </label>
            )}

            {authError && <p className="form-error">{authError}</p>}

            <button type="submit" className="btn-primary" style={{ width: "100%", marginTop: "8px" }}>
              {hasStoredPass ? "解锁写作台" : "设置密码并进入"}
            </button>
          </form>
        </main>
      ) : (
        <main className="write-shell">
          <div className="write-toolbar">
            <div className="toolbar-left">
              <label className="btn-ghost" style={{ cursor: "pointer" }}>
                导入 .md 文件
                <input
                  type="file"
                  accept=".md,.markdown,text/markdown,text/plain"
                  hidden
                  onChange={(e) => handleImportFile(e.target.files?.[0])}
                />
              </label>
              <button type="button" className="btn-ghost" onClick={handleLoadRemoteList} disabled={loadingRemote}>
                {loadingRemote ? "加载中..." : "加载线上文章"}
              </button>
              <button type="button" className="btn-ghost" onClick={handleDownloadMarkdown}>
                下载 .md
              </button>
              <button type="button" className="btn-ghost" onClick={() => setShowSettings((v) => !v)}>
                {githubToken ? "GitHub 已连接 ✓" : "GitHub 配置"}
              </button>
            </div>

            <button type="button" className="btn-primary" onClick={handlePublish} disabled={publishing}>
              {publishing ? "发布中..." : "发布到 GitHub"}
            </button>
          </div>

          {statusMsg && (
            <div className={`status-banner ${statusMsg.type}`}>
              {statusMsg.text}
            </div>
          )}

          {showSettings && (
            <div className="settings-panel">
              <div className="settings-head">
                <div>
                  <h3>GitHub 发布凭证（AES-GCM 加密保存）</h3>
                  <p>
                    建议使用 Fine-grained PAT，授予 <code>banyeshu-notes</code> 与{" "}
                    <code>qunyaodu.github.io</code> 的 <strong>Contents: Read and write</strong> 权限。
                  </p>
                </div>
                {!BUILD_PASS_HASH && (
                  <button type="button" className="btn-ghost" onClick={handleResetPassword}>
                    重置本地密码
                  </button>
                )}
              </div>

              <form className="settings-form" onSubmit={handleSaveToken}>
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder={githubToken ? "已保存 Token（输入新 Token 可覆盖）" : "粘贴 github_pat_..."}
                />
                <button type="submit" className="btn-primary">加密保存</button>
                {githubToken && (
                  <button type="button" className="btn-ghost" onClick={handleClearToken}>
                    清除 Token
                  </button>
                )}
              </form>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={syncHomepage}
                  onChange={(e) => setSyncHomepage(e.target.checked)}
                />
                <span>发布时自动更新 <code>qunyaodu.github.io/.blog-source-sha</code> 以触发线上部署</span>
              </label>
            </div>
          )}

          {remotePosts.length > 0 && (
            <div className="remote-list">
              <span className="remote-label">线上文章：</span>
              {remotePosts.map((item) => (
                <button
                  type="button"
                  key={item.path}
                  className="tag"
                  style={{ cursor: "pointer" }}
                  onClick={() => handleSelectRemotePost(item.path)}
                >
                  {item.name}
                </button>
              ))}
            </div>
          )}

          <div className="meta-grid">
            <label className="field">
              <span>文章标题</span>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="例如：Transformer 位置编码笔记"
              />
            </label>
            <label className="field">
              <span>URL Slug（文件名）</span>
              <input
                type="text"
                value={draft.slug}
                onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                placeholder={effectiveSlug}
              />
            </label>
            <label className="field">
              <span>分类</span>
              <input
                type="text"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                placeholder="人工智能"
              />
            </label>
            <label className="field">
              <span>日期</span>
              <input
                type="date"
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              />
            </label>
            <label className="field field-wide">
              <span>摘要（Description）</span>
              <input
                type="text"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="一句话概括这篇文章的核心内容..."
              />
            </label>
          </div>

          <div
            className="write-grid"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleImportFile(e.dataTransfer.files?.[0]);
            }}
          >
            <div className="editor-pane">
              <div className="pane-header">
                <span>MARKDOWN 源码（支持拖拽 .md 文件到此）</span>
                <span>约 {readingTime} 分钟阅读</span>
              </div>
              <textarea
                value={draft.content}
                onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                placeholder="在这里撰写 Markdown 内容..."
                spellCheck={false}
              />
            </div>

            <div className="preview-pane">
              <div className="pane-header">
                <span>实时预览</span>
                <span>{effectiveSlug}.md</span>
              </div>
              <div className="preview-body">
                <h1 className="preview-title">{draft.title || "未命名笔记"}</h1>
                <Markdown source={draft.content} />
              </div>
            </div>
          </div>
        </main>
      )}
    </>
  );
}
