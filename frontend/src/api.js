// Minimal SSE-over-fetch helper. EventSource doesn't support POST,
// so we parse the text/event-stream body ourselves.
export async function postSSE(url, body, onEvent, signal) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`HTTP ${res.status}: ${detail}`);
  }
  if (!res.body) throw new Error("response has no body");

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const ev = parseBlock(block);
      if (ev) onEvent(ev);
    }
  }
  if (buffer.trim()) {
    const ev = parseBlock(buffer);
    if (ev) onEvent(ev);
  }
}

function parseBlock(block) {
  let event = "message";
  const dataLines = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
  }
  if (!dataLines.length) return null;
  const raw = dataLines.join("\n");
  try {
    return { event, data: JSON.parse(raw) };
  } catch {
    return { event, data: raw };
  }
}

const STUDENT_KEY = "ls_student_id";
export function getStudentId() {
  let id = localStorage.getItem(STUDENT_KEY);
  if (!id) {
    id = "stu_" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(STUDENT_KEY, id);
  }
  return id;
}
