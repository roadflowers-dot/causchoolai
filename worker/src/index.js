// Cloudflare Worker: Google Gemini API 프록시 (Worker·Gemini 모두 무료, 카드 등록 불필요)
// 무료 키 발급: https://aistudio.google.com/apikey
// 키는 Cloudflare 시크릿에만 저장합니다:  npx wrangler secret put GEMINI_API_KEY
// Gemini의 OpenAI 호환 엔드포인트를 사용합니다.
const API_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

const SYSTEM_PROMPT =
  "당신은 학생들을 돕는 친절한 AI 도우미입니다. 한국어로 질문하면 한국어로, " +
  "다른 언어로 질문하면 그 언어로 답하세요. 정확하고 이해하기 쉽게 설명하세요.";

// 무료 서비스 남용 방지용 제한값
const MAX_MESSAGES = 20;
const MAX_CHARS_PER_MESSAGE = 4000;
const RATE_LIMIT = { windowMs: 60_000, max: 15 }; // IP당 1분 15회 (초안: 인스턴스 메모리 기반)

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_LIMIT.windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT.max;
}

function sanitize(messages) {
  if (!Array.isArray(messages)) return null;
  const clean = messages
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim()
    )
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS_PER_MESSAGE) }));
  if (!clean.length || clean[clean.length - 1].role !== "user") return null;
  return clean;
}

function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0] || "",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function json(status, body, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors },
  });
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request.headers.get("Origin") || "", env);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json(405, { error: "POST만 허용됩니다." }, cors);

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    if (rateLimited(ip)) {
      return json(429, { error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." }, cors);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json(400, { error: "잘못된 요청입니다." }, cors);
    }
    const messages = sanitize(body && body.messages);
    if (!messages) return json(400, { error: "잘못된 요청입니다." }, cors);

    const upstream = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.GEMINI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL || "gemini-flash-latest",
        stream: true,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      }),
    }).catch(() => null);

    if (!upstream || !upstream.ok || !upstream.body) {
      const detail = upstream ? await upstream.text().catch(() => "") : "연결 실패";
      console.error("Gemini 오류", upstream && upstream.status, detail);
      return json(502, { error: "AI 응답 중 오류가 발생했습니다." }, cors);
    }

    // SSE 스트림에서 텍스트 조각만 뽑아 그대로 흘려보냅니다.
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = "";
    const transform = new TransformStream({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          try {
            const delta = JSON.parse(data).choices?.[0]?.delta?.content;
            if (delta) controller.enqueue(encoder.encode(delta));
          } catch {
            /* 불완전한 줄은 무시 */
          }
        }
      },
    });

    return new Response(upstream.body.pipeThrough(transform), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        ...cors,
      },
    });
  },
};
