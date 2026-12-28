"use strict";

const POLL_MS = 15000;
const TIMEOUT_MS = 10000; // POLL_MS보다 짧아야 응답 없는 요청이 오류로 표시된다.

const FAIL_MESSAGES = {
  INVALID: "이름, 학번, 주제를 다시 확인해 주세요. 형식이 맞지 않아 신청되지 않았어요.",
  DUPLICATE: "이미 신청한 학번이에요. 한 학번으로 한 번만 신청할 수 있어요.",
  FULL: "방금 정원이 찼어요. 다른 주제를 골라 다시 신청해 주세요.",
};
const UNKNOWN_RESULT_MESSAGE =
  "신청 결과를 확인하지 못했어요. 인터넷 연결을 확인하고 같은 내용으로 다시 신청해 주세요. " +
  "이때 '이미 신청한 학번'이라고 나오면 앞선 신청이 접수된 거예요.";

const $ = (id) => document.getElementById(id);
const form = $("form");
const topicsBox = $("topics");
const topicField = $("topic-field");
const loadStatus = $("load-status");
const retryButton = $("retry");
const nameInput = $("name");
const studentIdInput = $("student-id");
const submitButton = $("submit");
const resultBox = $("result");

const config = window.APP_CONFIG || {};
// 대시보드에서 /rest/v1까지 복사해 넣어도 동작하게 한다.
const baseUrl = String(config.SUPABASE_URL || "").trim().replace(/\/+(rest\/v1\/*)?$/, "");
const apiKey = String(config.SUPABASE_KEY || "").trim();
const configured =
  baseUrl !== "" && apiKey !== "" && !baseUrl.includes("YOUR-") && !apiKey.includes("YOUR-");

const cards = new Map(); // 주제 id → 카드의 DOM 요소
let submitting = false;
let latestLoad = 0;
let unconfirmedTopicId = null; // 응답을 받지 못해 접수 여부를 모르는 신청의 주제

async function rpc(name, args = {}) {
  const headers = { "Content-Type": "application/json", apikey: apiKey };
  // 예전 방식의 anon 키(JWT)만 Authorization 헤더에도 넣는다.
  if (apiKey.startsWith("eyJ")) headers.Authorization = `Bearer ${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers,
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function element(tag, className, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function createCard(id) {
  const label = element("label", "topic");
  const input = element("input", "");
  input.type = "radio";
  input.name = "topic";
  input.value = id;
  const title = element("span", "title");
  const count = element("span", "count");
  const seats = element("span", "seats");
  seats.setAttribute("aria-hidden", "true");
  label.append(input, title, count, seats);
  topicsBox.append(label);
  return { label, input, title, count, seats };
}

// 카드를 다시 만들지 않고 내용만 고쳐, 새로고침 중에도 선택과 포커스를 지킨다.
function renderTopics(topics) {
  for (const { id, title, capacity, applied } of topics) {
    if (!cards.has(id)) cards.set(id, createCard(id));
    const card = cards.get(id);
    const full = applied >= capacity;

    card.title.textContent = title;
    card.count.textContent = `${full ? "마감 " : ""}${applied}/${capacity}명`;
    card.seats.replaceChildren(
      ...Array.from({ length: capacity }, (_, i) => element("span", i < applied ? "seat taken" : "seat")),
    );
    card.label.classList.toggle("full", full);
    // 접수 여부를 모르는 주제는 마감이어도 다시 신청해 확인할 수 있게 둔다.
    card.input.disabled = full && id !== unconfirmedTopicId;
    if (card.input.disabled && card.input.checked) {
      card.input.checked = false;
      setError(topicField, `${title}의 정원이 찼어요. 다른 주제를 골라 주세요.`);
    }
  }
}

function updateSubmitButton() {
  const allFull = cards.size > 0 && [...cards.values()].every((card) => card.input.disabled);
  submitButton.disabled = submitting || cards.size === 0 || allFull;
  submitButton.textContent = submitting ? "신청하는 중…" : allFull ? "모든 주제 마감" : "신청하기";
}

function showLoadStatus(message, isError = false) {
  loadStatus.textContent = message;
  loadStatus.hidden = message === "";
  loadStatus.classList.toggle("error", isError);
  retryButton.hidden = !isError;
}

async function loadTopics() {
  const load = ++latestLoad;
  try {
    const topics = await rpc("list_topics");
    if (load !== latestLoad) return; // 더 늦게 보낸 요청이 있으면 오래된 응답은 버린다.
    renderTopics(topics);
    showLoadStatus("");
  } catch (error) {
    if (load !== latestLoad) return;
    console.error(error);
    showLoadStatus(
      cards.size > 0
        ? "신청 인원을 새로 불러오지 못했어요. 표시된 인원이 실제와 다를 수 있어요."
        : "주제를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.",
      true,
    );
  }
  updateSubmitButton();
}

function setError(field, message) {
  $(field === topicField ? "topic-error" : `${field.id}-error`).textContent = message;
  if (field !== topicField) field.setAttribute("aria-invalid", String(message !== ""));
}

function showResult(message, type) {
  resultBox.replaceChildren(element("p", `notice ${type}`, message));
  resultBox.scrollIntoView({ block: "nearest" });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitting) return;
  resultBox.replaceChildren();

  const name = nameInput.value.trim();
  const studentId = studentIdInput.value.trim();
  const card = [...cards.values()].find(({ input }) => input.checked);
  const nameLength = [...name].length; // DB와 같이 글자 단위로 센다.

  setError(topicField, card ? "" : "주제를 하나 골라 주세요.");
  setError(nameInput, nameLength >= 1 && nameLength <= 20 ? "" : "이름을 1~20자로 입력해 주세요.");
  setError(studentIdInput, /^[0-9]{9}$/.test(studentId) ? "" : "학번을 숫자 9자리로 입력해 주세요.");

  const firstInvalid = !card
    ? topicsBox.querySelector("input:enabled")
    : form.querySelector('[aria-invalid="true"]');
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  const topicTitle = card.title.textContent;
  const topicId = Number(card.input.value);
  submitting = true;
  latestLoad++; // 신청 전에 보낸 조회의 응답이 화면을 바꾸지 않게 버린다.
  updateSubmitButton();
  try {
    const { ok, code } = await rpc("apply_team", {
      p_topic_id: topicId,
      p_name: name,
      p_student_id: studentId,
    });
    if (!ok && !FAIL_MESSAGES[code]) throw new Error(`apply_team: ${code}`);
    unconfirmedTopicId = null;
    if (ok) {
      form.reset();
      showResult(`${topicTitle} 신청이 완료됐어요.`, "success");
    } else {
      showResult(FAIL_MESSAGES[code], "error");
    }
  } catch (error) {
    console.error(error);
    unconfirmedTopicId = topicId;
    showResult(UNKNOWN_RESULT_MESSAGE, "error");
  }
  submitting = false;
  updateSubmitButton();
  loadTopics();
});

topicsBox.addEventListener("change", () => setError(topicField, ""));
for (const input of [nameInput, studentIdInput]) {
  input.addEventListener("input", () => setError(input, ""));
}

if (configured) {
  const refreshIfVisible = () => {
    if (!document.hidden && !submitting) loadTopics();
  };
  retryButton.addEventListener("click", loadTopics);
  document.addEventListener("visibilitychange", refreshIfVisible);
  setInterval(refreshIfVisible, POLL_MS);
  loadTopics();
} else {
  showLoadStatus("아직 신청을 받을 준비가 되지 않았어요. (관리자: config.js에 Supabase URL과 공개 키를 넣어 주세요.)", true);
  retryButton.hidden = true;
}
