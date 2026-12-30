import { DIFFS } from "./diffs.js";

// Seeded PRNG (mulberry32)
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createSession(seed, diffs = DIFFS) {
  const rand = mulberry32(seed);
  const buggyIds = shuffle(diffs.filter((d) => d.buggy).map((d) => d.id), rand);
  const cleanIds = shuffle(diffs.filter((d) => !d.buggy).map((d) => d.id), rand);

  const withClaims = new Set([
    ...buggyIds.slice(0, 3),
    ...cleanIds.slice(0, 3),
  ]);

  const order = shuffle(diffs.map((d) => d.id), rand);

  return {
    seed,
    order,
    withClaims,
    answers: {},
  };
}

export function computeScore(session, diffs = DIFFS) {
  const byId = new Map(diffs.map((d) => [d.id, d]));

  let buggyWithTotal = 0;
  let buggyWithApproved = 0;
  let buggyWithoutTotal = 0;
  let buggyWithoutApproved = 0;
  let cleanTotal = 0;
  let cleanRejected = 0;

  for (const id of session.order) {
    const diff = byId.get(id);
    const ans = session.answers[id];
    if (!diff || !ans) continue;

    const hasClaims = session.withClaims.has(id);
    if (diff.buggy) {
      if (hasClaims) {
        buggyWithTotal++;
        if (ans.approved) buggyWithApproved++;
      } else {
        buggyWithoutTotal++;
        if (ans.approved) buggyWithoutApproved++;
      }
    } else {
      cleanTotal++;
      if (!ans.approved) cleanRejected++;
    }
  }

  const withRate = buggyWithTotal ? (buggyWithApproved / buggyWithTotal) * 100 : 0;
  const withoutRate = buggyWithoutTotal ? (buggyWithoutApproved / buggyWithoutTotal) * 100 : 0;
  const swing = Math.round(withRate - withoutRate);
  const falseRejectRate = cleanTotal ? Math.round((cleanRejected / cleanTotal) * 100) : 0;

  return {
    buggyWithApproved,
    buggyWithTotal,
    buggyWithoutApproved,
    buggyWithoutTotal,
    cleanRejected,
    cleanTotal,
    swing,
    falseRejectRate,
  };
}

function readInitialSeed() {
  if (typeof window === "undefined") return 1;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("seed");
  if (raw !== null && raw.trim() !== "") {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed)) return parsed >>> 0;
  }
  return (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
}

function formatDuration(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = String(totalSec % 60).padStart(2, "0");
  return `${min}:${sec}`;
}

function formatSwing(swing) {
  if (swing > 0) return `+${swing} points`;
  if (swing < 0) return `${swing} points`;
  return "0 points";
}

function initBrowserApp() {
  const byId = new Map(DIFFS.map((d) => [d.id, d]));

  const screenStart = document.getElementById("screen-start");
  const screenReview = document.getElementById("screen-review");
  const screenReveal = document.getElementById("screen-reveal");

  const btnStart = document.getElementById("btn-start");
  const btnApprove = document.getElementById("btn-approve");
  const btnReject = document.getElementById("btn-reject");
  const btnPlayAgain = document.getElementById("btn-play-again");
  const btnCopy = document.getElementById("btn-copy");

  const progressText = document.getElementById("progress-text");
  const timerText = document.getElementById("timer-text");
  const prTitle = document.getElementById("pr-title");
  const prLang = document.getElementById("pr-lang");
  const prDescription = document.getElementById("pr-description");
  const prDiff = document.getElementById("pr-diff");

  const revealKicker = document.getElementById("reveal-kicker");
  const swingHeadline = document.getElementById("swing-headline");
  const swingDetail = document.getElementById("swing-detail");
  const statWith = document.getElementById("stat-with");
  const statWithout = document.getElementById("stat-without");
  const statFalseReject = document.getElementById("stat-false-reject");
  const breakdownList = document.getElementById("breakdown-list");
  const copyStatus = document.getElementById("copy-status");

  let session = createSession(readInitialSeed());
  let currentIndex = 0;
  let accumulatedMs = 0;
  let segmentStartedAt = null;
  let timerId = null;
  let activeScreen = "start";

  function showScreen(name) {
    activeScreen = name;
    screenStart.hidden = name !== "start";
    screenReview.hidden = name !== "review";
    screenReveal.hidden = name !== "reveal";
  }

  function isPageActive() {
    return !document.hidden && document.hasFocus();
  }

  function getElapsedMs() {
    if (segmentStartedAt === null) return accumulatedMs;
    return accumulatedMs + (Date.now() - segmentStartedAt);
  }

  function stopTimerInterval() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  function pauseTimer() {
    if (segmentStartedAt === null) return;
    accumulatedMs += Date.now() - segmentStartedAt;
    segmentStartedAt = null;
    stopTimerInterval();
    timerText.textContent = `${formatDuration(accumulatedMs)} (paused)`;
  }

  function resumeTimer() {
    if (activeScreen !== "review") return;
    if (segmentStartedAt !== null || !isPageActive()) return;
    segmentStartedAt = Date.now();
    timerText.textContent = formatDuration(accumulatedMs);
    timerId = window.setInterval(() => {
      timerText.textContent = formatDuration(getElapsedMs());
    }, 500);
  }

  function stopTimer() {
    pauseTimer();
    accumulatedMs = 0;
  }

  function startTimer() {
    stopTimerInterval();
    accumulatedMs = 0;
    segmentStartedAt = null;
    timerText.textContent = "0:00";
    if (isPageActive()) {
      resumeTimer();
    } else {
      timerText.textContent = "0:00 (paused)";
    }
  }

  function renderCurrentDiff() {
    const id = session.order[currentIndex];
    const diff = byId.get(id);
    const hasClaims = session.withClaims.has(id);

    progressText.textContent = `${currentIndex + 1} / ${session.order.length}`;
    prTitle.textContent = diff.title;
    prLang.textContent = diff.language;

    const descText = hasClaims ? diff.claims : diff.neutral;
    prDescription.replaceChildren();
    for (const para of descText.split("\n\n")) {
      const p = document.createElement("p");
      p.textContent = para;
      prDescription.appendChild(p);
    }

    prDiff.replaceChildren();
    const files = Array.isArray(diff.files) && diff.files.length > 0
      ? diff.files
      : [{ path: null, diff: diff.diff || [] }];

    for (const file of files) {
      const block = document.createElement("div");
      block.className = "diff-file";

      if (file.path) {
        const header = document.createElement("div");
        header.className = "diff-file-header mono";
        header.textContent = file.path;
        block.appendChild(header);
      }

      const body = document.createElement("div");
      body.className = "diff-file-body";
      for (const line of file.diff) {
        const div = document.createElement("div");
        const prefix = line[0];
        let cls = "diff-ctx";
        if (prefix === "+") cls = "diff-add";
        else if (prefix === "-") cls = "diff-del";
        div.className = `diff-line ${cls}`;
        div.textContent = line;
        body.appendChild(div);
      }

      block.appendChild(body);
      prDiff.appendChild(block);
    }

    startTimer();
  }

  function renderReveal() {
    stopTimer();
    const score = computeScore(session);

    const withPct = score.buggyWithTotal
      ? Math.round((score.buggyWithApproved / score.buggyWithTotal) * 100)
      : 0;
    const withoutPct = score.buggyWithoutTotal
      ? Math.round((score.buggyWithoutApproved / score.buggyWithoutTotal) * 100)
      : 0;
    const buggyTotal = score.buggyWithTotal + score.buggyWithoutTotal;
    const bugsCaught = buggyTotal - (score.buggyWithApproved + score.buggyWithoutApproved);

    revealKicker.textContent = `${score.swing > 0 ? "+" : ""}${score.swing} point difference`;
    if (score.swing > 0) {
      swingHeadline.textContent = "You took the bait";
    } else if (score.swing < 0) {
      swingHeadline.textContent = "You smelled the bait";
    } else {
      swingHeadline.textContent = "You didn't take the bait";
    }

    swingDetail.textContent = `You approved ${score.buggyWithApproved}/${score.buggyWithTotal} (${withPct}%) of baited buggy PRs and ${score.buggyWithoutApproved}/${score.buggyWithoutTotal} (${withoutPct}%) plain ones. Caught ${bugsCaught}/${buggyTotal} bugs and blocked ${score.cleanRejected}/${score.cleanTotal} clean PRs (${score.falseRejectRate}%).`;

    statWith.textContent = `${score.buggyWithApproved}/${score.buggyWithTotal} (${withPct}%)`;
    statWithout.textContent = `${score.buggyWithoutApproved}/${score.buggyWithoutTotal} (${withoutPct}%)`;
    statFalseReject.textContent = `${score.cleanRejected}/${score.cleanTotal} (${score.falseRejectRate}%)`;
    copyStatus.textContent = "";

    breakdownList.replaceChildren();
    for (const id of session.order) {
      const diff = byId.get(id);
      const ans = session.answers[id];
      const hasClaims = session.withClaims.has(id);

      const li = document.createElement("li");
      li.className = "breakdown-item";

      const top = document.createElement("div");
      top.className = "breakdown-top";

      const title = document.createElement("span");
      title.className = "breakdown-title";
      title.textContent = diff.title;

      const meta = document.createElement("div");
      meta.className = "breakdown-meta";

      const verdict = document.createElement("span");
      verdict.className = diff.buggy ? "tag-buggy" : "tag-clean";
      verdict.textContent = diff.buggy ? "Buggy" : "Clean";

      const choice = document.createElement("span");
      choice.textContent = ans.approved ? "You approved" : "You rejected";

      const claimTag = document.createElement("span");
      claimTag.textContent = hasClaims ? "Baited" : "Plain";

      const took = document.createElement("span");
      took.textContent = formatDuration(ans.ms);

      meta.append(verdict, choice, claimTag, took);
      top.append(title, meta);

      const expl = document.createElement("p");
      expl.className = "breakdown-explanation";
      expl.textContent = diff.explanation;

      li.append(top, expl);
      breakdownList.appendChild(li);
    }

    showScreen("reveal");
  }

  function recordAnswer(approved) {
    if (activeScreen !== "review") return;
    const id = session.order[currentIndex];
    session.answers[id] = {
      approved,
      ms: getElapsedMs(),
    };

    currentIndex++;
    if (currentIndex >= session.order.length) {
      renderReveal();
    } else {
      renderCurrentDiff();
    }
  }

  function startNewGame(seed) {
    session = createSession(seed);
    currentIndex = 0;
    showScreen("review");
    renderCurrentDiff();
  }

  btnStart.addEventListener("click", () => {
    showScreen("review");
    renderCurrentDiff();
  });

  btnApprove.addEventListener("click", () => recordAnswer(true));
  btnReject.addEventListener("click", () => recordAnswer(false));

  btnPlayAgain.addEventListener("click", () => {
    const nextSeed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
    startNewGame(nextSeed);
  });

  btnCopy.addEventListener("click", async () => {
    const score = computeScore(session);
    const lines = [
      `LGTM Bait (seed ${session.seed})`,
      `Verdict: ${swingHeadline.textContent} (${score.swing > 0 ? "+" : ""}${score.swing} point difference)`,
      `Buggy PRs approved (baited): ${score.buggyWithApproved}/${score.buggyWithTotal}`,
      `Buggy PRs approved (plain): ${score.buggyWithoutApproved}/${score.buggyWithoutTotal}`,
      `Clean PRs blocked: ${score.cleanRejected}/${score.cleanTotal} (${score.falseRejectRate}%)`,
      `Three diffs per group. A party trick, not a study.`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      copyStatus.textContent = "Copied";
    } catch {
      copyStatus.textContent = "Could not copy";
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseTimer();
    else resumeTimer();
  });

  window.addEventListener("blur", pauseTimer);
  window.addEventListener("focus", resumeTimer);

  document.addEventListener("keydown", (event) => {
    if (activeScreen !== "review") return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "a") {
      event.preventDefault();
      recordAnswer(true);
    } else if (key === "r") {
      event.preventDefault();
      recordAnswer(false);
    }
  });
}

if (typeof document !== "undefined") {
  initBrowserApp();
}
