const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    TEXT_ENCODER.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt.buffer as ArrayBuffer,
      iterations: 100_000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptSecret(plainText: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    TEXT_ENCODER.encode(plainText),
  );
  return JSON.stringify({
    s: toBase64(salt),
    i: toBase64(iv),
    c: toBase64(new Uint8Array(cipherBuffer)),
  });
}

export async function decryptSecret(payload: string, password: string): Promise<string> {
  const parsed = JSON.parse(payload) as { s: string; i: string; c: string };
  const salt = fromBase64(parsed.s);
  const iv = fromBase64(parsed.i);
  const cipher = fromBase64(parsed.c);
  const key = await deriveAesKey(password, salt);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    cipher.buffer as ArrayBuffer,
  );
  return TEXT_DECODER.decode(plainBuffer);
}

export type RemotePostItem = {
  name: string;
  path: string;
  sha: string;
};

async function githubRequest(url: string, token: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { message?: string }).message || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export async function listRemotePosts(token: string): Promise<RemotePostItem[]> {
  const data = (await githubRequest(
    "https://api.github.com/repos/CryoLogicat/banyeshu-notes/contents/content/posts?ref=main",
    token,
  )) as Array<{ name: string; path: string; sha: string; type: string }>;

  return data
    .filter((item) => item.type === "file" && item.name.endsWith(".md"))
    .map((item) => ({ name: item.name, path: item.path, sha: item.sha }));
}

export async function fetchRemotePostContent(token: string, path: string): Promise<string> {
  const data = (await githubRequest(
    `https://api.github.com/repos/CryoLogicat/banyeshu-notes/contents/${encodeURIComponent(path).replaceAll("%2F", "/")}?ref=main`,
    token,
  )) as { content: string };
  return TEXT_DECODER.decode(fromBase64(data.content));
}

export async function publishPostToGitHub(params: {
  token: string;
  fileName: string;
  markdownWithFrontmatter: string;
  commitMessage: string;
  syncHomepage: boolean;
}): Promise<{ blogCommitSha: string; homepageSynced: boolean; syncError?: string }> {
  const { token, fileName, markdownWithFrontmatter, commitMessage, syncHomepage } = params;
  const safeFileName = fileName.endsWith(".md") ? fileName : `${fileName}.md`;
  const blogFileUrl = `https://api.github.com/repos/CryoLogicat/banyeshu-notes/contents/content/posts/${encodeURIComponent(safeFileName)}`;

  let existingSha: string | undefined;
  try {
    const existing = (await githubRequest(`${blogFileUrl}?ref=main`, token)) as { sha?: string };
    existingSha = existing.sha;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (!message.toLowerCase().includes("not found")) {
      throw err;
    }
  }

  const putResult = (await githubRequest(blogFileUrl, token, {
    method: "PUT",
    body: JSON.stringify({
      message: commitMessage,
      content: toBase64(TEXT_ENCODER.encode(markdownWithFrontmatter)),
      branch: "main",
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  })) as { commit: { sha: string } };

  const blogCommitSha = putResult.commit.sha;
  if (!syncHomepage) {
    return { blogCommitSha, homepageSynced: false };
  }

  try {
    const pinUrl = "https://api.github.com/repos/CryoLogicat/qunyaodu.github.io/contents/.blog-source-sha";
    const pinExisting = (await githubRequest(`${pinUrl}?ref=master`, token)) as { sha: string };
    await githubRequest(pinUrl, token, {
      method: "PUT",
      body: JSON.stringify({
        message: `Sync blog ${blogCommitSha.slice(0, 7)}`,
        content: toBase64(TEXT_ENCODER.encode(`${blogCommitSha}\n`)),
        sha: pinExisting.sha,
        branch: "master",
      }),
    });
    return { blogCommitSha, homepageSynced: true };
  } catch (err) {
    return {
      blogCommitSha,
      homepageSynced: false,
      syncError: err instanceof Error ? err.message : "Failed to update .blog-source-sha",
    };
  }
}
