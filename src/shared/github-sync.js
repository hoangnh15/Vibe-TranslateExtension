/**
 * GitHub Private Repository Sync Engine
 * Reads/writes a JSON backup file in a user's GitHub Private Repo via GitHub Contents API.
 */

const GITHUB_API = "https://api.github.com";

/**
 * UTF-8 safe Base64 encode (supports Vietnamese diacritics & emojis).
 */
export function encodeBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * UTF-8 safe Base64 decode.
 */
export function decodeBase64Utf8(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

export function validateGithubConfig(config) {
  const token = (config?.token || "").trim();
  const owner = (config?.owner || "").trim();
  const repo = (config?.repo || "").trim();
  const branch = (config?.branch || "main").trim() || "main";
  const filePath = (config?.filePath || "en-vi-lingua-backup.json").trim().replace(/^\/+/, "");

  if (!token) throw new Error("Vui lòng nhập GitHub Personal Access Token.");
  if (!owner) throw new Error("Vui lòng nhập GitHub Username / Owner.");
  if (!repo) throw new Error("Vui lòng nhập tên Private Repository.");
  if (!filePath) throw new Error("Đường dẫn tệp backup không hợp lệ.");

  return { token, owner, repo, branch, filePath };
}

function githubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json"
  };
}

function formatGithubError(status, detail = "") {
  if (status === 401) return "Token GitHub không hợp lệ hoặc đã hết hạn (401).";
  if (status === 403) return "Token không đủ quyền truy cập hoặc ghi vào Repository này (403).";
  if (status === 404) return "Không tìm thấy Repository/Branch hoặc Token chưa được cấp quyền cho Repo này (404).";
  if (status === 409) return "Xung đột phiên bản file trên GitHub (409). Hãy thử đồng bộ lại.";
  if (status === 422) return `Dữ liệu hoặc tên nhánh không hợp lệ (422): ${detail}`;
  return `Lỗi GitHub API (HTTP ${status})${detail ? `: ${detail}` : ""}`;
}

function encodeRepoPath(filePath) {
  return filePath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

/**
 * Verify repo connection and inspect whether backup file exists.
 */
export async function verifyGithubRepo(rawConfig, fetchImpl = fetch) {
  const cfg = validateGithubConfig(rawConfig);
  const headers = githubHeaders(cfg.token);

  const repoRes = await fetchImpl(`${GITHUB_API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`, {
    method: "GET",
    headers
  });

  if (!repoRes.ok) {
    const errBody = await repoRes.json().catch(() => ({}));
    throw new Error(formatGithubError(repoRes.status, errBody.message));
  }

  const repoInfo = await repoRes.json();
  const branch = (rawConfig?.branch || "").trim() || repoInfo.default_branch || "main";

  const fileUrl = `${GITHUB_API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/contents/${encodeRepoPath(cfg.filePath)}?ref=${encodeURIComponent(branch)}`;

  const fileRes = await fetchImpl(fileUrl, { method: "GET", headers });
  const fileExists = fileRes.ok;

  return {
    fullName: repoInfo.full_name,
    isPrivate: Boolean(repoInfo.private),
    defaultBranch: repoInfo.default_branch || branch,
    branch,
    fileExists
  };
}

/**
 * Push backup payload to GitHub Private Repo (creates or updates the JSON file with a commit).
 */
export async function pushToGithubRepo(rawConfig, payload, fetchImpl = fetch) {
  const cfg = validateGithubConfig(rawConfig);
  const headers = githubHeaders(cfg.token);
  const encodedPath = encodeRepoPath(cfg.filePath);
  const baseContentsUrl = `${GITHUB_API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/contents/${encodedPath}`;

  // Fetch existing file SHA if file already exists on the branch
  let existingSha = null;
  const checkRes = await fetchImpl(`${baseContentsUrl}?ref=${encodeURIComponent(cfg.branch)}`, {
    method: "GET",
    headers
  });

  if (checkRes.ok) {
    const existingData = await checkRes.json();
    existingSha = existingData.sha || null;
  } else if (checkRes.status !== 404) {
    const errBody = await checkRes.json().catch(() => ({}));
    throw new Error(formatGithubError(checkRes.status, errBody.message));
  }

  const jsonContent = JSON.stringify(payload, null, 2);
  const body = {
    message: `sync: En-Vi Lingua (${payload.cards?.length || 0} words) - ${new Date().toISOString()}`,
    content: encodeBase64Utf8(jsonContent),
    branch: cfg.branch,
    ...(existingSha ? { sha: existingSha } : {})
  };

  const putRes = await fetchImpl(baseContentsUrl, {
    method: "PUT",
    headers,
    body: JSON.stringify(body)
  });

  if (!putRes.ok) {
    const errBody = await putRes.json().catch(() => ({}));
    throw new Error(formatGithubError(putRes.status, errBody.message));
  }

  const putData = await putRes.json();
  return {
    commitSha: putData?.commit?.sha || "",
    htmlUrl: putData?.content?.html_url || "",
    syncedAt: Date.now()
  };
}

/**
 * Pull backup payload from GitHub Private Repo.
 */
export async function pullFromGithubRepo(rawConfig, fetchImpl = fetch) {
  const cfg = validateGithubConfig(rawConfig);
  const headers = githubHeaders(cfg.token);
  const encodedPath = encodeRepoPath(cfg.filePath);
  const url = `${GITHUB_API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/contents/${encodedPath}?ref=${encodeURIComponent(cfg.branch)}`;

  const res = await fetchImpl(url, { method: "GET", headers });
  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(`Chưa tìm thấy tệp "${cfg.filePath}" trên nhánh "${cfg.branch}". Hãy bấm Đẩy lên GitHub trước.`);
    }
    const errBody = await res.json().catch(() => ({}));
    throw new Error(formatGithubError(res.status, errBody.message));
  }

  const data = await res.json();
  let rawJson = "";
  if (data.content) {
    rawJson = decodeBase64Utf8(data.content);
  } else if (data.download_url) {
    const rawRes = await fetchImpl(data.download_url, { headers });
    if (!rawRes.ok) throw new Error(`Không tải được nội dung file (HTTP ${rawRes.status})`);
    rawJson = await rawRes.text();
  } else {
    throw new Error("Phản hồi từ GitHub không chứa nội dung file.");
  }

  const parsed = JSON.parse(rawJson);
  if (!parsed || !Array.isArray(parsed.cards)) {
    throw new Error("Tệp trên GitHub không đúng định dạng backup của En-Vi Lingua.");
  }

  return parsed;
}
