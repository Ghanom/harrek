import fs from "node:fs";

const [tag, filePath, assetName] = process.argv.slice(2);
if (!tag || !filePath || !assetName) {
  console.error("usage: node publish-release-asset.mjs <tag> <filePath> <assetName>");
  process.exit(1);
}

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;
if (!token || !repo) {
  console.error("missing GITHUB_TOKEN or GITHUB_REPOSITORY");
  process.exit(1);
}

async function gh(pathname, opts = {}) {
  const res = await fetch(`https://api.github.com${pathname}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(opts.headers || {}),
    },
  });
  return res;
}

async function main() {
  let release = null;
  let createRes = await gh(`/repos/${repo}/releases`, {
    method: "POST",
    body: JSON.stringify({ tag_name: tag, name: `Harrek ${tag}`, body: `Harrek MCP output for ${tag}`, draft: false, prerelease: false }),
  });
  if (createRes.status === 422) {
    const getRes = await gh(`/repos/${repo}/releases/tags/${tag}`);
    if (getRes.ok) release = await getRes.json();
  } else if (createRes.ok) {
    release = await createRes.json();
  } else {
    console.error("release create failed", createRes.status, await createRes.text());
    process.exit(1);
  }
  if (!release) {
    console.error("no release");
    process.exit(1);
  }

  const assetsRes = await gh(`/repos/${repo}/releases/${release.id}/assets`);
  if (assetsRes.ok) {
    const assets = await assetsRes.json();
    const existing = assets.find((a) => a.name === assetName);
    if (existing) {
      await gh(`/repos/${repo}/releases/assets/${existing.id}`, { method: "DELETE" });
    }
  }

  const uploadUrl = release.upload_url.replace(/\{.*\}$/, "");
  const stat = fs.statSync(filePath);
  const uploadRes = await fetch(`${uploadUrl}?name=${encodeURIComponent(assetName)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
      "Content-Length": String(stat.size),
    },
    body: fs.createReadStream(filePath),
    duplex: "half",
  });
  if (!uploadRes.ok) {
    console.error("upload failed", uploadRes.status, await uploadRes.text());
    process.exit(1);
  }
  console.log(`uploaded ${assetName} (${stat.size} bytes) to ${tag}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
