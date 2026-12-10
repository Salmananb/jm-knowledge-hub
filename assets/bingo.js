(function (global) {
  "use strict";

  const QUESTION_MS = 15000;
  const BINGO_BONUS = 50;
  const SIZE_KEY = "jmhub.bingo.size";
  const SIZES = [4, 6];

  const state = {
    open: false,
    loaded: false,
    loading: false,
    busy: false,
    participants: [],
    board: [],
    size: 4,
    selected: -1,
    correct: new Set(),
    missed: new Set(),
    won: false,
    points: 0,
    rank: null,
    players: 0,
    user: { name: "Jetro User", role: "" },
    timer: { start: 0, remaining: QUESTION_MS, interval: 0, running: false, paused: false },
    round: { correct: 0, missed: 0, points: 0, startedAt: 0 },
    leaderboard: null,
  };

  let els = {};
  let started = false;

  const $ = (selector, root = document) => root.querySelector(selector);

  function initials(name) {
    return String(name || "JH")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase() || "JH";
  }

  function fmtNum(value) {
    return Number(value || 0).toLocaleString("id-ID");
  }

  function roleLabel(role) {
    return role === "owner" ? "Owner" : role === "admin" ? "Admin" : role === "maintainer" ? "Maintainer" : role === "viewer" ? "Viewer" : "Anggota";
  }

  function shuffle(items) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function bingoLines(marks, size) {
    let lines = 0;
    for (let row = 0; row < size; row++) {
      if (Array.from({ length: size }, (_, col) => row * size + col).every((index) => marks.has(index))) lines++;
    }
    for (let col = 0; col < size; col++) {
      if (Array.from({ length: size }, (_, row) => row * size + col).every((index) => marks.has(index))) lines++;
    }
    if (Array.from({ length: size }, (_, i) => i * size + i).every((index) => marks.has(index))) lines++;
    if (Array.from({ length: size }, (_, i) => i * size + (size - 1 - i)).every((index) => marks.has(index))) lines++;
    return lines;
  }

  function pointsFor(elapsedMs, bingo) {
    const speed = Math.max(0, 20 - Math.floor(Math.max(0, Number(elapsedMs) || 0) / 1000));
    return 10 + speed + (bingo ? BINGO_BONUS : 0);
  }

  function silhouette(seed) {
    let hue = 0;
    for (const char of String(seed || "jetro")) hue = (hue * 31 + char.charCodeAt(0)) % 360;
    const from = `hsl(${hue} 30% 82%)`;
    const to = `hsl(${(hue + 38) % 360} 26% 62%)`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="400" height="500" fill="url(#g)"/><circle cx="200" cy="188" r="76" fill="rgba(11,42,91,.16)"/><path d="M52 500c0-98 66-164 148-164s148 66 148 164z" fill="rgba(11,42,91,.16)"/></svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function toast(message) {
    if (typeof global.JHToast === "function") global.JHToast(message);
  }

  function formatDuration(ms) {
    return (Math.max(0, ms) / 1000).toFixed(1).replace(".", ",") + " dtk";
  }

  function readSize() {
    try {
      const size = Number(global.localStorage && global.localStorage.getItem(SIZE_KEY));
      if (SIZES.includes(size)) return size;
    } catch (e) {}
    return 4;
  }

  function writeSize(size) {
    try {
      if (global.localStorage) global.localStorage.setItem(SIZE_KEY, String(size));
    } catch (e) {}
  }

  async function loadParticipants() {
    const angkatan = global.JetroAngkatan;
    if (!angkatan) throw new Error("Data Angkatan belum siap. Muat ulang halaman lalu coba lagi.");
    await angkatan.ensureReady();
    await angkatan.activate();
    await angkatan.hydrateMedia();
    const cohort = angkatan.cohort;
    const scope = cohort && angkatan.activityScope(cohort);
    if (!scope || !cohort.available) throw new Error("Data anggota Angkatan aktif tidak tersedia.");
    const byRoadster = new Map(cohort.members.map((member) => [String(member.idJetro || "").toUpperCase(), member]));
    const people = scope.members.map((scoped) => {
      const roadster = String(scoped.roadsterNumber || "").toUpperCase();
      const member = byRoadster.get(roadster);
      const name = String(scoped.fullName || (member && member.name) || "").trim().replace(/\s+/g, " ");
      const jetId = roadster.replace(/^JET/, "Jet");
      if (!/^Jet\d{5}$/.test(jetId) || !name) return null;
      const image = (member && (member.photoUrl || member.thumbUrl)) || "";
      return {
        id: jetId,
        name,
        answer: `${jetId}_${name.split(" ").slice(0, 2).join(" ")}`,
        image,
        fallback: silhouette(jetId),
      };
    }).filter(Boolean);
    if (people.length < 16) {
      throw new Error(`Hanya ${people.length} anggota tersedia; Bingo butuh minimal 16.`);
    }
    return people;
  }

  async function refreshStats() {
    const bridge = global.JH_SUPABASE;
    if (!bridge || typeof bridge.authFetch !== "function") return;
    const res = await bridge.authFetch("/rest/v1/rpc/bingo_leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_limit: 10 }),
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    state.leaderboard = data;
    state.points = Number((data.me && data.me.points) || 0);
    state.rank = data.me && data.me.rank ? Number(data.me.rank) : null;
    state.players = Number(data.players || 0);
    if (data.me && data.me.name) state.user.name = data.me.name;
    updateUserUI();
    renderLeaderboard();
  }

  async function award(pointsCorrect, elapsedMs, bingo, finish) {
    const bridge = global.JH_SUPABASE;
    if (!bridge || typeof bridge.authFetch !== "function") throw new Error("Sesi tidak tersedia.");
    const res = await bridge.authFetch("/rest/v1/rpc/bingo_award", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        p_correct: pointsCorrect,
        p_elapsed_ms: Math.max(0, Math.round(elapsedMs)),
        p_bingo: !!bingo,
        p_finish: !!finish,
      }),
    });
    if (!res.ok) throw new Error((await res.text()) || "Poin gagal disimpan.");
    return res.json();
  }

  function updateUserUI() {
    const name = state.user.name || "Jetro User";
    if (els.userName) els.userName.textContent = name;
    if (els.avatar) els.avatar.textContent = initials(name);
    if (els.userMeta) els.userMeta.textContent = roleLabel(state.user.role);
    if (els.points) els.points.textContent = fmtNum(state.points);
    if (els.rank) els.rank.textContent = state.rank ? `Peringkat #${state.rank}` : "Belum bermain";
    if (els.cardPoints) els.cardPoints.textContent = fmtNum(state.points) + " poin";
    if (els.cardRank) els.cardRank.textContent = state.rank ? `Peringkat #${state.rank}` : "Belum bermain";
  }

  function updateSizeSwitch() {
    if (!els.sizeSwitch) return;
    els.sizeSwitch.querySelectorAll("[data-bingo-size]").forEach((button) => {
      button.classList.toggle("is-on", Number(button.dataset.bingoSize) === state.size);
    });
    if (els.cardSize) els.cardSize.textContent = `${state.size} × ${state.size}`;
  }

  function updateProgress() {
    const total = state.size * state.size;
    const lines = bingoLines(state.correct, state.size);
    if (els.progressLabel) els.progressLabel.textContent = `${state.correct.size} / ${total}`;
    if (els.progressBar) els.progressBar.style.width = `${(state.correct.size / total) * 100}%`;
    if (els.linesLabel) els.linesLabel.textContent = String(lines);
    if (els.portraitIndex) els.portraitIndex.textContent = `${String(Math.max(1, state.selected + 1)).padStart(2, "0")} / ${total}`;
  }

  function setImage(img, person) {
    if (!img) return;
    img.src = person.image || person.fallback;
    img.addEventListener("error", () => {
      if (img.src !== person.fallback) img.src = person.fallback;
    }, { once: true });
  }

  function renderBoard() {
    if (!els.board) return;
    els.board.replaceChildren();
    els.board.style.setProperty("--bingo-size", state.size);
    els.board.dataset.size = String(state.size);
    state.board.forEach((person, index) => {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "bingo-tile";
      tile.dataset.index = String(index);
      tile.setAttribute("aria-label", `Kotak ${index + 1}`);
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      setImage(image, person);
      const number = document.createElement("span");
      number.className = "bingo-tile-index";
      number.textContent = String(index + 1).padStart(2, "0");
      tile.append(image, number);
      if (state.correct.has(index)) {
        tile.classList.add("is-correct");
        tile.disabled = true;
      }
      if (state.missed.has(index)) {
        tile.classList.add("is-missed");
        tile.disabled = true;
      }
      els.board.append(tile);
    });
  }

  function showEmpty() {
    if (els.empty) els.empty.hidden = false;
    if (els.play) els.play.hidden = true;
    if (els.celebration) els.celebration.hidden = true;
  }

  function showPlay() {
    if (els.empty) els.empty.hidden = true;
    if (els.play) els.play.hidden = false;
    if (els.celebration) els.celebration.hidden = true;
  }

  function renderQuestion(index) {
    const person = state.board[index];
    if (!person) return;
    showPlay();
    setImage(els.photo, person);
    els.photo.alt = `Peserta kotak ${index + 1}`;
    els.portraitIndex.textContent = `${String(index + 1).padStart(2, "0")} / ${state.size * state.size}`;
    els.feedback.textContent = "";
    els.feedback.className = "bingo-feedback";
    els.choices.replaceChildren();
    const distractors = shuffle(state.participants.filter((candidate) => candidate.id !== person.id)).slice(0, 3);
    shuffle([person, ...distractors]).forEach((option, optionIndex) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "bingo-choice";
      button.dataset.answerId = option.id;
      const key = document.createElement("span");
      key.className = "key";
      key.textContent = String.fromCharCode(65 + optionIndex);
      const label = document.createElement("span");
      label.textContent = option.answer;
      button.append(key, label);
      els.choices.append(button);
    });
    updateTimerUI(QUESTION_MS);
  }

  function updateTimerUI(ms) {
    if (!els.timerValue || !els.timerBar) return;
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    els.timerValue.textContent = seconds + "s";
    els.timerBar.style.width = Math.max(0, Math.min(100, (ms / QUESTION_MS) * 100)) + "%";
    els.timer.classList.toggle("is-low", ms <= 5000);
  }

  function stopTimer() {
    if (state.timer.interval) clearInterval(state.timer.interval);
    state.timer.interval = 0;
    state.timer.running = false;
  }

  function tickTimer() {
    if (!state.timer.running || state.timer.paused) return;
    const remaining = Math.max(0, QUESTION_MS - (performance.now() - state.timer.start));
    state.timer.remaining = remaining;
    updateTimerUI(remaining);
    if (remaining <= 0) {
      stopTimer();
      handleTimeout();
    }
  }

  function startTimer() {
    stopTimer();
    state.timer.start = performance.now();
    state.timer.remaining = QUESTION_MS;
    state.timer.running = true;
    state.timer.paused = false;
    updateTimerUI(QUESTION_MS);
    state.timer.interval = setInterval(tickTimer, 100);
  }

  function pauseTimer() {
    if (!state.timer.running || state.timer.paused) return;
    state.timer.remaining = Math.max(0, QUESTION_MS - (performance.now() - state.timer.start));
    state.timer.paused = true;
  }

  function resumeTimer() {
    if (!state.timer.running || !state.timer.paused) return;
    state.timer.start = performance.now() - (QUESTION_MS - state.timer.remaining);
    state.timer.paused = false;
  }

  function handleTimeout() {
    if (state.selected < 0 || state.won) return;
    const index = state.selected;
    const person = state.board[index];
    state.missed.add(index);
    state.round.missed++;
    const tile = els.board.querySelector(`[data-index="${index}"]`);
    if (tile) {
      tile.classList.remove("is-active");
      tile.classList.add("is-missed");
      tile.disabled = true;
    }
    els.choices.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    els.feedback.textContent = `Waktu habis. Jawabannya ${person.answer}.`;
    els.feedback.className = "bingo-feedback wrong";
    state.selected = -1;
    updateProgress();
    toast("Waktu habis — pilih kotak lain.");
  }

  function selectTile(index) {
    if (state.won || state.busy) return;
    if (state.correct.has(index) || state.missed.has(index)) return;
    state.selected = index;
    els.board.querySelectorAll(".bingo-tile").forEach((tile) => {
      tile.classList.toggle("is-active", Number(tile.dataset.index) === index);
    });
    renderQuestion(index);
    startTimer();
    if (global.matchMedia && global.matchMedia("(max-width: 980px)").matches && els.stage) {
      els.stage.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function handleChoice(button) {
    if (state.selected < 0 || state.won || state.busy || button.disabled) return;
    const person = state.board[state.selected];
    if (button.dataset.answerId !== person.id) {
      button.disabled = true;
      button.classList.add("is-wrong");
      els.feedback.textContent = "Belum tepat — coba lagi sebelum waktu habis.";
      els.feedback.className = "bingo-feedback wrong";
      return;
    }

    const index = state.selected;
    const elapsed = Math.max(0, Math.min(QUESTION_MS, performance.now() - state.timer.start));
    const marks = new Set(state.correct);
    marks.add(index);
    const bingo = bingoLines(marks, state.size) > 0;
    stopTimer();
    state.busy = true;
    state.selected = -1;

    button.classList.add("is-correct");
    els.choices.querySelectorAll("button").forEach((choice) => { choice.disabled = true; });
    state.correct.add(index);
    state.round.correct = state.correct.size;
    const tile = els.board.querySelector(`[data-index="${index}"]`);
    if (tile) {
      tile.classList.remove("is-active");
      tile.classList.add("is-correct");
      tile.disabled = true;
    }
    updateProgress();
    els.feedback.textContent = "Menyimpan poin…";
    els.feedback.className = "bingo-feedback";

    let data = null;
    try {
      data = await award(1, elapsed, bingo, bingo);
      state.points = Number(data.points || state.points);
      state.round.points += Number(data.awarded || 0);
      updateUserUI();
      floatPoints(Number(data.awarded || 0));
      els.feedback.textContent = `Benar! ${person.answer} · +${fmtNum(data.awarded)} poin`;
      els.feedback.className = "bingo-feedback correct";
      refreshStats().catch(() => {});
    } catch (error) {
      els.feedback.textContent = `Benar! ${person.answer} · poin gagal disimpan.`;
      els.feedback.className = "bingo-feedback correct";
      toast("Poin Bingo gagal disimpan.");
      console.error("Bingo award failed:", error);
    }

    state.busy = false;
    if (bingo) {
      state.won = true;
      els.board.querySelectorAll(".bingo-tile").forEach((item) => { item.disabled = true; });
      setTimeout(() => showCelebration(), 420);
    }
  }

  function showCelebration() {
    const total = state.size * state.size;
    const duration = formatDuration(Date.now() - state.round.startedAt);
    els.celebrationCopy.textContent = `${state.correct.size} dari ${total} wajah benar · ${duration} · ${fmtNum(state.round.points)} poin putaran ini`;
    els.celebrationPoints.textContent = `+${fmtNum(state.round.points)}`;
    els.celebration.hidden = false;
    if (els.stage) els.stage.scrollIntoView({ behavior: "smooth", block: "center" });
    confetti();
    refreshStats().catch(() => {});
  }

  function floatPoints(points) {
    if (!points || !els.points) return;
    const card = els.points.closest(".bingo-points-card") || els.points;
    const rect = card.getBoundingClientRect();
    const node = document.createElement("span");
    node.className = "bingo-float";
    node.textContent = "+" + fmtNum(points);
    node.style.left = rect.left + rect.width / 2 + "px";
    node.style.top = rect.top + rect.height / 2 + "px";
    document.body.append(node);
    setTimeout(() => node.remove(), 1200);
  }

  function confetti() {
    if (!els.confetti) return;
    const colors = ["#f5c400", "#0f766e", "#0B2A5B", "#ffffff", "#e6f6ee"];
    els.confetti.replaceChildren();
    for (let i = 0; i < 70; i++) {
      const piece = document.createElement("span");
      piece.style.left = Math.random() * 100 + "%";
      piece.style.background = colors[i % colors.length];
      piece.style.width = 5 + Math.random() * 6 + "px";
      piece.style.height = 8 + Math.random() * 10 + "px";
      piece.style.animationDuration = 1.4 + Math.random() * 1.6 + "s";
      piece.style.animationDelay = Math.random() * 0.35 + "s";
      piece.style.setProperty("--dx", Math.random() * 160 - 80 + "px");
      piece.style.setProperty("--rot", Math.random() * 720 - 360 + "deg");
      els.confetti.append(piece);
    }
    setTimeout(() => els.confetti.replaceChildren(), 3200);
  }

  function startNewGame() {
    if (!state.participants.length) return;
    const total = state.size * state.size;
    if (state.participants.length < total) {
      toast(`Butuh minimal ${total} peserta untuk papan ${state.size} × ${state.size}.`);
      return;
    }
    stopTimer();
    state.board = shuffle(state.participants).slice(0, total);
    state.correct = new Set();
    state.missed = new Set();
    state.selected = -1;
    state.won = false;
    state.round = { correct: 0, missed: 0, points: 0, startedAt: Date.now() };
    if (els.celebration) els.celebration.hidden = true;
    renderBoard();
    updateProgress();
    showEmpty();
    updateTimerUI(QUESTION_MS);
  }

  function setSize(size) {
    if (!SIZES.includes(size) || size === state.size || state.loading) return;
    state.size = size;
    writeSize(size);
    updateSizeSwitch();
    if (!els.empty) return;
    if (state.open && state.loaded) {
      startNewGame();
      toast(`Papan ${size} × ${size} siap.`);
    }
  }

  function openLeaderboard() {
    if (!els.lbPanel) return;
    pauseTimer();
    els.lbBtn.setAttribute("aria-expanded", "true");
    els.lbPanel.hidden = false;
    requestAnimationFrame(() => els.lbPanel.classList.add("is-open"));
    refreshStats().catch(() => {});
  }

  function closeLeaderboard(immediate) {
    if (!els.lbPanel) return;
    els.lbBtn.setAttribute("aria-expanded", "false");
    els.lbPanel.classList.remove("is-open");
    if (immediate) {
      els.lbPanel.hidden = true;
    } else {
      setTimeout(() => {
        if (!els.lbPanel.classList.contains("is-open")) els.lbPanel.hidden = true;
      }, 300);
    }
    resumeTimer();
  }

  function renderLeaderboard() {
    if (!els.lbList) return;
    const rows = (state.leaderboard && state.leaderboard.rows) || [];
    if (!rows.length) {
      els.lbList.innerHTML = '<p class="bingo-lb-empty">Belum ada pemain. Jadilah yang pertama menutup garis.</p>';
    } else {
      els.lbList.innerHTML = rows.map((row) => `
        <div class="bingo-rank ${row.rank === state.rank ? "is-me" : ""}">
          <span class="bingo-rank-num">${row.rank}</span>
          <span class="bingo-rank-avatar">${initials(row.name)}</span>
          <span class="bingo-rank-copy"><b>${esc(row.name)}</b><small>${row.correct || 0} benar · ${row.bingos || 0} bingo</small></span>
          <span class="bingo-rank-points">${fmtNum(row.points)}</span>
        </div>`).join("");
    }
    if (els.lbMe) {
      els.lbMe.textContent = state.rank
        ? `Kamu: ${fmtNum(state.points)} poin · peringkat #${state.rank}`
        : "Main satu putaran untuk masuk papan skor.";
    }
    if (els.lbPlayers) els.lbPlayers.textContent = `${fmtNum(state.players)} pemain`;
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[char]));
  }

  function showLoading(on) {
    if (els.loading) els.loading.hidden = !on;
  }

  async function openModal() {
    if (state.open || state.loading) return;
    state.open = true;
    document.body.classList.add("bingo-open");
    els.overlay.hidden = false;
    requestAnimationFrame(() => els.overlay.classList.add("is-open"));
    if (els.close) els.close.focus({ preventScroll: true });
    refreshStats().catch(() => {});
    if (!state.loaded) {
      state.loading = true;
      showLoading(true);
      els.empty.hidden = true;
      els.play.hidden = true;
      try {
        state.participants = await loadParticipants();
        state.loaded = true;
        if (els.status) els.status.textContent = `${state.participants.length} wajah siap · ${state.size} × ${state.size}`;
      } catch (error) {
        state.loading = false;
        showLoading(false);
        els.empty.hidden = false;
        const copy = els.empty.querySelector("p");
        if (copy) copy.textContent = error.message || "Foto gagal dimuat dari Supabase. Coba lagi.";
        toast(error.message || "Bingo gagal dimuat.");
        return;
      }
      state.loading = false;
      showLoading(false);
      if (!state.open) return;
    }
    if (!state.board.length || state.won) startNewGame();
    else {
      renderBoard();
      updateProgress();
      showEmpty();
    }
    updateUserUI();
  }

  function closeModal() {
    if (!state.open) return;
    state.open = false;
    stopTimer();
    state.selected = -1;
    closeLeaderboard(true);
    els.overlay.classList.remove("is-open");
    setTimeout(() => {
      if (!state.open) els.overlay.hidden = true;
    }, 220);
    document.body.classList.remove("bingo-open");
    if (els.start) els.start.focus({ preventScroll: true });
  }

  function bind() {
    els.start = $("#bingoStart");
    els.overlay = $("#bingoModal");
    if (!els.start || !els.overlay) return false;
    els.close = $("#bingoClose");
    els.board = $("#bingoBoard");
    els.empty = $("#bingoEmpty");
    els.play = $("#bingoPlay");
    els.photo = $("#bingoPhoto");
    els.choices = $("#bingoChoices");
    els.feedback = $("#bingoFeedback");
    els.celebration = $("#bingoCelebration");
    els.celebrationCopy = $("#bingoCelebrationCopy");
    els.celebrationPoints = $("#bingoCelebrationPoints");
    els.playAgain = $("#bingoPlayAgain");
    els.celebrationClose = $("#bingoCelebrationClose");
    els.loading = $("#bingoLoading");
    els.stage = $(".bingo-stage");
    els.timer = $("#bingoTimer");
    els.timerValue = $("#bingoTimerValue");
    els.timerBar = $("#bingoTimerBar");
    els.progressLabel = $("#bingoProgressLabel");
    els.progressBar = $("#bingoProgressBar");
    els.linesLabel = $("#bingoLinesLabel");
    els.portraitIndex = $("#bingoPortraitIndex");
    els.reset = $("#bingoReset");
    els.shuffle = $("#bingoShuffle");
    els.sizeSwitch = $("#bingoSizeSwitch");
    els.cardSize = $("#bingoLaunchChip");
    els.status = $("#bingoStatus");
    els.cardPoints = $("#bingoCardPoints");
    els.cardRank = $("#bingoCardRank");
    els.userName = $("#bingoUserName");
    els.userMeta = $("#bingoUserMeta");
    els.avatar = $("#bingoAvatar");
    els.points = $("#bingoUserPoints");
    els.rank = $("#bingoUserRank");
    els.lbBtn = $("#bingoLeaderboardBtn");
    els.lbPanel = $("#bingoLeaderboardPanel");
    els.lbClose = $("#bingoLeaderboardClose");
    els.lbList = $("#bingoLeaderboardList");
    els.lbMe = $("#bingoLeaderboardMe");
    els.lbPlayers = $("#bingoLeaderboardPlayers");
    els.confetti = $("#bingoConfetti");

    els.start.addEventListener("click", openModal);
    els.close.addEventListener("click", closeModal);
    els.overlay.addEventListener("click", (event) => {
      if (event.target === els.overlay) closeModal();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !state.open) return;
      if (els.lbPanel && !els.lbPanel.hidden) closeLeaderboard();
      else closeModal();
    });
    els.board.addEventListener("click", (event) => {
      const tile = event.target.closest("[data-index]");
      if (tile) selectTile(Number(tile.dataset.index));
    });
    els.choices.addEventListener("click", (event) => {
      const choice = event.target.closest("[data-answer-id]");
      if (choice) handleChoice(choice);
    });
    els.reset.addEventListener("click", startNewGame);
    els.shuffle.addEventListener("click", startNewGame);
    els.playAgain.addEventListener("click", startNewGame);
    els.celebrationClose.addEventListener("click", closeModal);
    els.lbBtn.addEventListener("click", () => {
      if (els.lbPanel.hidden) openLeaderboard();
      else closeLeaderboard();
    });
    els.lbClose.addEventListener("click", () => closeLeaderboard());
    els.sizeSwitch.querySelectorAll("[data-bingo-size]").forEach((button) => {
      button.addEventListener("click", () => setSize(Number(button.dataset.bingoSize)));
    });
    return true;
  }

  function init() {
    if (started) return;
    const bridge = global.JH_SUPABASE;
    const session = bridge && typeof bridge.getSession === "function" ? bridge.getSession() : null;
    if (!session || !session.access_token) return;
    if (!bind()) return;
    started = true;
    state.size = readSize();
    state.user = {
      name: session.name || String(session.email || "").split("@")[0] || "Jetro User",
      role: session.role || "",
    };
    updateSizeSwitch();
    updateUserUI();
    updateProgress();
    updateTimerUI(QUESTION_MS);
    refreshStats().catch(() => {});
  }

  global.JHBingo = {
    QUESTION_MS,
    SIZES,
    bingoLines,
    pointsFor,
  };

  if (typeof document !== "undefined") {
    const start = () => init();
    document.addEventListener("DOMContentLoaded", () => {
      if (document.body && document.body.classList.contains("jh-ready")) start();
    });
    document.addEventListener("jh:unlocked", start);
    if (document.body && document.body.classList.contains("jh-ready")) start();
  }
})(typeof window !== "undefined" ? window : globalThis);
