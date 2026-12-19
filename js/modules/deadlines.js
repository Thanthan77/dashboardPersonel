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
    .eq("is_done", false)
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
  const activeDeadlines = deadlines.filter((d) => !Boolean(d.is_done));

  const listHtml = activeDeadlines.length === 0
    ? `<li class="deadlines-empty">Aucune échéance en cours</li>`
    : activeDeadlines.map((item) => {
        const done = Boolean(item.is_done);
        const label = item.title ?? item.text ?? "Échéance sans titre";
        const due = getDueMeta(item.due_date ?? item.deadline_at, done);

        return `
          <li class="deadline-item" data-id="${item.id}">
            <label class="deadline-left">
              <input
                type="checkbox"
                class="deadline-checkbox"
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
        <span class="card-subtitle">${activeDeadlines.length} restante(s)</span>
      </div>
    </div>

    <div class="card-content">
      <ul class="deadlines-list">${listHtml}</ul>
    </div>
  `;

  attachDeadlineEvents(widget, activeDeadlines);
}

function attachDeadlineEvents(widget, activeDeadlines) {
  const list = widget.querySelector(".deadlines-list");
  const subtitle = widget.querySelector(".card-subtitle");

  widget.querySelectorAll(".deadline-item").forEach((li) => {
    const id = li.dataset.id;
    const checkbox = li.querySelector(".deadline-checkbox");
    const index = activeDeadlines.findIndex((d) => String(d.id) === String(id));
    if (!checkbox || index === -1) return;

    checkbox.addEventListener("change", async () => {
      if (!checkbox.checked) return;

      checkbox.disabled = true;
      const ok = await updateDeadlineCompleted(id, true);

      if (!ok) {
        checkbox.disabled = false;
        checkbox.checked = false;
        return;
      }

      const currentIndex = activeDeadlines.findIndex((d) => String(d.id) === String(id));
      if (currentIndex !== -1) {
        activeDeadlines.splice(currentIndex, 1);
      }

      li.remove();

      if (subtitle) {
        subtitle.textContent = `${activeDeadlines.length} restante(s)`;
      }

      if (list && activeDeadlines.length === 0) {
        list.innerHTML = `<li class="deadlines-empty">Aucune échéance en cours</li>`;
      }
    });
  });
}