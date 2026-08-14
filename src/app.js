// ==========================================================================
// ScreenTime — shared data layer (localStorage-backed demo "API")
// Swap the functions in the DATA section for real fetch() calls when a
// backend exists; every page only talks to this layer, never to
// localStorage directly, so that swap is contained to one file.
// ==========================================================================

const SESSION_MINUTES = 15;

const KEYS = {
  children: "st_children",
  tasks: "st_tasks",
  balance: (id) => `st_balance_${id}`,
  session: (id) => `st_session_${id}`,
  sessionLog: "st_session_log",
  authRole: "st_auth_role",
  authChild: "st_auth_child",
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
}

function seedIfEmpty() {
  if (!localStorage.getItem(KEYS.children)) {
    writeJSON(KEYS.children, [
      { id: "1", name: "Amani" },
      { id: "2", name: "Zuri" },
    ]);
  }
  if (!localStorage.getItem(KEYS.tasks)) writeJSON(KEYS.tasks, []);
  if (!localStorage.getItem(KEYS.sessionLog)) writeJSON(KEYS.sessionLog, []);
}
seedIfEmpty();

// ---------------- DATA layer ----------------

const Data = {
  children() {
    return readJSON(KEYS.children, []);
  },
  childName(id) {
    return Data.children().find((c) => c.id === id)?.name ?? "Unknown";
  },
  tasks() {
    return readJSON(KEYS.tasks, []);
  },
  tasksFor(childId) {
    return Data.tasks()
      .filter((t) => t.childId === childId)
      .sort((a, b) => b.createdAt - a.createdAt);
  },
  submitTask({ childId, title, description, rewardMinutes }) {
    const tasks = Data.tasks();
    tasks.push({
      id: uid(),
      childId,
      title,
      description,
      rewardMinutes,
      status: "pending",
      createdAt: Date.now(),
      reviewedAt: null,
    });
    writeJSON(KEYS.tasks, tasks);
  },
  reviewTask(taskId, decision) {
    const tasks = Data.tasks();
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status !== "pending") return;
    task.status = decision;
    task.reviewedAt = Date.now();
    writeJSON(KEYS.tasks, tasks);
    if (decision === "approved") {
      Data.setBalance(task.childId, Data.balance(task.childId) + task.rewardMinutes);
    }
  },
  balance(childId) {
    return Number(localStorage.getItem(KEYS.balance(childId)) ?? 0);
  },
  setBalance(childId, minutes) {
    localStorage.setItem(KEYS.balance(childId), String(Math.max(0, minutes)));
  },
  sessionEndsAt(childId) {
    const v = localStorage.getItem(KEYS.session(childId));
    return v ? Number(v) : null;
  },
  startSession(childId) {
    const balance = Data.balance(childId);
    if (balance < SESSION_MINUTES) return null;
    Data.setBalance(childId, balance - SESSION_MINUTES);
    const endsAt = Date.now() + SESSION_MINUTES * 60 * 1000;
    localStorage.setItem(KEYS.session(childId), String(endsAt));
    const log = readJSON(KEYS.sessionLog, []);
    log.push({ id: uid(), childId, minutes: SESSION_MINUTES, startedAt: Date.now(), endedAt: null });
    writeJSON(KEYS.sessionLog, log);
    return endsAt;
  },
  endSession(childId) {
    localStorage.removeItem(KEYS.session(childId));
    const log = readJSON(KEYS.sessionLog, []);
    const last = [...log].reverse().find((s) => s.childId === childId && s.endedAt === null);
    if (last) {
      last.endedAt = Date.now();
      writeJSON(KEYS.sessionLog, log);
    }
  },
  sessionLog(childId) {
    const log = readJSON(KEYS.sessionLog, []);
    return childId ? log.filter((s) => s.childId === childId) : log;
  },
};

// ---------------- AUTH ----------------

const Auth = {
  role() {
    return localStorage.getItem(KEYS.authRole);
  },
  childId() {
    return localStorage.getItem(KEYS.authChild);
  },
  loginParent() {
    localStorage.setItem(KEYS.authRole, "parent");
    localStorage.removeItem(KEYS.authChild);
  },
  loginChild(childId) {
    localStorage.setItem(KEYS.authRole, "child");
    localStorage.setItem(KEYS.authChild, childId);
  },
  logout() {
    localStorage.removeItem(KEYS.authRole);
    localStorage.removeItem(KEYS.authChild);
  },
  requireRole(role) {
    if (Auth.role() !== role) {
      window.location.href = "index.html";
      return false;
    }
    return true;
  },
};

// ---------------- helpers ----------------

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

function formatWhen(ts) {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function markActiveNav() {
  const page = document.body.dataset.page;
  document.querySelectorAll(".nav-links a[data-page]").forEach((a) => {
    if (a.dataset.page === page) a.classList.add("active");
  });
}

function mountRoleBadge() {
  const slot = document.getElementById("nav-role-slot");
  if (!slot) return;
  const role = Auth.role();
  if (role === "parent") {
    slot.innerHTML = `<span class="role-badge">Parent</span>`;
  } else if (role === "child") {
    slot.innerHTML = `<span class="role-badge child">${escapeHtml(Data.childName(Auth.childId()))}</span>`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  markActiveNav();
  mountRoleBadge();

  const page = document.body.dataset.page;
  if (page === "login") initLoginPage();
  if (page === "dashboard") initParentDashboard();
  if (page === "child-dashboard") initChildDashboard();
  if (page === "tasks") initTasksPage();
  if (page === "reports") initReportsPage();
});

// ==========================================================================
// LOGIN PAGE
// ==========================================================================

function initLoginPage() {
  const childSelect = document.getElementById("child-login-select");
  if (childSelect) {
    childSelect.innerHTML = Data.children()
      .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
      .join("");
  }

  document.getElementById("parent-login-btn")?.addEventListener("click", () => {
    Auth.loginParent();
    window.location.href = "dashboard.html";
  });

  document.getElementById("child-login-btn")?.addEventListener("click", () => {
    const childId = childSelect?.value ?? Data.children()[0]?.id;
    if (!childId) return;
    Auth.loginChild(childId);
    window.location.href = "child-dashboard.html";
  });
}

// ==========================================================================
// PARENT DASHBOARD
// ==========================================================================

function initParentDashboard() {
  if (!Auth.requireRole("parent")) return;

  renderParentSummary();
  renderChildStatusCards();
  renderReviewQueue();

  setInterval(() => {
    renderParentSummary();
    renderChildStatusCards();
    renderReviewQueue();
  }, 3000);

  document.getElementById("child-task-list")?.addEventListener("click", handleReviewClick);
  document.getElementById("review-queue")?.addEventListener("click", handleReviewClick);
}

function handleReviewClick(e) {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const { action, taskId } = btn.dataset;
  Data.reviewTask(taskId, action === "approve" ? "approved" : "rejected");
  renderParentSummary();
  renderChildStatusCards();
  renderReviewQueue();
}

function renderParentSummary() {
  const tasks = Data.tasks();
  const pending = tasks.filter((t) => t.status === "pending").length;
  const approved = tasks.filter((t) => t.status === "approved").length;
  const totalMinutes = Data.children().reduce((sum, c) => sum + Data.balance(c.id), 0);

  setText("stat-children", Data.children().length);
  setText("stat-pending", pending);
  setText("stat-approved", approved);
  setText("stat-minutes", totalMinutes);
}

function renderChildStatusCards() {
  const wrap = document.getElementById("child-status-grid");
  if (!wrap) return;
  const children = Data.children();
  wrap.innerHTML = children
    .map((c) => {
      const balance = Data.balance(c.id);
      const activeEnd = Data.sessionEndsAt(c.id);
      const isActive = activeEnd && activeEnd > Date.now();
      const pendingCount = Data.tasksFor(c.id).filter((t) => t.status === "pending").length;
      return `
        <div class="data-row ${isActive ? "status-approved" : "status-pending"}">
          <div class="data-row-head">
            <strong>${escapeHtml(c.name)}</strong>
            <span class="badge ${isActive ? "approved" : "pending"}">${isActive ? "Screen unlocked" : "Locked"}</span>
          </div>
          <p>${balance} min available${pendingCount ? ` · ${pendingCount} task${pendingCount > 1 ? "s" : ""} awaiting review` : ""}</p>
        </div>`;
    })
    .join("");
}

function renderReviewQueue() {
  const wrap = document.getElementById("review-queue");
  if (!wrap) return;
  const pending = Data.tasks()
    .filter((t) => t.status === "pending")
    .sort((a, b) => a.createdAt - b.createdAt);

  if (pending.length === 0) {
    wrap.innerHTML = `<div class="empty-state">No tasks waiting for review. New submissions will appear here.</div>`;
    return;
  }

  wrap.innerHTML = pending
    .map(
      (t) => `
      <div class="data-row status-pending">
        <div class="data-row-head">
          <strong>${escapeHtml(t.title)}</strong>
          <span class="badge pending">${t.rewardMinutes} min requested</span>
        </div>
        <p>${escapeHtml(t.description)}</p>
        <span class="meta">${escapeHtml(Data.childName(t.childId))} · submitted ${formatWhen(t.createdAt)}</span>
        <div class="button-row" style="margin-top:0.5rem;">
          <button class="button primary small" data-action="approve" data-task-id="${t.id}">Approve</button>
          <button class="button ghost small" data-action="reject" data-task-id="${t.id}">Reject</button>
        </div>
      </div>`
    )
    .join("");
}

// ==========================================================================
// CHILD DASHBOARD
// ==========================================================================

function initChildDashboard() {
  if (!Auth.requireRole("child")) return;
  const childId = Auth.childId();

  const taskForm = document.getElementById("task-form");
  const taskResponse = document.getElementById("task-response");
  const minutesDisplay = document.getElementById("child-minutes");
  const useTimeButton = document.getElementById("use-time-button");
  const lockUseTimeButton = document.getElementById("lock-use-time-button");
  const lockOverlay = document.getElementById("lock-overlay");
  const screenBalance = document.querySelector(".screen-balance");
  const sessionMessage = document.getElementById("session-message");
  const sessionCountdown = document.getElementById("session-countdown");
  const sessionState = document.getElementById("session-state");
  const sessionStateDetail = document.getElementById("session-state-detail");

  let countdownInterval = null;

  // Prefill / lock the child field to the logged-in child — no impersonation.
  const childField = taskForm?.querySelector('[name="childId"]');
  if (childField) {
    childField.value = childId;
    if (childField.tagName === "SELECT") childField.disabled = true;
  }
  const childLabel = document.getElementById("current-child-name");
  if (childLabel) childLabel.textContent = Data.childName(childId);

  taskForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const formData = new FormData(taskForm);
    const title = formData.get("title")?.toString().trim();
    const description = formData.get("description")?.toString().trim();
    const rewardMinutes = Number(formData.get("rewardMinutes"));

    if (!title || !description || !rewardMinutes || rewardMinutes < 5) {
      taskResponse.textContent = "Fill in a title, description, and at least 5 minutes.";
      taskResponse.className = "form-response error";
      return;
    }

    Data.submitTask({ childId, title, description, rewardMinutes });
    taskForm.reset();
    if (childField) childField.value = childId;
    taskResponse.textContent = "Task submitted. A parent will review it soon.";
    taskResponse.className = "form-response success";
    renderTaskList();
    updateSessionUI();
  });

  function renderTaskList() {
    const list = document.getElementById("child-task-list");
    if (!list) return;
    const tasks = Data.tasksFor(childId);
    if (tasks.length === 0) {
      list.innerHTML = `<div class="empty-state">No tasks submitted yet — submit one above to start earning minutes.</div>`;
      return;
    }
    list.innerHTML = tasks
      .map(
        (t) => `
        <div class="data-row status-${t.status}">
          <div class="data-row-head">
            <strong>${escapeHtml(t.title)}</strong>
            <span class="badge ${t.status}">${t.status}</span>
          </div>
          <p>${escapeHtml(t.description)}</p>
          <span class="meta">${t.rewardMinutes} min requested · submitted ${formatWhen(t.createdAt)}</span>
        </div>`
      )
      .join("");
  }

  function unlockUI() {
    lockOverlay?.classList.add("hidden");
    screenBalance?.classList.add("session-active");
  }

  function lockUI() {
    lockOverlay?.classList.remove("hidden");
    screenBalance?.classList.remove("session-active");
    if (sessionCountdown) sessionCountdown.textContent = "";
  }

  function runCountdown(endsAt) {
    clearInterval(countdownInterval);
    countdownInterval = setInterval(() => {
      const msLeft = endsAt - Date.now();
      if (msLeft <= 0) {
        clearInterval(countdownInterval);
        Data.endSession(childId);
        lockUI();
        if (sessionMessage) {
          sessionMessage.textContent = "Time's up — the phone has locked again.";
          sessionMessage.className = "";
        }
        updateSessionUI();
        return;
      }
      const secondsLeft = Math.ceil(msLeft / 1000);
      const mins = Math.floor(secondsLeft / 60);
      const secs = secondsLeft % 60;
      if (sessionCountdown) {
        sessionCountdown.textContent = `Locks again in ${mins}:${String(secs).padStart(2, "0")}`;
      }
    }, 1000);
  }

  function updateSessionUI() {
    const balance = Data.balance(childId);
    const activeEnd = Data.sessionEndsAt(childId);
    const hasPending = Data.tasksFor(childId).some((t) => t.status === "pending");

    if (minutesDisplay) minutesDisplay.textContent = balance;

    const canUnlock = balance >= SESSION_MINUTES;
    [useTimeButton, lockUseTimeButton].forEach((btn) => {
      if (btn) btn.disabled = !canUnlock;
    });

    if (activeEnd && activeEnd > Date.now()) {
      unlockUI();
      runCountdown(activeEnd);
      if (sessionState) sessionState.textContent = "Unlocked";
      if (sessionStateDetail) sessionStateDetail.textContent = "Phone unlocked and closing automatically when time runs out.";
      return;
    }

    if (activeEnd) Data.endSession(childId); // stale/expired session, clean up
    lockUI();

    if (sessionState && sessionStateDetail) {
      if (canUnlock) {
        sessionState.textContent = "Ready";
        sessionStateDetail.textContent = `You have ${balance} approved minutes. Tap "Use ${SESSION_MINUTES} Minutes" to unlock.`;
      } else if (hasPending) {
        sessionState.textContent = "Pending approval";
        sessionStateDetail.textContent = "Waiting for a parent to review your task.";
      } else {
        sessionState.textContent = "Locked";
        sessionStateDetail.textContent = "Submit a task and wait for approval.";
      }
    }
  }

  function useTime() {
    const endsAt = Data.startSession(childId);
    if (!endsAt) {
      if (sessionMessage) {
        sessionMessage.textContent = "Not enough approved minutes yet.";
        sessionMessage.className = "form-response error";
      }
      return;
    }
    if (sessionMessage) {
      sessionMessage.textContent = `Phone unlocked and closing in ${SESSION_MINUTES} minutes.`;
      sessionMessage.className = "form-response success";
    }
    updateSessionUI();
  }

  useTimeButton?.addEventListener("click", useTime);
  lockUseTimeButton?.addEventListener("click", useTime);

  renderTaskList();
  updateSessionUI();

  // Poll so parent-side approvals reflect without a manual refresh.
  setInterval(() => {
    renderTaskList();
    updateSessionUI();
  }, 3000);
}

// ==========================================================================
// TASKS PAGE (full task history — child sees their own, parent sees all)
// ==========================================================================

function initTasksPage() {
  const role = Auth.role();
  if (!role) {
    window.location.href = "index.html";
    return;
  }

  const filterBar = document.getElementById("task-filter-bar");
  const list = document.getElementById("all-task-list");
  let activeFilter = "all";

  function render() {
    const childId = role === "child" ? Auth.childId() : null;
    let tasks = childId ? Data.tasksFor(childId) : Data.tasks().sort((a, b) => b.createdAt - a.createdAt);
    if (activeFilter !== "all") tasks = tasks.filter((t) => t.status === activeFilter);

    if (tasks.length === 0) {
      list.innerHTML = `<div class="empty-state">No tasks match this filter yet.</div>`;
      return;
    }

    list.innerHTML = tasks
      .map(
        (t) => `
        <div class="data-row status-${t.status}">
          <div class="data-row-head">
            <strong>${escapeHtml(t.title)}</strong>
            <span class="badge ${t.status}">${t.status}</span>
          </div>
          <p>${escapeHtml(t.description)}</p>
          <span class="meta">${role === "parent" ? escapeHtml(Data.childName(t.childId)) + " · " : ""}${t.rewardMinutes} min · submitted ${formatWhen(t.createdAt)}${t.reviewedAt ? ` · reviewed ${formatWhen(t.reviewedAt)}` : ""}</span>
        </div>`
      )
      .join("");
  }

  filterBar?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-filter]");
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    filterBar.querySelectorAll("button").forEach((b) => b.classList.toggle("primary", b === btn));
    filterBar.querySelectorAll("button").forEach((b) => b.classList.toggle("ghost", b !== btn));
    render();
  });

  render();
  setInterval(render, 4000);
}

// ==========================================================================
// REPORTS PAGE
// ==========================================================================

function initReportsPage() {
  const role = Auth.role();
  if (!role) {
    window.location.href = "index.html";
    return;
  }

  const childId = role === "child" ? Auth.childId() : null;
  const children = childId ? Data.children().filter((c) => c.id === childId) : Data.children();

  const allTasks = Data.tasks();
  const relevant = (t) => !childId || t.childId === childId;

  const approvedMinutes = allTasks.filter((t) => t.status === "approved" && relevant(t)).reduce((s, t) => s + t.rewardMinutes, 0);
  const pendingCount = allTasks.filter((t) => t.status === "pending" && relevant(t)).length;
  const remainingMinutes = children.reduce((s, c) => s + Data.balance(c.id), 0);

  setText("report-approved-minutes", approvedMinutes);
  setText("report-pending-tasks", pendingCount);
  setText("report-remaining-minutes", remainingMinutes);

  const perChild = document.getElementById("report-per-child");
  if (perChild) {
    perChild.innerHTML = children
      .map((c) => {
        const log = Data.sessionLog(c.id);
        const sessionsUsed = log.length;
        const minutesUsed = log.reduce((s, entry) => s + entry.minutes, 0);
        return `
          <div class="data-row">
            <div class="data-row-head">
              <strong>${escapeHtml(c.name)}</strong>
              <span class="badge approved">${Data.balance(c.id)} min available</span>
            </div>
            <p>${sessionsUsed} session${sessionsUsed === 1 ? "" : "s"} used · ${minutesUsed} min spent total</p>
          </div>`;
      })
      .join("") || `<div class="empty-state">No activity yet.</div>`;
  }

  const history = document.getElementById("report-history");
  if (history) {
    const log = (childId ? Data.sessionLog(childId) : Data.sessionLog()).sort((a, b) => b.startedAt - a.startedAt).slice(0, 20);
    history.innerHTML =
      log
        .map(
          (entry) => `
        <div class="data-row">
          <div class="data-row-head">
            <strong>${escapeHtml(Data.childName(entry.childId))}</strong>
            <span class="badge ${entry.endedAt ? "approved" : "pending"}">${entry.endedAt ? "Completed" : "In progress"}</span>
          </div>
          <span class="meta">${entry.minutes} min · started ${formatWhen(entry.startedAt)}</span>
        </div>`
        )
        .join("") || `<div class="empty-state">No screen sessions logged yet.</div>`;
  }
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}
