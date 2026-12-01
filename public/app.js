// 프론트엔드: API 키는 여기에 없습니다. 모든 요청은 Cloudflare Worker(config.js의 API_URL)로 갑니다.
const STORAGE_KEY = "causchoolai.history";
const chatEl = document.getElementById("chat");
const emptyEl = document.getElementById("empty");
const form = document.getElementById("composer");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");

let history = load();
let busy = false;

function load() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(-50)));
  } catch {
    /* 저장 불가 환경은 무시 */
  }
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
// 아주 가벼운 마크다운: 코드블록, 인라인 코드, 굵게
function render(text) {
  const parts = text.split(/```(?:[\w+-]*)\n?([\s\S]*?)(?:```|$)/g);
  return parts
    .map((p, i) =>
      i % 2
        ? `<pre><code>${escapeHtml(p)}</code></pre>`
        : escapeHtml(p)
            .replace(/`([^`\n]+)`/g, "<code>$1</code>")
            .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    )
    .join("");
}

function addBubble(role, text) {
  emptyEl.hidden = true;
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.innerHTML = render(text);
  chatEl.appendChild(div);
  chatEl.scrollTop = chatEl.scrollHeight;
  return div;
}

function redraw() {
  chatEl.querySelectorAll(".msg").forEach((n) => n.remove());
  emptyEl.hidden = history.length > 0;
  history.forEach((m) => addBubble(m.role, m.content));
}

async function send(text) {
  if (busy || !text.trim()) return;
  busy = true;
  sendBtn.disabled = true;

  history.push({ role: "user", content: text });
  addBubble("user", text);
  const bubble = addBubble("assistant", "");
  bubble.classList.add("typing");

  let answer = "";
  try {
    const res = await fetch(window.API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `오류 (${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      answer += decoder.decode(value, { stream: true });
      bubble.innerHTML = render(answer);
      chatEl.scrollTop = chatEl.scrollHeight;
    }
    if (!answer) throw new Error("빈 응답을 받았습니다.");
    history.push({ role: "assistant", content: answer });
    save();
  } catch (e) {
    history.pop(); // 실패한 질문은 기록에서 제거
    bubble.classList.add("error");
    bubble.textContent = e.message || "알 수 없는 오류가 발생했습니다.";
  } finally {
    bubble.classList.remove("typing");
    busy = false;
    sendBtn.disabled = false;
    input.focus();
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value;
  input.value = "";
  autosize();
  send(text);
});

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  }
});

function autosize() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 200) + "px";
}
input.addEventListener("input", autosize);

document.querySelectorAll(".suggestions button").forEach((b) =>
  b.addEventListener("click", () => send(b.textContent))
);

document.getElementById("new-chat").addEventListener("click", () => {
  if (busy) return;
  history = [];
  save();
  redraw();
  input.focus();
});

redraw();
