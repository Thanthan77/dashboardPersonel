// URL du proxy Cloudflare Workers
const PROXY_URL = "https://proxy12.ethanqc-chea.workers.dev/?url=";

// Clé de cache localStorage (par saison)
const CACHE_PREFIX = "canadiens_schedule_";

// Helper Fetch JSON
async function getJson(url) {
  try {
    const response = await fetch(url);
    const text = await response.text();

    if (!response.ok) {
      console.error(`Erreur HTTP ${response.status}:`, text.slice(0, 200));
      return null;
    }

    try {
      return JSON.parse(text);
    } catch (e) {
      console.error("Réponse reçue (pas du JSON) :", text.slice(0, 200));
      return null;
    }
  } catch (e) {
    console.error("Erreur fetch :", e);
    return null;
  }
}

function getCurrentSeasonId() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const seasonStart = month >= 9 ? year : year - 1;
  return `${seasonStart}${seasonStart + 1}`;
}

function readCache(cacheKey) {
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.futurs_par_mois ? parsed : null;
  } catch (e) {
    console.warn("Lecture cache localStorage impossible :", e);
    return null;
  }
}

function writeCache(cacheKey, data) {
  try {
    localStorage.setItem(cacheKey, JSON.stringify(data));
  } catch (e) {
    console.warn("Écriture cache localStorage impossible :", e);
  }
}

// Récupération des données NHL des Canadiens (1 appel puis localStorage)
async function getMatchsCanadiens({ forceRefresh = false } = {}) {
  const team = "MTL";
  const seasonId = getCurrentSeasonId();
  const cacheKey = `${CACHE_PREFIX}${seasonId}`;

  if (!forceRefresh) {
    const cached = readCache(cacheKey);
    if (cached) return cached;
  }

  const targetUrl = `https://api-web.nhle.com/v1/club-schedule-season/${team}/${seasonId}`;
  const apiUrl = `${PROXY_URL}${encodeURIComponent(targetUrl)}`;
  const data = await getJson(apiUrl);

  if (!data?.games) {
    return readCache(cacheKey);
  }

  const frenchMonths = {
    "09": "Septembre", "10": "Octobre", "11": "Novembre", "12": "Décembre",
    "01": "Janvier", "02": "Février", "03": "Mars", "04": "Avril", "05": "Mai", "06": "Juin"
  };

  const result = { futurs_par_mois: {} };

  for (const match of data.games) {
    if (match.gameState !== "FUT") continue;

    const date = match.gameDate;
    if (!date) continue;

    const monthNum = date.substring(5, 7);
    const monthName = frenchMonths[monthNum] || `Mois ${monthNum}`;
    const home = match.homeTeam?.abbrev;
    const away = match.awayTeam?.abbrev;
    const isHome = home === team;

    const startTimeUtc = match.startTimeUTC;
    const localDate = new Date(startTimeUtc);
    const heureLocale = localDate.toLocaleTimeString("fr-CA", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Montreal"
    });

    const formattedFuture = {
      Date: date,
      StartTimeUTC: startTimeUtc,
      Heure: heureLocale,
      Adversaire: isHome ? away : home,
      LogoHome: match.homeTeam?.logo,
      LogoAway: match.awayTeam?.logo,
      Domicile: isHome,
    };

    if (!result.futurs_par_mois[monthName]) {
      result.futurs_par_mois[monthName] = [];
    }

    result.futurs_par_mois[monthName].push(formattedFuture);
  }

  writeCache(cacheKey, result);
  return result;
}

// Helper pour le texte de décompte
function getCountdownText(startTimeUtc) {
  if (!startTimeUtc) return "Prochainement";

  const matchDateTime = new Date(startTimeUtc);
  const now = new Date();
  const diffMs = matchDateTime - now;

  if (diffMs <= 0) return "Match imminent ou en cours";

  const totalMinutes = Math.floor(diffMs / (1000 * 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `Dans ${days} jour${days > 1 ? "s" : ""}`;
  }

  return `Dans ${hours} heure${hours > 1 ? "s" : ""} ${minutes} minute${minutes > 1 ? "s" : ""}`;
}

// Fonction exportée principale
export async function initCanadiens(options = {}) {
  const canadiensCard = document.getElementById("canadiens-widget");
  if (!canadiensCard) return;

  renderLoading(canadiensCard);

  try {
    const data = await getMatchsCanadiens(options);

    if (!data || !data.futurs_par_mois) {
      renderNoMatch(canadiensCard);
      return;
    }

    const now = Date.now();
    const allFutureMatches = Object.values(data.futurs_par_mois)
      .flat()
      .filter((m) => new Date(m.StartTimeUTC).getTime() >= now - 3 * 60 * 60 * 1000)
      .sort((a, b) => new Date(a.StartTimeUTC) - new Date(b.StartTimeUTC));

    if (allFutureMatches.length === 0) {
      renderNoMatch(canadiensCard);
      return;
    }

    const match = allFutureMatches[0];
    const isHome = match.Domicile;
    const locationText = isHome ? "Centre Bell" : `Extérieur (${match.Adversaire})`;

    const logoHomeUrl = match.LogoHome || "https://assets.nhle.com/logos/nhl/svg/MTL_light.svg";
    const logoAwayUrl = match.LogoAway || "https://assets.nhle.com/logos/nhl/svg/MTL_light.svg";

    const matchDate = new Date(`${match.Date}T12:00:00`);
    const dayName = matchDate.toLocaleDateString("fr-CA", { weekday: "long" });
    const capitalizedDay = dayName.charAt(0).toUpperCase() + dayName.slice(1);
    const dateAndHour = `${capitalizedDay}, ${match.Heure}`;

    const countdown = getCountdownText(match.StartTimeUTC);

    canadiensCard.innerHTML = `
      <div class="card-header">
        <h2 class="card-title">CANADIENS DE MONTRÉAL</h2>
        <span class="card-subtitle">LNH</span>
      </div>
      <div class="card-content">
        <div class="match-versus-container">
          <img class="team-logo" src="${logoHomeUrl}" alt="Équipe Domicile">
          <span class="versus-divider">VS</span>
          <img class="team-logo" src="${logoAwayUrl}" alt="Équipe Visiteuse">
        </div>
        <p class="match-details">${dateAndHour} — <strong>${locationText}</strong></p>
        <p class="match-countdown">${countdown}</p>
      </div>
    `;
  } catch (error) {
    console.error("Erreur initCanadiens :", error);
    renderNoMatch(canadiensCard);
  }
}

function renderLoading(container) {
  container.innerHTML = `
    <div class="card-header">
      <h2 class="card-title">CANADIENS DE MONTRÉAL</h2>
      <span class="card-subtitle">LNH</span>
    </div>
    <div class="card-content">
      <div class="canadiens-status-message">Chargement du prochain match...</div>
    </div>
  `;
}

function renderNoMatch(container) {
  container.innerHTML = `
    <div class="card-header">
      <h2 class="card-title">CANADIENS DE MONTRÉAL</h2>
      <span class="card-subtitle">LNH</span>
    </div>
    <div class="card-content">
      <div class="canadiens-status-message">Aucun match futur prévu.</div>
    </div>
  `;
}