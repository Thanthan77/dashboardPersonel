import { supabase } from "./supabaseClient.js";
import { STUDYQUEST_USER_ID, DEADLINES_TABLE } from "./config.js";

export async function initDeadlines() {
  const widget = document.getElementById("tasks-widget");
  if (!widget) return;

  renderLoading(widget);

  const deadlines = await fetchDeadlines();
  renderDeadlinesWidget(widget, deadlines);
}

async function fetchDeadlines() {
  if (!STUDYQUEST_USER_ID || STUDYQUEST_USER_ID === "TON-UUID-STUDYQUEST") {
    return [];
  }

  const { data, error } = await supabase
    .from(DEADLINES_TABLE)
    .select("*")
    .eq("profile_id", STUDYQUEST_USER_ID)
    .order("due_date", { ascending: true, nullsFirst: false });

  if (error) {
    console.error("Erreur lecture échéances StudyQuest :", error.message);
    return [];
  }

  return data ?? [];
}

async function updateDeadlineCompleted(id, isDone) {
  const { error } = await supabase
    .from(DEADLINES_TABLE)
    .update({ is_done: Boolean(isDone) })
    .eq("id", id)
    .eq("profile_id", STUDYQUEST_USER_ID);

  if (error) {
    console.error("Erreur mise à jour échéance :", error.message);
    return false;
  }

  return true;
}

function parseLocalDate(rawDate) {
  if (typeof rawDate === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawDate.trim());
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      return new Date(year, month - 1, day);
    }
  }
  return new Date(rawDate);
}

function getDueMeta(rawDate, isDone = false) {
  if (isDone) {
    return { label: "Complété", urgency: "is-done" };
  }

  if (!rawDate) {
    return { label: "En cours", urgency: "is-progress" };
  }

  const target = parseLocalDate(rawDate);
  if (Number.isNaN(target.getTime())) {
    return { label: "En cours", urgency: "is-progress" };
  }

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const diffDays = Math.round((startTarget - startToday) / (1000 * 60 * 60 * 24));

  const formatted = target.toLocaleDateString("fr-CA", {
    day: "numeric",
    month: "short"
  });

  if (diffDays < 0) return { label: `${formatted} · En cours`, urgency: "is-progress" };
  if (diffDays === 0) return { label: `${formatted} · Aujourd'hui`, urgency: "is-soon" };
  if (diffDays === 1) return { label: `${formatted} · Demain`, urgency: "is-soon" };
  if (diffDays <= 3) return { label: `${formatted} · J-${diffDays}`, urgency: "is-soon" };
  return { label: `${formatted} · J-${diffDays}`, urgency: "is-progress" };
}

function renderLoading(widget) {
  widget.innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">ÉCHÉANCES</h2>
        <span class="card-subtitle">Chargement StudyQuest...</span>
      </div>
    </div>
    <div class="card-content">
      <p class="deadlines-empty">Récupération des échéances...</p>
    </div>
  `;
}

function renderDeadlinesWidget(widget, deadlines) {
  const completedCount = deadlines.filter((d) => Boolean(d.is_done)).length;

  const listHtml = deadlines.length === 0
    ? `<li class="deadlines-empty">Aucune échéance trouvée</li>`
    : deadlines.map((item) => {
        const done = Boolean(item.is_done);
        const label = item.title ?? item.text ?? "Échéance sans titre";
        const due = getDueMeta(item.due_date ?? item.deadline_at, done);

        return `
          <li class="deadline-item ${done ? "completed" : ""}" data-id="${item.id}">
            <label class="deadline-left">
              <input
                type="checkbox"
                class="deadline-checkbox"
                ${done ? "checked" : ""}
              />
              <span class="deadline-text">${label}</span>
            </label>
            <span class="deadline-date ${due.urgency}">${due.label}</span>
          </li>
        `;
      }).join("");

  widget.innerHTML = `
    <div class="card-header">
      <div>
        <h2 class="card-title">ÉCHÉANCES</h2>
        <span class="card-subtitle">${completedCount} / ${deadlines.length} complétée(s)</span>
      </div>
    </div>

    <div class="card-content">
      <ul class="deadlines-list">${listHtml}</ul>
    </div>
  `;

  attachDeadlineEvents(widget, deadlines);
}

function attachDeadlineEvents(widget, deadlines) {
  widget.querySelectorAll(".deadline-item").forEach((li) => {
    const id = li.dataset.id;
    const checkbox = li.querySelector(".deadline-checkbox");
    const dateBadge = li.querySelector(".deadline-date");
    const current = deadlines.find((d) => String(d.id) === String(id));
    if (!checkbox || !current) return;

    checkbox.addEventListener("change", async () => {
      const nextState = Boolean(checkbox.checked);
      checkbox.disabled = true;

      const ok = await updateDeadlineCompleted(id, nextState);
      checkbox.disabled = false;

      if (!ok) {
        checkbox.checked = !nextState;
        return;
      }

      current.is_done = nextState;
      li.classList.toggle("completed", nextState);

      if (dateBadge) {
        const nextDue = getDueMeta(current.due_date ?? current.deadline_at, nextState);
        dateBadge.textContent = nextDue.label;
        dateBadge.className = `deadline-date ${nextDue.urgency}`;
      }

      const updatedCompleted = deadlines.filter((d) => Boolean(d.is_done)).length;
      const subtitle = widget.querySelector(".card-subtitle");
      if (subtitle) {
        subtitle.textContent = `${updatedCompleted} / ${deadlines.length} complétée(s)`;
      }
    });
  });
}