const encoder = new TextEncoder();

function response(body, status, origin, env) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  });

  if (origin && origin === env.ALLOWED_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, X-Button-Key");
    headers.set("Access-Control-Max-Age", "86400");
  }

  const payload = status === 204 ? null : JSON.stringify(body);
  return new Response(payload, { status, headers });
}

function base64Utf8(value) {
  const bytes = encoder.encode(value);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    if (origin && origin !== env.ALLOWED_ORIGIN) {
      return response({ ok: false, error: "Origin is not allowed." }, 403, origin, env);
    }

    if (request.method === "OPTIONS") return response({}, 204, origin, env);
    if (url.pathname === "/health" && request.method === "GET") {
      return response({ ok: true, service: "workable-tap-writer" }, 200, origin, env);
    }
    if (url.pathname !== "/tap") return response({ ok: false, error: "Not found." }, 404, origin, env);
    if (request.method !== "POST") return response({ ok: false, error: "Use POST to create a mark." }, 405, origin, env);

    if (!env.GITHUB_TOKEN || !env.BUTTON_KEY || env.BUTTON_KEY.length < 32) {
      return response({ ok: false, error: "The private writer is not configured yet." }, 503, origin, env);
    }
    if (request.headers.get("X-Button-Key") !== env.BUTTON_KEY) {
      return response({ ok: false, error: "The tap key is not valid." }, 401, origin, env);
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const dayPath = createdAt.slice(0, 10).replaceAll("-", "/");
    const path = `taps/${dayPath}/${id}.json`;
    const record = {
      id,
      createdAt,
      repository: `${env.GITHUB_OWNER}/${env.GITHUB_REPO}`,
      source: "phone-button",
    };
    const pathForApi = path.split("/").map(encodeURIComponent).join("/");
    const githubUrl = `https://api.github.com/repos/${encodeURIComponent(env.GITHUB_OWNER)}/${encodeURIComponent(env.GITHUB_REPO)}/contents/${pathForApi}?branch=${encodeURIComponent(env.GITHUB_BRANCH)}`;

    let githubResponse;
    try {
      githubResponse = await fetch(githubUrl, {
        method: "PUT",
        headers: {
          "Accept": "application/vnd.github+json",
          "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
          "Content-Type": "application/json",
          "User-Agent": "workable-tap-log",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({
          message: `Tap mark ${id}`,
          content: base64Utf8(`${JSON.stringify(record, null, 2)}\n`),
        }),
      });
    } catch {
      return response({ ok: false, error: "GitHub could not be reached." }, 502, origin, env);
    }

    if (!githubResponse.ok) {
      console.error("GitHub file write failed with status", githubResponse.status);
      return response({ ok: false, error: "GitHub rejected the write. Check the token and default branch." }, 502, origin, env);
    }

    const result = await githubResponse.json();
    return response({
      ok: true,
      id,
      createdAt,
      path,
      commitUrl: result.commit?.html_url || null,
    }, 201, origin, env);
  },
};

