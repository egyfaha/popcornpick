// =====================================================
//  MOVIE NIGHT PICKER
//  The movie + service lists live in movies.js.
//  This file is the logic, in this order:
//    1. Settings + saved state
//    2. Spelling helpers (typo-tolerant matching)
//    3. Screens + progress bar
//    4. Q1 services, Q2 genres, Q3 actor, Q4 series, Q5 keywords
//    5. Keyword search
//    6. Recommending + results
//    7. My Movies (seen list + ratings)
// =====================================================

// ---------- 1. SETTINGS + STATE ----------

const GENRES = ["2000s", "horror", "romance", "comedy", "action", "thriller", "mystery", "lighthearted", "serious"];
const GENRE_EMOJI = {
  "2000s": "📼", horror: "👻", romance: "💘", comedy: "😂", action: "💥",
  thriller: "😱", mystery: "🔍", lighthearted: "🌈", serious: "🎻",
};
const STEP_LABELS = ["apps", "genres", "actor", "series", "keywords"];
const MAX_GENRES = 3;
const QUESTION_SCREENS = ["screen-services", "screen-genres", "screen-actor", "screen-series", "screen-keywords"];

const state = {
  services: [],      // e.g. ["Netflix", "Hulu"]
  genres: [],        // up to 3 from GENRES
  actor: null,       // confirmed actor name, or null for "none"
  actorDone: false,  // true once they've confirmed an actor or typed none
  series: "any",     // "series", "standalone" or "any"
  keywords: [],      // words typed in Q5
  shown: [],         // titles already shown on the results screen
  currentScreen: "intro",
  screenBeforeDiary: "intro",
};

// The "seen" list is saved in the browser (localStorage) so it's still
// there next time you visit. Format: { "Movie Title": rating } where
// rating is 0 (not rated yet) or 1-5 stars.
const STORAGE_KEY = "movieNightPicker.seen";
let seen = loadSeen();

function loadSeen() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function saveSeen() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seen));
  } catch (e) {
    // If the browser blocks storage, the list just won't be remembered
  }
  updateDiaryCount();
}

// ---------- 2. SPELLING HELPERS ----------

// Makes text easy to compare: lowercase, no accents, "+" becomes "plus",
// no punctuation. "Zoë Kravitz" -> "zoe kravitz", "Disney+" -> "disney plus"
function normalize(text) {
  return text
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // strip accents
    .replace(/\+/g, " plus")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Levenshtein distance = how many single-letter changes (add, remove or
// swap a letter) it takes to turn word a into word b.
// "netflx" -> "netflix" is 1 change.
function editDistance(a, b) {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid = [];
  for (let i = 0; i < rows; i++) {
    grid.push(new Array(cols).fill(0));
    grid[i][0] = i;
  }
  for (let j = 0; j < cols; j++) grid[0][j] = j;

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(
        grid[i - 1][j] + 1,       // remove a letter
        grid[i][j - 1] + 1,       // add a letter
        grid[i - 1][j - 1] + cost // swap a letter
      );
    }
  }
  return grid[a.length][b.length];
}

// How many typos we forgive. Short words only get 1, otherwise
// "max" and "hbo" would match almost anything.
function allowedTypos(word) {
  return word.length <= 4 ? 1 : 2;
}

// Finds the closest match for what the user typed.
// options: [{ value: anything, forms: ["ways", "to", "spell", "it"] }]
// Returns { value, distance } or null if nothing is close enough.
function closestMatch(typed, options) {
  const input = normalize(typed);
  if (!input) return null;

  let best = null;
  options.forEach((option) => {
    option.forms.forEach((form) => {
      const target = normalize(form);
      // compare with and without spaces ("disneyplus" vs "disney plus")
      const d = Math.min(
        editDistance(input, target),
        editDistance(input.replace(/ /g, ""), target.replace(/ /g, ""))
      );
      if (d <= allowedTypos(target) && (!best || d < best.distance)) {
        best = { value: option.value, distance: d };
      }
    });
  });
  return best;
}

// Makes user-typed text safe to put inside HTML
function escapeHTML(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Shows a yes/no question inside a feedback box
function askToConfirm(box, questionHTML, onYes, onNo) {
  box.innerHTML = `
    <div class="confirm">
      <p>${questionHTML}</p>
      <button class="btn small red yes">Yes!</button>
      <button class="btn small outline no">No</button>
    </div>`;
  box.querySelector(".yes").addEventListener("click", onYes);
  box.querySelector(".no").addEventListener("click", onNo);
}

// ---------- 3. SCREENS + PROGRESS BAR ----------

// id is "intro" for the landing page, or the id of a quiz screen
function showScreen(id) {
  const onIntro = id === "intro";
  document.getElementById("intro").classList.toggle("hidden", !onIntro);
  document.getElementById("quiz").classList.toggle("hidden", onIntro);

  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  if (!onIntro) document.getElementById(id).classList.add("active");

  if (id !== "screen-diary") state.currentScreen = id;
  drawProgress(id);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function drawProgress(id) {
  const bar = document.getElementById("progress");
  const step = QUESTION_SCREENS.indexOf(id);
  const done = id === "screen-results";
  bar.style.display = id === "screen-diary" || id === "intro" ? "none" : "";

  bar.innerHTML = STEP_LABELS.map((label, i) => {
    let cls = "step";
    if (done || i < step) cls += " done";
    if (i === step) cls += " current";
    const mark = done || i < step ? "✓" : i + 1;
    return `<span class="${cls}"><b>${mark}</b>${label}</span>`;
  }).join("");
}

// All the "start quiz" buttons on the intro page and header
document.querySelectorAll(".start-quiz").forEach((btn) => {
  btn.addEventListener("click", () => showScreen(state.currentScreen === "intro" ? "screen-services" : state.currentScreen));
});

// Clicking the logo goes back to the intro page
document.getElementById("logo-link").addEventListener("click", (event) => {
  event.preventDefault();
  showScreen("intro");
});

// "how it works" in the header: show the intro and scroll down to that section
document.getElementById("how-link").addEventListener("click", (event) => {
  event.preventDefault();
  showScreen("intro");
  setTimeout(() => document.getElementById("how").scrollIntoView({ behavior: "smooth" }), 50);
});

// Every "← Back" button goes to the previous question
document.querySelectorAll(".back").forEach((btn) => {
  btn.addEventListener("click", () => {
    const i = QUESTION_SCREENS.indexOf(state.currentScreen);
    if (i > 0) showScreen(QUESTION_SCREENS[i - 1]);
  });
});

// ---------- 4a. Q1: SERVICES ----------

const serviceForm = document.getElementById("service-form");
const serviceInput = document.getElementById("service-input");
const serviceFeedback = document.getElementById("service-feedback");

serviceForm.addEventListener("submit", (event) => {
  event.preventDefault(); // stops the page from reloading
  const typed = serviceInput.value.trim();
  if (!typed) return;

  const options = SERVICES.map((s) => ({ value: s, forms: [s.name, ...s.aliases] }));
  const match = closestMatch(typed, options);

  if (!match) {
    serviceFeedback.innerHTML = `<p class="oops">Hmm, I couldn't find "<b>${escapeHTML(typed)}</b>". Try checking the spelling? I know: ${SERVICES.map((s) => s.name).join(", ")}.</p>`;
    return;
  }

  const service = match.value;
  if (state.services.includes(service.name)) {
    serviceFeedback.innerHTML = `<p class="oops">You already added <b>${service.name}</b>!</p>`;
    serviceInput.value = "";
    return;
  }

  if (match.distance === 0) {
    addService(service);
  } else {
    askToConfirm(
      serviceFeedback,
      `Did you mean <b>${service.name}</b>? <a href="${service.url}" target="_blank" rel="noopener">${service.url.replace("https://", "")}</a>`,
      () => addService(service),
      () => { serviceFeedback.innerHTML = `<p class="oops">No problem, try typing it again.</p>`; serviceInput.focus(); }
    );
  }
});

function addService(service) {
  state.services.push(service.name);
  serviceFeedback.innerHTML = `<p class="yay">✓ Verified <b>${service.name}</b></p>`;
  serviceInput.value = "";
  serviceInput.focus();
  drawServiceList();
}

function drawServiceList() {
  const list = document.getElementById("service-list");
  list.innerHTML = state.services.map((name) => {
    const s = SERVICES.find((x) => x.name === name);
    return `
      <span class="added">
        <b>${s.name}</b>
        <a href="${s.url}" target="_blank" rel="noopener">${s.url.replace("https://", "")}</a>
        <button class="remove" data-name="${s.name}" aria-label="Remove ${s.name}">×</button>
      </span>`;
  }).join("");

  list.querySelectorAll(".remove").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.services = state.services.filter((n) => n !== btn.dataset.name);
      drawServiceList();
    });
  });

  document.getElementById("services-next").disabled = state.services.length === 0;
}

document.getElementById("services-next").addEventListener("click", () => showScreen("screen-genres"));

// ---------- 4b. Q2: GENRES (pick up to 3) ----------

function drawGenres() {
  const box = document.getElementById("genre-options");
  box.innerHTML = GENRES.map((g) =>
    `<button class="genre-btn ${state.genres.includes(g) ? "selected" : ""}" data-genre="${g}">
       <span class="genre-emoji">${GENRE_EMOJI[g]}</span>${g}
     </button>`
  ).join("");

  box.querySelectorAll(".genre-btn").forEach((chip) => {
    chip.addEventListener("click", () => toggleGenre(chip.dataset.genre, chip));
  });

  document.getElementById("genre-count").textContent = `${state.genres.length} / ${MAX_GENRES}`;
  document.getElementById("genres-next").disabled = state.genres.length === 0;
}

function toggleGenre(genre, chip) {
  const feedback = document.getElementById("genre-feedback");
  feedback.innerHTML = "";

  if (state.genres.includes(genre)) {
    state.genres = state.genres.filter((g) => g !== genre);
  } else if (state.genres.length >= MAX_GENRES) {
    feedback.innerHTML = `<p class="oops">Only 3 allowed! Tap one you picked to unpick it first.</p>`;
    chip.classList.add("shake");
    setTimeout(() => chip.classList.remove("shake"), 400);
    return;
  } else {
    state.genres.push(genre);
  }
  drawGenres();
}

document.getElementById("genres-next").addEventListener("click", () => showScreen("screen-actor"));

// ---------- 4c. Q3: ACTOR ----------

// Every actor in our movie list, without duplicates
const ALL_ACTORS = [...new Set(MOVIES.flatMap((m) => m.actors))];

const actorForm = document.getElementById("actor-form");
const actorInput = document.getElementById("actor-input");
const actorFeedback = document.getElementById("actor-feedback");
const actorNext = document.getElementById("actor-next");

actorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const typed = actorInput.value.trim();
  if (!typed) return;

  // "none", "(none)", "nobody", etc.
  if (["none", "no", "nobody", "n a", "anyone"].includes(normalize(typed))) {
    setActor(null);
    actorFeedback.innerHTML = `<p class="yay">✓ No actor preference, got it!</p>`;
    return;
  }

  // Match against full names, and also last names alone ("Gosling")
  const options = ALL_ACTORS.map((name) => {
    const parts = name.split(" ");
    const forms = [name];
    if (parts.length > 1 && parts[parts.length - 1].length >= 4) forms.push(parts[parts.length - 1]);
    return { value: name, forms };
  });
  const match = closestMatch(typed, options);

  if (!match) {
    setActor(undefined);
    actorFeedback.innerHTML = `<p class="oops">I don't have any movies with "<b>${escapeHTML(typed)}</b>" yet. Try another name, or type <b>none</b>.</p>`;
    return;
  }

  const isExact = normalize(typed) === normalize(match.value);
  if (isExact) {
    setActor(match.value);
    actorFeedback.innerHTML = `<p class="yay">✓ Got it: <b>${match.value}</b></p>`;
  } else {
    askToConfirm(
      actorFeedback,
      `Oh, is it <b>${match.value}</b>?`,
      () => {
        setActor(match.value);
        actorInput.value = match.value;
        actorFeedback.innerHTML = `<p class="yay">✓ Got it: <b>${match.value}</b></p>`;
      },
      () => {
        setActor(undefined);
        actorFeedback.innerHTML = `<p class="oops">Okay! Try typing the name again, or type <b>none</b>.</p>`;
        actorInput.focus();
      }
    );
  }
});

// actor = a name, null for "none", undefined for "not decided yet"
function setActor(actor) {
  state.actor = actor === undefined ? null : actor;
  state.actorDone = actor !== undefined;
  actorNext.disabled = !state.actorDone;
}

// If they change the text after confirming, make them check it again
actorInput.addEventListener("input", () => setActor(undefined));

actorNext.addEventListener("click", () => showScreen("screen-series"));

// ---------- 4d. Q4: SERIES OR STANDALONE ----------

document.querySelectorAll("#screen-series .choice").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.series = btn.dataset.value;
    showScreen("screen-keywords");
  });
});

// ---------- 4e. Q5: KEYWORDS ----------

document.getElementById("find-movies").addEventListener("click", () => {
  const raw = document.getElementById("keyword-input").value;
  state.keywords = normalize(raw) === "none" ? [] : parseKeywords(raw);
  state.shown = [];
  showResults();
});

// ---------- 5. KEYWORD SEARCH ----------
// No AI here: it's a smart word matcher. It handles:
//  - word endings ("vampires" matches "vampire")
//  - typos in longer words ("piratez" matches "pirates")
//  - related words ("scary" also looks for "horror", "monster"...)
//  - phrases from the movie's keywords ("time travel")

const STOP_WORDS = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "with", "about", "to", "for", "is", "it", "that", "movie", "movies", "film", "some", "something", "like", "want", "i", "me", "my", "none"]);

// Related words. Add your own! Left side = what someone types.
const RELATED = {
  scary: ["horror", "monster", "curse", "creepy"],
  spooky: ["horror", "witch", "curse", "ghost"],
  funny: ["comedy"],
  love: ["romance", "love story", "dating", "wedding"],
  romantic: ["romance", "love story", "dating"],
  space: ["astronaut", "nasa", "comet", "moon", "aliens", "star wars"],
  alien: ["aliens", "predator"],
  war: ["soldier", "battle", "military", "navy", "ww2"],
  christmas: ["santa", "holiday"],
  holiday: ["christmas", "santa", "vacation"],
  school: ["high school", "college", "hogwarts", "teen"],
  teen: ["teenager", "high school", "teens"],
  music: ["musical", "singing", "band", "pop star", "blues"],
  detective: ["mystery", "murder", "whodunit", "sherlock"],
  ocean: ["sea", "ships", "pirates", "navy", "island"],
  spy: ["cia", "secret agent", "assassin"],
  magic: ["wizards", "witches", "fantasy"],
  superhero: ["marvel", "dc", "batman", "avengers"],
  true: ["true story", "history", "biography"],
  zombie: ["zombies", "apocalypse"],
  vampire: ["vampires"],
  heist: ["thief", "steal", "robbery"],
  ai: ["robot", "video game"],
  sports: ["basketball", "fighting", "ufc"],
};

// Very simple "stemmer": chops common endings so similar words match
function stem(word) {
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("es") && /(s|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

// "Time travel, SPACE pirates" -> ["time travel", "space", "pirates"]
function parseKeywords(raw) {
  const pieces = raw.split(/[,;\n]/).map(normalize).filter(Boolean);
  const terms = [];
  pieces.forEach((piece) => {
    terms.push(piece);
    // also search each word in a multi-word piece, so "space pirates"
    // can match a movie about space OR pirates
    const words = piece.split(" ").filter((w) => !STOP_WORDS.has(w));
    if (words.length > 1) words.forEach((w) => terms.push(w));
  });
  return [...new Set(terms)].filter((t) => !STOP_WORDS.has(t));
}

// All the text we search through for one movie
function movieSearchText(movie) {
  const text = normalize([movie.title, movie.blurb, ...movie.keywords, ...movie.tags].join(" "));
  const words = new Set(text.split(" ").map(stem));
  return { text, words };
}

// Does one search term appear in this movie?
function termMatches(term, search) {
  // whole phrase appears in the text ("time travel")
  if (term.includes(" ")) return search.text.includes(term);

  const s = stem(term);
  if (search.words.has(s)) return true;

  // forgive 1 typo in longer words
  if (s.length >= 5) {
    for (const w of search.words) {
      if (w.length >= 5 && editDistance(s, w) <= 1) return true;
    }
  }
  return false;
}

// Returns the list of the user's keywords that this movie matches
function keywordHits(movie) {
  const search = movieSearchText(movie);
  return state.keywords.filter((term) => {
    if (termMatches(term, search)) return true;
    const related = RELATED[term] || RELATED[stem(term)] || [];
    return related.some((r) => termMatches(normalize(r), search));
  });
}

// ---------- 6. RECOMMENDING ----------

function movieHasGenre(movie, genre) {
  if (genre === "2000s") return movie.year >= 2000 && movie.year <= 2009;
  return movie.tags.includes(genre);
}

// Learns from your star ratings.
// 5 stars = +2, 4 = +1, 3 = 0, 2 = -1, 1 = -2 for every tag and actor
// in that movie. Movies that share those tags/actors get boosted or lowered.
function learnTaste() {
  const tagScore = {};
  const actorScore = {};
  Object.entries(seen).forEach(([title, rating]) => {
    if (!rating) return; // not rated yet
    const movie = MOVIES.find((m) => m.title === title);
    if (!movie) return;
    const weight = rating - 3;
    movie.tags.forEach((t) => (tagScore[t] = (tagScore[t] || 0) + weight));
    movie.actors.forEach((a) => (actorScore[a] = (actorScore[a] || 0) + weight));
  });
  return { tagScore, actorScore };
}

// Finds a highly rated movie that has something in common with this one
function becauseYouLiked(movie) {
  const loved = Object.entries(seen)
    .filter(([, rating]) => rating >= 4)
    .map(([title]) => MOVIES.find((m) => m.title === title))
    .filter(Boolean);

  for (const fav of loved) {
    const sharedActor = fav.actors.find((a) => movie.actors.includes(a));
    if (sharedActor) return `You loved <i>${fav.title}</i>, also with ${sharedActor}`;
  }
  for (const fav of loved) {
    const sharedTags = fav.tags.filter((t) => movie.tags.includes(t));
    if (sharedTags.length >= 2) return `You loved <i>${fav.title}</i>, also ${sharedTags.join(" + ")}`;
  }
  return null;
}

function scoreMovie(movie, taste) {
  let score = 0;
  const reasons = [];

  // Genres: 3 points each
  const genreHits = state.genres.filter((g) => movieHasGenre(movie, g));
  score += genreHits.length * 3;
  if (genreHits.length) reasons.push(`🎭 ${genreHits.join(" + ")}`);

  // Actor: big boost
  const hasActor = state.actor && movie.actors.includes(state.actor);
  if (hasActor) {
    score += 8;
    reasons.push(`⭐ Stars ${state.actor}`);
  }

  // Series vs standalone
  if (state.series === "series") {
    score += movie.series ? 2 : -2;
    if (movie.series) reasons.push("🎞️ Part of a series");
  } else if (state.series === "standalone") {
    score += movie.series ? -2 : 2;
    if (!movie.series) reasons.push("🎬 Standalone");
  }

  // Keywords: 3 points each
  const kwHits = keywordHits(movie);
  score += kwHits.length * 3;
  if (kwHits.length) reasons.push(`🔎 Matches: ${kwHits.join(", ")}`);

  // Your ratings
  let personal = 0;
  movie.tags.forEach((t) => (personal += (taste.tagScore[t] || 0) * 0.4));
  movie.actors.forEach((a) => (personal += (taste.actorScore[a] || 0) * 0.6));
  personal = Math.max(-3, Math.min(4, personal)); // keep it from taking over
  score += personal;
  if (personal >= 1) {
    const why = becauseYouLiked(movie);
    if (why) reasons.push(`💛 ${why}`);
  }

  // Tiny bit of randomness so ties don't always come out the same
  score += Math.random() * 0.5;

  // "relevant" = matches at least one thing they actually asked for
  const relevant = genreHits.length > 0 || hasActor || kwHits.length > 0;
  return { movie, score, reasons, relevant };
}

function recommend() {
  const taste = learnTaste();

  const candidates = MOVIES
    .filter((m) => m.services.some((s) => state.services.includes(s))) // on your services
    .filter((m) => !(m.title in seen))                                  // not seen yet
    .filter((m) => !state.shown.includes(m.title))                      // not already shown
    .map((m) => scoreMovie(m, taste));

  const byScore = (a, b) => b.score - a.score;
  const good = candidates.filter((c) => c.relevant).sort(byScore);
  const backup = candidates.filter((c) => !c.relevant).sort(byScore);

  // Best matches first; if there aren't 3, fill in with the closest others
  return [...good, ...backup.map((c) => ({ ...c, backup: true }))].slice(0, 3);
}

function formatRuntime(minutes) {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function showResults() {
  const picks = recommend();
  picks.forEach((p) => state.shown.push(p.movie.title));

  const box = document.getElementById("results");
  if (picks.length === 0) {
    box.innerHTML = `<p class="empty">No more movies left to show! Try adding more services, or start over.</p>`;
  } else {
    box.innerHTML = picks.map((p, i) => resultCard(p, i)).join("");
  }

  // "I've seen it" buttons
  box.querySelectorAll(".seen-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const title = btn.dataset.title;
      if (!(title in seen)) seen[title] = 0;
      saveSeen();
      const card = btn.closest(".result-ticket");
      card.querySelector(".rate-area").innerHTML = `<span>Rate it:</span> ${starsHTML(title)}`;
      btn.remove();
      hookUpStars(card);
    });
  });

  showScreen("screen-results");
}

function resultCard(pick, index) {
  const m = pick.movie;
  const where = m.services.filter((s) => state.services.includes(s)).join(", ");
  const reasons = pick.reasons.length ? pick.reasons : ["✨ A good wildcard"];
  const backupNote = pick.backup ? `<p class="backup">Not an exact match, but close!</p>` : "";

  return `
    <article class="result-ticket color-${index}">
      <div class="stub"><span>ADMIT ONE</span><b>#${index + 1}</b></div>
      <div class="ticket-body">
        <h3>${m.title}</h3>
        <p class="meta">${m.year} · ${formatRuntime(m.runtime)} · ${m.series ? "series" : "standalone"}</p>
        <p class="blurb">${m.blurb}</p>
        <p class="cast">With ${m.actors.slice(0, 3).join(", ")}</p>
        ${backupNote}
        <ul class="reasons">${reasons.map((r) => `<li>${r}</li>`).join("")}</ul>
        <p class="where">📺 On <b>${where}</b> ·
          <a href="https://www.justwatch.com/us/search?q=${encodeURIComponent(m.title)}" target="_blank" rel="noopener">check where it's streaming</a>
        </p>
        <div class="rate-row">
          <button class="btn small outline seen-btn" data-title="${escapeHTML(m.title)}">✓ I've seen it</button>
          <span class="rate-area"></span>
        </div>
      </div>
    </article>`;
}

document.getElementById("more-picks").addEventListener("click", showResults);

document.getElementById("restart").addEventListener("click", () => {
  state.services = [];
  state.genres = [];
  state.keywords = [];
  state.shown = [];
  state.series = "any";
  setActor(undefined);
  serviceFeedback.innerHTML = "";
  actorFeedback.innerHTML = "";
  actorInput.value = "";
  document.getElementById("keyword-input").value = "";
  document.getElementById("genre-feedback").innerHTML = "";
  drawServiceList();
  drawGenres();
  showScreen("screen-services");
});

// ---------- 7. MY MOVIES ----------

function starsHTML(title) {
  const rating = seen[title] || 0;
  let html = `<span class="stars" data-title="${escapeHTML(title)}">`;
  for (let i = 1; i <= 5; i++) {
    html += `<button class="star ${i <= rating ? "on" : ""}" data-star="${i}" aria-label="${i} stars">★</button>`;
  }
  return html + "</span>";
}

// Makes the stars inside `container` clickable
function hookUpStars(container) {
  container.querySelectorAll(".stars").forEach((group) => {
    group.querySelectorAll(".star").forEach((star) => {
      star.addEventListener("click", () => {
        const title = group.dataset.title;
        seen[title] = Number(star.dataset.star);
        saveSeen();
        group.querySelectorAll(".star").forEach((s) =>
          s.classList.toggle("on", Number(s.dataset.star) <= seen[title])
        );
      });
    });
  });
}

function updateDiaryCount() {
  document.getElementById("diary-count").textContent = Object.keys(seen).length;
}

function drawDiary() {
  const list = document.getElementById("diary-list");
  const titles = Object.keys(seen);

  if (titles.length === 0) {
    list.innerHTML = `<p class="empty">Nothing here yet! Add movies you've seen, or tap "I've seen it" on a pick.</p>`;
    return;
  }

  list.innerHTML = titles.map((title) => `
    <div class="diary-item">
      <span class="diary-title">🎟️ ${escapeHTML(title)}</span>
      ${starsHTML(title)}
      <button class="remove" data-title="${escapeHTML(title)}" aria-label="Remove ${escapeHTML(title)}">×</button>
    </div>`).join("");

  hookUpStars(list);
  list.querySelectorAll(".remove").forEach((btn) => {
    btn.addEventListener("click", () => {
      delete seen[btn.dataset.title];
      saveSeen();
      drawDiary();
    });
  });
}

const diaryInput = document.getElementById("diary-input");
const diaryFeedback = document.getElementById("diary-feedback");

document.getElementById("diary-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const typed = diaryInput.value.trim();
  if (!typed) return;

  // Typo match against titles, plus "pirates of the caribbean" matching a longer title
  const options = MOVIES.map((m) => ({ value: m.title, forms: [m.title, m.title.split(":")[0]] }));
  let match = closestMatch(typed, options);
  if (!match && normalize(typed).length >= 4) {
    const found = MOVIES.find((m) => normalize(m.title).includes(normalize(typed)));
    if (found) match = { value: found.title, distance: 1 };
  }

  if (!match) {
    diaryFeedback.innerHTML = `<p class="oops">"<b>${escapeHTML(typed)}</b>" isn't in my movie list yet, so I can't track it.</p>`;
    return;
  }

  const addIt = () => {
    if (!(match.value in seen)) seen[match.value] = 0;
    saveSeen();
    diaryFeedback.innerHTML = `<p class="yay">✓ Added <b>${match.value}</b>. Give it some stars!</p>`;
    diaryInput.value = "";
    drawDiary();
  };

  if (match.value in seen) {
    diaryFeedback.innerHTML = `<p class="oops"><b>${match.value}</b> is already on your list.</p>`;
  } else if (normalize(typed) === normalize(match.value)) {
    addIt();
  } else {
    askToConfirm(diaryFeedback, `Did you mean <b>${match.value}</b>?`, addIt, () => {
      diaryFeedback.innerHTML = `<p class="oops">Okay, try the title again.</p>`;
    });
  }
});

document.getElementById("open-diary").addEventListener("click", () => {
  state.screenBeforeDiary = state.currentScreen;
  diaryFeedback.innerHTML = "";
  drawDiary();
  showScreen("screen-diary");
});

document.getElementById("close-diary").addEventListener("click", () => {
  showScreen(state.screenBeforeDiary);
});

// ---------- 8. DOODLES ----------
// Scatters doodles from the library in index.html around the page.
// x / y = position (% of the screen), size in pixels, tilt in degrees.
// Change these numbers to move them around!
const DOODLE_SHAPES = {
  star: "0 0 100 100", sparkle: "0 0 100 100", heart: "0 0 100 100",
  kernel: "0 0 100 100", ticket: "0 0 120 70", reel: "0 0 100 100",
  glasses: "0 0 120 60", soda: "0 0 80 120", clapper: "0 0 100 90",
  cloud: "0 0 120 70", squiggle: "0 0 120 40", swirl: "0 0 100 100", dots: "0 0 100 40",
};

const DOODLES = [
  // left side
  { shape: "star",     x: 2,  y: 14, size: 44, tilt: -12 },
  { shape: "soda",     x: 4,  y: 30, size: 54, tilt: -8 },
  { shape: "heart",    x: 10, y: 45, size: 34, tilt: 14 },
  { shape: "glasses",  x: 1,  y: 58, size: 78, tilt: -16 },
  { shape: "sparkle",  x: 11, y: 70, size: 30, tilt: 0 },
  { shape: "kernel",   x: 3,  y: 82, size: 46, tilt: 20 },
  { shape: "squiggle", x: 8,  y: 94, size: 80, tilt: -6 },
  { shape: "swirl",    x: 13, y: 22, size: 40, tilt: 0 },
  // right side
  { shape: "cloud",    x: 88, y: 12, size: 80, tilt: 4 },
  { shape: "reel",     x: 92, y: 27, size: 50, tilt: 0 },
  { shape: "sparkle",  x: 85, y: 38, size: 34, tilt: 10 },
  { shape: "ticket",   x: 89, y: 50, size: 82, tilt: 16 },
  { shape: "heart",    x: 94, y: 64, size: 36, tilt: -14 },
  { shape: "clapper",  x: 86, y: 74, size: 56, tilt: 8 },
  { shape: "star",     x: 93, y: 88, size: 38, tilt: 18 },
  { shape: "dots",     x: 84, y: 95, size: 60, tilt: -4 },
  // sprinkled in the middle (mostly peek out from behind things)
  { shape: "sparkle",  x: 30, y: 9,  size: 22, tilt: 0 },
  { shape: "star",     x: 62, y: 7,  size: 24, tilt: 10 },
  { shape: "heart",    x: 48, y: 96, size: 26, tilt: -10 },
  { shape: "kernel",   x: 72, y: 92, size: 30, tilt: 0 },
  { shape: "swirl",    x: 24, y: 88, size: 34, tilt: 30 },
  { shape: "sparkle",  x: 76, y: 40, size: 20, tilt: 0 },
];

function drawDoodles() {
  const layer = document.getElementById("doodles");
  layer.innerHTML = DOODLES.map((d, i) => `
    <svg class="doodle" viewBox="${DOODLE_SHAPES[d.shape]}"
         style="left:${d.x}%; top:${d.y}%; width:${d.size}px; --tilt:${d.tilt}deg; animation-delay:${-(i % 7) * 0.6}s">
      <use href="#d-${d.shape}"></use>
    </svg>`).join("");
}

// ---------- START ----------
drawDoodles();
drawServiceList();
drawGenres();
updateDiaryCount();
showScreen("intro");
