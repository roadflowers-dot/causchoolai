// OpenAI 프록시 함수.
// API 키는 브라우저에 절대 노출되지 않도록 Firebase Secret Manager에만 저장합니다.
//   firebase functions:secrets:set OPENAI_API_KEY
const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");
const logger = require("firebase-functions/logger");

const OPENAI_API_KEY = defineSecret("OPENAI_API_KEY");
const OPENAI_MODEL = defineString("OPENAI_MODEL", { default: "gpt-4o-mini" });

const SYSTEM_PROMPT =
  "당신은 학생들을 돕는 친절한 AI 도우미입니다. 한국어로 질문하면 한국어로, " +
  "다른 언어로 질문하면 그 언어로 답하세요. 정확하고 이해하기 쉽게 설명하세요.";

// 무료 서비스 남용 방지용 제한값
const MAX_MESSAGES = 20; // 대화 맥락으로 보낼 최대 메시지 수
const MAX_CHARS_PER_MESSAGE = 4000; // 메시지 하나당 최대 글자 수
const RATE_LIMIT = { windowMs: 60_000, max: 15 }; // IP당 1분에 15회

// 인스턴스 메모리 기반의 간단한 레이트 리미터 (초안용. 정식 운영 시 Firestore/App Check 권장)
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

exports.chat = onRequest(
  {
    region: "asia-northeast3",
    secrets: [OPENAI_API_KEY],
    maxInstances: 5,
    timeoutSeconds: 120,
    memory: "256MiB",
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "POST만 허용됩니다." });
      return;
    }

    const ip = (req.headers["x-forwarded-for"] || req.ip || "unknown").toString().split(",")[0].trim();
    if (rateLimited(ip)) {
      res.status(429).json({ error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." });
      return;
    }

    const messages = sanitize(req.body && req.body.messages);
    if (!messages) {
      res.status(400).json({ error: "잘못된 요청입니다." });
      return;
    }

    let upstream;
    try {
      upstream = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${OPENAI_API_KEY.value()}`,
        },
        body: JSON.stringify({
          model: OPENAI_MODEL.value(),
          stream: true,
          messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        }),
      });
    } catch (err) {
      logger.error("OpenAI 연결 실패", err);
      res.status(502).json({ error: "AI 서버에 연결하지 못했습니다." });
      return;
    }

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => "");
      logger.error("OpenAI 오류", upstream.status, detail);
      res.status(502).json({ error: "AI 응답 중 오류가 발생했습니다." });
      return;
    }

    // OpenAI의 SSE 스트림을 받아 순수 텍스트 조각만 클라이언트로 흘려보냅니다.
    res.set({
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          const data = line.replace(/^data:\s*/, "").trim();
          if (!data || data === "[DONE]" || !line.startsWith("data:")) continue;
          try {
            const delta = JSON.parse(data).choices?.[0]?.delta?.content;
            if (delta) res.write(delta);
          } catch {
            /* 불완전한 줄은 무시 */
          }
        }
      }
    } catch (err) {
      logger.error("스트림 처리 오류", err);
    }
    res.end();
  }
);
