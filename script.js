// ---------- Utilities ----------
function toNum(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}

function fmt(n) {
    return toNum(n).toFixed(2);
}

function sanitizeSignedDecimal(str) {
    // Allow optional leading '-', digits, optional single decimal point, digits
    // Strip invalid chars while user types
    if (typeof str !== "string") return "";
    // Remove all but digits, '-', '.' then fix duplicates / misplaced signs
    let s = str.replace(/[^0-9\-.]/g, "");
    // Keep only first '-' at start
    s = s.replace(/(?!^)-/g, "");
    // Keep only first '.'
    const firstDot = s.indexOf(".");
    if (firstDot !== -1) {
        s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, "");
    }
    return s;
}

// ---------- Team Data (from rankings-data.json) ----------
const CUSTOM_TEAM_ID = "__custom";

const teamData = {
    teams: [],
    map: new Map(),
    ready: false,
    error: false,
    source: null,
    scrapedAt: null,
};

function getTeamById(id) {
    if (!id) {
        return null;
    }
    return teamData.map.get(String(id)) || null;
}

function formatTeamOptionLabel(team) {
    const rank = Number(team.rank);
    const name = team.team || "Team";
    return Number.isFinite(rank) ? `[${rank}] ${name}` : name;
}

function buildTeamOptions(
    select,
    selectedValue = "",
    placeholderText = "Select team",
) {
    if (!select) {
        return;
    }
    select.dataset.placeholderText = placeholderText;
    const filterQuery = (select.dataset.filterQuery || "").toLowerCase();

    const previousValue = selectedValue ?? select.value ?? CUSTOM_TEAM_ID;
    select.innerHTML = "";

    const customOpt = document.createElement("option");
    customOpt.value = CUSTOM_TEAM_ID;
    customOpt.textContent = "Custom";
    select.appendChild(customOpt);

    if (!teamData.ready) {
        const loading = document.createElement("option");
        loading.value = "";
        loading.textContent = teamData.error
            ? "Unable to load teams"
            : "Loading teams...";
        select.appendChild(loading);
    }

    if (teamData.ready) {
        teamData.teams.forEach((team) => {
            const id = String(team.teamID ?? team.teamId ?? "");
            if (!id) {
                return;
            }
            const opt = document.createElement("option");
            opt.value = id;
            const label = formatTeamOptionLabel(team);
            if (
                filterQuery &&
                id !== String(selectedValue) &&
                !label.toLowerCase().includes(filterQuery)
            ) {
                return;
            }
            opt.textContent = label;
            select.appendChild(opt);
        });
    }

    const desired = selectedValue ?? previousValue ?? CUSTOM_TEAM_ID;
    select.value = desired || CUSTOM_TEAM_ID;
    select.dataset.lastValue = select.value;
    select._syncPicker?.();
}

function attachTeamSearch(select, input, placeholderText = "Select team") {
    if (!select || !input) return;
    input.setAttribute("aria-label", `Search ${placeholderText.toLowerCase()}`);
    select.setAttribute("aria-label", placeholderText);
    TeamPicker.attach(select, input);
}
// ---------- Storage ----------
const STORAGE_SESSIONS = "hockeyRanker.sessions.2026.14u.v1";
const LEGACY_BASELINE = "hockeyRanker.baseline.v1";
const LEGACY_GAMES = "hockeyRanker.games.v1";

function safeParseJson(raw, fallback = null) {
    try {
        return JSON.parse(raw);
    } catch (e) {
        return fallback;
    }
}

function loadSessionsFromStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_SESSIONS);
        if (!raw) {
            return null;
        }
        return safeParseJson(raw, null);
    } catch (e) {
        console.warn("Unable to load sessions:", e);
        return null;
    }
}

function saveSessionsToStorage(state) {
    try {
        localStorage.setItem(STORAGE_SESSIONS, JSON.stringify(state));
    } catch (e) {
        console.warn("Unable to save sessions:", e);
    }
}

function loadLegacySessionData() {
    const baselineRaw = localStorage.getItem(LEGACY_BASELINE);
    const gamesRaw = localStorage.getItem(LEGACY_GAMES);
    if (!baselineRaw && !gamesRaw) {
        return null;
    }

    const baseline = safeParseJson(baselineRaw, null);
    const games = safeParseJson(gamesRaw, []);
    return {
        baseline,
        games,
    };
}

// ---------- Session Helpers ----------
function getSessionElements(root) {
    return {
        sessionName: root.querySelector('[data-role="sessionName"]'),
        removeSession: root.querySelector('[data-role="removeSession"]'),
        baselineTeam: root.querySelector('[data-role="baselineTeam"]'),
        baselineTeamSearch: root.querySelector(
            '[data-role="baselineTeamSearch"]',
        ),
        currentRating: root.querySelector('[data-role="currentRating"]'),
        currentGoalDiff: root.querySelector('[data-role="currentGoalDiff"]'),
        currentSchedule: root.querySelector('[data-role="currentSchedule"]'),
        currentGames: root.querySelector('[data-role="currentGames"]'),
        rankingsDate: root.querySelector('[data-role="rankingsDate"]'),
        baselineSync: root.querySelector('[data-role="baselineSync"]'),
        addGame: root.querySelector('[data-role="addGame"]'),
        gameList: root.querySelector('[data-role="gameList"]'),
        ratingDisplay: root.querySelector('[data-role="ratingDisplay"]'),
        ratingDelta: root.querySelector('[data-role="ratingDelta"]'),
        rankDisplay: root.querySelector('[data-role="rankDisplay"]'),
        rankValue: root.querySelector('[data-role="rankValue"]'),
        rankNote: root.querySelector('[data-role="rankNote"]'),
        weekendPerformance: root.querySelector('[data-role="weekendPerformance"]'),
        weekendRating: root.querySelector('[data-role="weekendRating"]'),
        weekendRank: root.querySelector('[data-role="weekendRank"]'),
        toggleGoalDiffSign: root.querySelector(
            '[data-role="toggleGoalDiffSign"]',
        ),
    };
}

function normalizeBaselineValue(value) {
    if (value === null || typeof value === "undefined") {
        return "";
    }
    return String(value);
}

function deriveSessionNameFromBaseline(select, fallback) {
    if (!select) {
        return fallback;
    }
    const value = select.value || CUSTOM_TEAM_ID;
    if (value === CUSTOM_TEAM_ID) {
        return "Custom Team";
    }
    const option = select.options[select.selectedIndex];
    if (!option) {
        return fallback;
    }
    const label = (option.textContent || "").trim();
    if (!label || label.toLowerCase().includes("loading")) {
        return fallback;
    }
    return label;
}

function createDefaultGame(id) {
    return {
        id,
        teamId: CUSTOM_TEAM_ID,
        sched: "",
        goalDiff: null,
        ratingAfter: 0,
        breakEvenGoal: 0,
        breakEvenNote: "",
        expectedGoal: 0,
        expectedNote: "",
    };
}

function formatDateLabel(isoString) {
    if (!isoString) {
        return "Unknown";
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
        return "Unknown";
    }
    return date.toISOString().slice(0, 10);
}

function formatAgeLabel(isoString) {
    if (!isoString) {
        return "";
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    const diffMs = Date.now() - date.getTime();
    if (!Number.isFinite(diffMs) || diffMs < 0) {
        return "";
    }
    const days = Math.floor(diffMs / 86400000);
    if (days <= 0) {
        return "(today)";
    }
    if (days === 1) {
        return "(1 day old)";
    }
    return `(${days} days old)`;
}

// ---------- Session Controller ----------
function SessionController(root, data, manager) {
    this.root = root;
    this.manager = manager;
    this.id = data.id;
    this.name = data.name;
    this.baselineTeamSelection = data?.baseline?.teamId ?? CUSTOM_TEAM_ID;
    const storedAutoSync = data?.baseline?.autoSync;
    if (typeof storedAutoSync === "boolean") {
        this.baselineAutoSync = storedAutoSync;
    } else {
        this.baselineAutoSync = this.baselineTeamSelection !== CUSTOM_TEAM_ID;
    }
    this.baselineSyncedAt = data?.baseline?.syncedAt || null;
    this.els = getSessionElements(root);
    this.games = [];
    this.nextId = Number(data.nextId) || 1;

    this.applyBaselineToInputs(data.baseline);
    this.loadGames(data.games);
    this.attachEvents();
    this.updateSessionName(this.name);
}

SessionController.prototype.attachEvents = function () {
    const mathText = this.root.querySelector('[data-role="mathText"]');
    this.root
        .querySelector('[data-role="mathFile"]')
        .addEventListener("change", async (event) => {
            const file = event.target.files[0];
            if (file && file.size <= 5000000)
                mathText.value = await file.text();
        });
    this.root
        .querySelector('[data-role="applyMath"]')
        .addEventListener("click", () => {
            const message = this.root.querySelector(
                '[data-role="mathMessage"]',
            );
            try {
                const totals = ManualRankings.parseMath(mathText.value);
                window.saveMathTotals(this.els.baselineTeam.value, totals);
                this.applyTeamStatsToBaseline(
                    getTeamById(this.els.baselineTeam.value),
                );
                message.textContent = `Applied: ${totals.totalGames} games, ${totals.totalGoalDifferential} goal differential, ${totals.totalOpponentRating.toFixed(2)} opponent ratings.`;
            } catch (error) {
                message.textContent = error.message;
            }
        });

    attachTeamSearch(
        this.els.baselineTeam,
        this.els.baselineTeamSearch,
        "Select baseline team",
    );

    const toggles = Array.from(
        this.root.querySelectorAll('[data-role="sectionToggle"]'),
    );
    toggles.forEach((btn) => {
        btn.addEventListener("click", () => {
            const target = btn.dataset.target;
            const section = this.root.querySelector(
                `[data-section="${target}"]`,
            );
            if (!section) {
                return;
            }
            const isCollapsed = section.classList.toggle("collapsed");
            btn.textContent = isCollapsed ? "Expand" : "Collapse";
            btn.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
        });
    });

    if (this.els.baselineTeam) {
        const baselineHandler = (force = false) =>
            this.handleBaselineTeamSelection(force);
        this.els.baselineTeam.addEventListener("change", () =>
            baselineHandler(true),
        );
        this.els.baselineTeam.addEventListener("click", () => {
            if (
                this.els.baselineTeam.value ===
                (this.els.baselineTeam.dataset.lastValue || "")
            ) {
                baselineHandler(true);
            }
        });
    }

    if (this.els.currentGoalDiff) {
        this.els.currentGoalDiff.addEventListener("input", () => {
            this.markBaselineManual();
            const pos = this.els.currentGoalDiff.selectionStart;
            this.els.currentGoalDiff.value = sanitizeSignedDecimal(
                this.els.currentGoalDiff.value,
            );
            try {
                this.els.currentGoalDiff.setSelectionRange(pos, pos);
            } catch (e) {}
            this.recalcAll();
            this.manager.saveAll();
        });
    }

    if (this.els.currentRating) {
        this.els.currentRating.addEventListener("input", () => {
            this.markBaselineManual();
            this.recalcAll();
            this.manager.saveAll();
        });
    }

    if (this.els.currentSchedule) {
        this.els.currentSchedule.addEventListener("input", () => {
            this.markBaselineManual();
            this.recalcAll();
            this.manager.saveAll();
        });
    }

    if (this.els.currentGames) {
        this.els.currentGames.addEventListener("input", () => {
            this.markBaselineManual();
            this.recalcAll();
            this.manager.saveAll();
        });
    }

    if (this.els.toggleGoalDiffSign) {
        this.els.toggleGoalDiffSign.addEventListener("click", () => {
            this.markBaselineManual();
            const v = toNum(this.els.currentGoalDiff.value);
            const flipped = -v;
            this.els.currentGoalDiff.value = String(flipped);
            this.recalcAll();
            this.manager.saveAll();
        });
    }

    if (this.els.addGame) {
        this.els.addGame.addEventListener("click", () => {
            this.games.push(createDefaultGame(this.nextId++));
            this.renderGames();
            this.recalcAll();
            this.manager.saveAll();
            const newest = this.els.gameList.lastElementChild;
            newest?.querySelector("input")?.focus({ preventScroll: true });
            newest?.scrollIntoView({ behavior: "auto", block: "nearest" });
        });
    }

    if (this.els.removeSession) {
        this.els.removeSession.addEventListener("click", () => {
            this.manager.removeSession(this.id);
        });
    }
};

SessionController.prototype.updateSessionName = function (name) {
    const nextName = name || this.name || "Team Session";
    this.name = nextName;
    if (this.els.sessionName) {
        this.els.sessionName.textContent = nextName;
    }
    this.manager.updateTabLabel(this.id, nextName);
};

SessionController.prototype.updateBaselineMeta = function () {
    if (this.els.rankingsDate) {
        const scraped = teamData.scrapedAt;
        const age = formatAgeLabel(scraped);
        this.els.rankingsDate.textContent =
            `Rankings data as of: ${formatDateLabel(scraped)} ${age}`.trim();
    }

    if (this.els.baselineSync) {
        if (!this.baselineAutoSync) {
            this.els.baselineSync.textContent =
                "Baseline: manual (not auto-synced)";
        } else {
            const syncedAt = this.baselineSyncedAt || teamData.scrapedAt;
            this.els.baselineSync.textContent = `Baseline synced: ${formatDateLabel(syncedAt)}`;
        }
    }
};

SessionController.prototype.refreshTeamData = function () {
    buildTeamOptions(
        this.els.baselineTeam,
        this.baselineTeamSelection,
        "Select baseline team",
    );
    this.updateBaselineMeta();

    if (
        this.baselineAutoSync &&
        this.baselineTeamSelection !== CUSTOM_TEAM_ID
    ) {
        const team = getTeamById(this.baselineTeamSelection);
        if (team) {
            this.applyTeamStatsToBaseline(team);
        }
    }
    this.renderGames();
    this.recalcAll();
    const nextName = deriveSessionNameFromBaseline(
        this.els.baselineTeam,
        this.name,
    );
    if (nextName && nextName !== this.name) {
        this.updateSessionName(nextName);
    }
};

SessionController.prototype.getBaselineState = function () {
    return {
        rating: normalizeBaselineValue(this.els.currentRating?.value),
        goalDiff: normalizeBaselineValue(this.els.currentGoalDiff?.value),
        sched: normalizeBaselineValue(this.els.currentSchedule?.value),
        games: normalizeBaselineValue(this.els.currentGames?.value),
        teamId:
            this.els.baselineTeam?.value ||
            this.baselineTeamSelection ||
            CUSTOM_TEAM_ID,
        autoSync: this.baselineAutoSync,
        syncedAt: this.baselineSyncedAt,
    };
};

SessionController.prototype.applyBaselineToInputs = function (baseline) {
    if (baseline && typeof baseline === "object") {
        if (this.els.currentRating) {
            this.els.currentRating.value = normalizeBaselineValue(
                baseline.rating,
            );
        }
        if (this.els.currentGoalDiff) {
            this.els.currentGoalDiff.value = normalizeBaselineValue(
                baseline.goalDiff,
            );
        }
        if (this.els.currentSchedule) {
            this.els.currentSchedule.value = normalizeBaselineValue(
                baseline.sched,
            );
        }
        if (this.els.currentGames) {
            this.els.currentGames.value = normalizeBaselineValue(
                baseline.games,
            );
        }
        this.baselineTeamSelection =
            baseline.teamId || this.baselineTeamSelection || CUSTOM_TEAM_ID;
    } else {
        this.baselineTeamSelection =
            this.baselineTeamSelection || CUSTOM_TEAM_ID;
    }

    buildTeamOptions(
        this.els.baselineTeam,
        this.baselineTeamSelection,
        "Select baseline team",
    );
};

SessionController.prototype.applyTeamStatsToBaseline = function (team) {
    if (!team) {
        return;
    }

    const toFixed = (value) => {
        if (value === null || typeof value === "undefined" || value === "") {
            return "";
        }
        return Number(value).toFixed(2);
    };

    if (this.els.currentRating) {
        this.els.currentRating.value = toFixed(team.rating);
    }
    if (this.els.currentGoalDiff) {
        this.els.currentGoalDiff.value = toFixed(team.totalGoalDifferential);
    }
    if (this.els.currentSchedule) {
        this.els.currentSchedule.value = toFixed(team.totalOpponentRating);
    }
    if (this.els.currentGames) {
        const gamesVal = Number(team.totalGames);
        this.els.currentGames.value =
            team.totalGames !== null && Number.isFinite(gamesVal)
                ? gamesVal
                : "";
    }
    this.baselineAutoSync = true;
    this.baselineSyncedAt = teamData.scrapedAt || new Date().toISOString();
    this.updateBaselineMeta();
    if (team.estimatedTotals)
        this.els.baselineSync.textContent =
            "Estimated totals from rounded MHR averages. Replace with exact math totals if available.";
    else if (
        team.totalGoalDifferential === null ||
        team.totalOpponentRating === null
    )
        this.els.baselineSync.textContent =
            "Enter this team's goal differential and opponent-rating totals to calculate projections.";
    this.recalcAll();
    this.manager.saveAll();
};

SessionController.prototype.applyCustomBaselineDefaults = function () {
    if (this.els.currentRating) {
        this.els.currentRating.value = "0";
    }
    if (this.els.currentGoalDiff) {
        this.els.currentGoalDiff.value = "0";
    }
    if (this.els.currentSchedule) {
        this.els.currentSchedule.value = "0";
    }
    if (this.els.currentGames) {
        this.els.currentGames.value = "0";
    }
    this.baselineAutoSync = false;
    this.baselineSyncedAt = null;
    this.updateBaselineMeta();
    this.recalcAll();
    this.manager.saveAll();
};

SessionController.prototype.markBaselineManual = function () {
    if (!this.baselineAutoSync) {
        return;
    }
    this.baselineAutoSync = false;
    this.baselineSyncedAt = null;
    this.updateBaselineMeta();
};

SessionController.prototype.handleBaselineTeamSelection = function (
    force = false,
) {
    if (!this.els.baselineTeam) {
        return;
    }
    const value = this.els.baselineTeam.value || CUSTOM_TEAM_ID;
    const last = this.els.baselineTeam.dataset.lastValue || "";
    if (!force && value === last) {
        return;
    }
    this.els.baselineTeam.dataset.lastValue = value;
    this.baselineTeamSelection = value;

    const nextName = deriveSessionNameFromBaseline(
        this.els.baselineTeam,
        this.name,
    );
    if (nextName && nextName !== this.name) {
        this.updateSessionName(nextName);
    }

    if (value === CUSTOM_TEAM_ID) {
        this.applyCustomBaselineDefaults();
        return;
    }

    const team = getTeamById(value);
    if (team) {
        this.applyTeamStatsToBaseline(team);
    } else {
        this.recalcAll();
        this.manager.saveAll();
    }
};

SessionController.prototype.applyTeamSelectionToGame = function (
    select,
    game,
    force = false,
) {
    if (!select || !game) {
        return;
    }

    const teamId = select.value || CUSTOM_TEAM_ID;
    const last = select.dataset.lastValue || "";
    if (!force && teamId === last) {
        return;
    }
    select.dataset.lastValue = teamId;
    game.teamId = teamId;

    const schedInput = select
        .closest(".row")
        ?.querySelector('input[data-role="sched"]');

    if (teamId === CUSTOM_TEAM_ID) {
        game.sched = 0;
        if (schedInput) {
            schedInput.value = "0";
        }
        this.recalcAll();
        this.manager.saveAll();
        return;
    }

    const team = getTeamById(teamId);
    if (!team) {
        this.recalcAll();
        this.manager.saveAll();
        return;
    }

    const ratingValue = Number(team.rating);
    if (Number.isFinite(ratingValue)) {
        game.sched = ratingValue;
        if (schedInput) {
            schedInput.value = ratingValue.toFixed(2);
        }
    }

    this.recalcAll();
    this.manager.saveAll();
};

SessionController.prototype.loadGames = function (list) {
    if (Array.isArray(list) && list.length > 0) {
        const normalized = list.map((g) => {
            const idVal = Number(g.id);
            const id = Number.isFinite(idVal) ? idVal : this.nextId++;

            let schedValue = g.sched;
            if (
                schedValue === "" ||
                schedValue === null ||
                typeof schedValue === "undefined"
            ) {
                schedValue = "";
            } else {
                const asNum = Number(schedValue);
                schedValue = Number.isFinite(asNum) ? asNum : "";
            }

            return {
                id,
                teamId: g.teamId ?? CUSTOM_TEAM_ID,
                customTeamName: typeof g.customTeamName === "string" ? g.customTeamName : "",
                sched: schedValue,
                goalDiff:
                    typeof g.goalDiff === "number" &&
                    Number.isFinite(g.goalDiff)
                        ? g.goalDiff
                        : null,
                ratingAfter: g.ratingAfter ?? 0,
                breakEvenGoal: g.breakEvenGoal ?? 0,
                breakEvenNote: g.breakEvenNote ?? "",
                expectedGoal: g.expectedGoal ?? 0,
                expectedNote: g.expectedNote ?? "",
            };
        });

        this.games = normalized;
        const maxId = normalized.reduce(
            (m, g) => Math.max(m, Number(g.id) || 0),
            0,
        );
        this.nextId = Math.max(this.nextId, maxId + 1);
    } else {
        this.games = [];
    }
};

// ---------- Rendering ----------
SessionController.prototype.renderGames = function () {
    this.els.gameList.innerHTML = "";
    if (!this.games.length)
        this.els.gameList.innerHTML =
            '<div class="empty-state">Add a game to see its effect.</div>';

    this.games.forEach((g, index) => {
        const wrapper = document.createElement("div");
        wrapper.className = "game";
        wrapper.dataset.id = String(g.id);

        const row = document.createElement("div");
        row.className = "row";

        // Team selector
        const lblTeam = document.createElement("label");
        lblTeam.textContent = `Game ${index + 1} · Opponent`;
        const teamWrapper = document.createElement("div");
        teamWrapper.className = "team-selector";
        const searchInput = document.createElement("input");
        searchInput.type = "search";
        searchInput.className = "team-search";
        searchInput.placeholder = "Search team";
        searchInput.autocomplete = "off";
        const selTeam = document.createElement("select");
        selTeam.dataset.role = "teamSelect";
        buildTeamOptions(selTeam, g.teamId ?? "", "Select opponent");
        const applySelection = (force = false) => {
            this.applyTeamSelectionToGame(selTeam, g, force);
            customNameField.hidden = selTeam.value !== CUSTOM_TEAM_ID;
        };
        selTeam.addEventListener("change", () => applySelection(true));
        selTeam.addEventListener("click", () => {
            if (selTeam.value === (selTeam.dataset.lastValue || "")) {
                applySelection(true);
            }
        });

        teamWrapper.appendChild(searchInput);
        teamWrapper.appendChild(selTeam);
        attachTeamSearch(selTeam, searchInput, 'Select opponent');
        lblTeam.appendChild(teamWrapper);
        const customNameField = document.createElement("div");
        customNameField.className = "custom-opponent-name";
        customNameField.hidden = selTeam.value !== CUSTOM_TEAM_ID;
        const nameCaption = document.createElement("span");
        nameCaption.textContent = "Team name";
        const nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.dataset.role = "customTeamName";
        nameInput.setAttribute("aria-label", `Game ${index + 1} custom opponent team name`);
        nameInput.placeholder = "Enter team name";
        nameInput.value = g.customTeamName || "";
        nameInput.addEventListener("input", () => {
            g.customTeamName = nameInput.value;
            this.manager.saveAll();
        });
        customNameField.append(nameCaption, nameInput);
        lblTeam.appendChild(customNameField);

        // Opp. Rating input
        const lblSch = document.createElement("label");
        lblSch.textContent = "Opp. Rating";
        const inpSch = document.createElement("input");
        inpSch.type = "number";
        inpSch.step = "0.01";
        inpSch.inputMode = "decimal";
        inpSch.placeholder = "Rating";
        const schedValue =
            g.sched === "" || g.sched === null || typeof g.sched === "undefined"
                ? ""
                : typeof g.sched === "number"
                  ? g.sched.toFixed(2)
                  : String(g.sched);
        inpSch.value = schedValue;
        inpSch.dataset.role = "sched";
        inpSch.addEventListener("input", (ev) => this.onGameInput(ev));
        lblSch.appendChild(inpSch);

        // Goal Diff dropdown (third) with top "--" that EXCLUDES from calcs by default
        const lblGD = document.createElement("label");
        lblGD.textContent = "Game result";
        const selGD = document.createElement("select");
        selGD.dataset.role = "goalDiff";

        // Top sentinel option
        const optNone = document.createElement("option");
        optNone.value = "";
        optNone.textContent = "Choose result…";
        selGD.appendChild(optNone);

        // Then numeric options 7..-7
        for (let v = 7; v >= -7; v--) {
            const opt = document.createElement("option");
            opt.value = String(v);
            opt.textContent =
                v === 0
                    ? "Tie"
                    : `${v > 0 ? "Win" : "Lose"} by ${Math.abs(v)}${Math.abs(v) === 7 ? "+" : ""}`;
            selGD.appendChild(opt);
        }

        if (typeof g.goalDiff === "number" && Number.isFinite(g.goalDiff)) {
            selGD.value = String(Math.round(g.goalDiff));
        } else {
            selGD.value = "";
        }

        selGD.addEventListener("change", (ev) => this.onGameInput(ev));
        lblGD.appendChild(selGD);

        // After rating
        const after = document.createElement("div");
        after.className = "after";
        const ratingText =
            typeof g.ratingAfter === "number" && Number.isFinite(g.ratingAfter)
                ? fmt(g.ratingAfter)
                : "--";
        after.innerHTML = `Rating after game ${index + 1}: <span class="val">${ratingText}</span>`;

        const gameMetrics = document.createElement("div");
        gameMetrics.className = "game-metrics";
        const impact = document.createElement("div");
        impact.className = "game-metric game-impact";
        impact.dataset.role = "gameImpact";
        impact.textContent = "Rating change: —";
        const performance = document.createElement("div");
        performance.className = "game-metric game-performance";
        performance.dataset.role = "gamePerformance";
        performance.textContent = "If this were the only game: —";
        gameMetrics.append(impact, performance);

        // Break-even lines
        const expected = document.createElement("div");
        expected.className = "muted small breakeven expected";
        expected.textContent = g.expectedNote || "";

        const be = document.createElement("div");
        be.className = "muted small breakeven cumulative";
        be.textContent = g.breakEvenNote || "";

        // Remove button
        const removeBtn = document.createElement("button");
        removeBtn.className = "btn";
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", () => {
            const idx = this.games.findIndex((x) => x.id === g.id);
            if (idx !== -1) {
                this.games.splice(idx, 1);
                this.renderGames();
                this.recalcAll();
                this.manager.saveAll();
            }
        });

        row.appendChild(lblTeam);
        row.appendChild(lblSch);
        row.appendChild(lblGD);
        row.appendChild(after);
        row.appendChild(removeBtn);

        wrapper.appendChild(row);
        wrapper.appendChild(gameMetrics);
        wrapper.appendChild(expected);
        wrapper.appendChild(be);
        this.els.gameList.appendChild(wrapper);
    });
};

// ---------- Calculations ----------
function computeRating(goalDiffSum, schedSum, gamesCount) {
    if (gamesCount <= 0) {
        return 0;
    }

    const avgGD = goalDiffSum / gamesCount;
    const avgSched = schedSum / gamesCount;
    return avgGD + avgSched;
}

function computeBreakEvenGoal(
    prevGD,
    prevSched,
    prevGames,
    schedThisGame,
    targetRating,
) {
    const n = prevGames;
    if (n <= 0) {
        return { x: 0, defined: false };
    }

    const gamesTotal = n + 1;
    const schedTotal = prevSched + schedThisGame;
    const baseTotal = prevGD + schedTotal;
    const targetRounded = Number(fmt(targetRating));
    const roundedRatingForGoal = (goalDiff) => {
        const rating = computeRating(prevGD + goalDiff, schedTotal, gamesTotal);
        return Number(fmt(rating));
    };

    let candidate = Math.floor(targetRounded * gamesTotal - baseTotal);
    if (roundedRatingForGoal(candidate) < targetRounded) {
        candidate += 1;
    }
    while (roundedRatingForGoal(candidate - 1) >= targetRounded) {
        candidate -= 1;
    }

    return { x: candidate, defined: true };
}

function formatCumulativeBreakEvenNote(goalDiff, defined) {
    if (!defined) {
        return "Cumulative break-even: not defined (0 prior games)";
    }
    if (goalDiff > 0) {
        return `Cumulative break-even: win by ${goalDiff}`;
    }
    if (goalDiff < 0) {
        return `Cumulative break-even: can lose by ${Math.abs(goalDiff)}`;
    }
    return "Cumulative break-even: tie";
}

function formatExpectedNote(goalDiff, defined) {
    if (!defined) {
        return "Should win/lose by: not defined (0 prior games)";
    }
    if (goalDiff > 0) {
        return `Should win by ${goalDiff}`;
    }
    if (goalDiff < 0) {
        return `Should lose by ${Math.abs(goalDiff)}`;
    }
    return "Should tie";
}

SessionController.prototype.recalcAll = function () {
    this.els.currentGoalDiff.value = sanitizeSignedDecimal(
        this.els.currentGoalDiff.value,
    );
    const baseGD = toNum(this.els.currentGoalDiff.value);
    const baseSched = toNum(this.els.currentSchedule.value);
    const baseGames = Math.max(
        0,
        Math.floor(toNum(this.els.currentGames.value)),
    );
    const hasBaseline =
        baseGames > 0 &&
        this.els.currentSchedule.value !== "" &&
        this.els.currentGoalDiff.value !== "";
    const baselineRating = computeRating(baseGD, baseSched, baseGames);

    let runningGD = baseGD;
    let runningSched = baseSched;
    let runningGames = baseGames;
    let previousRating = baselineRating;
    const weekendGames = [];

    this.games.forEach((g) => {
        const hasSchedInput = !(
            g.sched === "" ||
            g.sched === null ||
            typeof g.sched === "undefined"
        );
        const schedVal = hasSchedInput ? toNum(g.sched) : 0;
        const hasGD =
            typeof g.goalDiff === "number" && Number.isFinite(g.goalDiff);

        if (hasGD && hasSchedInput) {
            g.performanceRating = computeRating(g.goalDiff, schedVal, 1);
            g.performanceRank = estimatePosition(
                g.performanceRating,
                this.els.baselineTeam?.value || CUSTOM_TEAM_ID,
            );
            weekendGames.push({ goalDiff: g.goalDiff, sched: schedVal });
        } else {
            g.performanceRating = null;
            g.performanceRank = null;
        }

        if (hasSchedInput && hasBaseline) {
            const be = computeBreakEvenGoal(
                runningGD,
                runningSched,
                runningGames,
                schedVal,
                baselineRating,
            );
            g.breakEvenGoal = be.x;
            g.breakEvenNote = formatCumulativeBreakEvenNote(be.x, be.defined);

            const expected = computeBreakEvenGoal(
                baseGD,
                baseSched,
                baseGames,
                schedVal,
                baselineRating,
            );
            g.expectedGoal = expected.x;
            g.expectedNote = formatExpectedNote(expected.x, expected.defined);
        } else {
            g.breakEvenGoal = null;
            g.breakEvenNote = "";
            g.expectedGoal = null;
            g.expectedNote = "";
        }

        if (hasGD && hasSchedInput && hasBaseline) {
            runningGD += toNum(g.goalDiff);
            runningSched += schedVal;
            runningGames += 1;

            g.ratingAfter = computeRating(
                runningGD,
                runningSched,
                runningGames,
            );
            g.ratingImpact = g.ratingAfter - previousRating;
            previousRating = g.ratingAfter;
        } else {
            g.ratingAfter = null;
            g.ratingImpact = null;
        }
    });

    let finalRating = baselineRating;
    for (let i = this.games.length - 1; i >= 0; i -= 1) {
        const rating = this.games[i].ratingAfter;
        if (typeof rating === "number" && Number.isFinite(rating)) {
            finalRating = rating;
            break;
        }
    }

    const delta = finalRating - baselineRating;

    const finalText = fmt(finalRating);
    const baseText = fmt(baselineRating);

    this.els.ratingDisplay.textContent = hasBaseline ? finalText : "—";
    const isPositive = parseFloat(finalText) > parseFloat(baseText);
    const isNegative = parseFloat(finalText) < parseFloat(baseText);
    this.els.ratingDisplay.classList.toggle("positive", isPositive);
    this.els.ratingDisplay.classList.toggle("negative", isNegative);

    const sign = delta > 0 ? "+" : delta < 0 ? "-" : "+/-";
    this.els.ratingDelta.textContent = `${sign}${fmt(Math.abs(delta))} vs baseline ${fmt(baselineRating)}`;
    this.updateRankDisplay(finalRating, baselineRating);
    this.updateWeekendPerformance(weekendGames);
    const range = this.root.querySelector('[data-role="projectionRange"]');
    range.hidden = !hasBaseline || this.games.length === 0;
    range.replaceChildren();
    if (!range.hidden) {
        const ready = this.games.every(g => g.sched !== "" && g.sched !== null && g.sched !== undefined && Number.isFinite(Number(g.sched)));
        if (!ready) range.textContent = "Choose all opponents to see ranges.";
        else {
            const count = this.games.length;
            const schedule = baseSched + this.games.reduce((sum,g) => sum + Number(g.sched), 0);
            const completed = this.games.filter(g => typeof g.goalDiff === 'number' && Number.isFinite(g.goalDiff));
            const fixedGD = baseGD + completed.reduce((sum, g) => sum + g.goalDiff, 0);
            const remaining = count - completed.length;
            const low = computeRating(fixedGD - 7 * remaining, schedule, baseGames + count);
            const high = computeRating(fixedGD + 7 * remaining, schedule, baseGames + count);
            const ratingLine = document.createElement('div');
            ratingLine.textContent = `Rating range: ${fmt(low)}–${fmt(high)}`;
            const positionLine = document.createElement('div');
            const teamId = this.els.baselineTeam?.value || CUSTOM_TEAM_ID;
            positionLine.textContent = teamData.ready ? `Position range: #${estimatePosition(high, teamId)}–#${estimatePosition(low, teamId)}` : 'Position range unavailable';
            range.title = 'Entered results stay fixed; remaining games lost by 7 or won by 7. Other collected teams stay unchanged.';
            range.append(ratingLine, positionLine);
        }
    }
    if (!hasBaseline) {
        this.els.ratingDelta.textContent =
            "Choose a team to calculate. For custom teams, enter baseline totals.";
        this.els.rankDisplay.hidden = true;
        this.els.rankValue.textContent = "—";
        this.els.rankNote.textContent = "Enter baseline totals to estimate rank.";
    } else {
        this.els.rankDisplay.hidden = false;
    }

    Array.from(this.els.gameList.querySelectorAll(".game")).forEach(
        (node, i) => {
            const span = node.querySelector(".val");
            if (span) {
                const ratingValue = this.games[i].ratingAfter;
                const ratingText =
                    typeof ratingValue === "number" &&
                    Number.isFinite(ratingValue)
                        ? fmt(ratingValue)
                        : "--";
                span.textContent = ratingText;
                const isUp =
                    ratingText !== "--" &&
                    parseFloat(ratingText) > parseFloat(baseText);
                const isDown =
                    ratingText !== "--" &&
                    parseFloat(ratingText) < parseFloat(baseText);
                span.classList.toggle("positive", isUp);
                span.classList.toggle("negative", isDown);
            }

            const impact = node.querySelector('[data-role="gameImpact"]');
            if (impact) {
                const value = this.games[i].ratingImpact;
                impact.textContent = Number.isFinite(value)
                    ? `Rating change: ${value >= 0 ? "+" : "−"}${fmt(Math.abs(value))}`
                    : "Rating change: — (enter a result and set a baseline)";
                impact.classList.toggle("positive", Number.isFinite(value) && value > 0);
                impact.classList.toggle("negative", Number.isFinite(value) && value < 0);
            }

            const performance = node.querySelector('[data-role="gamePerformance"]');
            if (performance) {
                const rating = this.games[i].performanceRating;
                const rank = this.games[i].performanceRank;
                performance.textContent = Number.isFinite(rating)
                    ? `If this were the only game: ${fmt(rating)} · ${formatPerformanceRank(rank)}`
                    : "If this were the only game: enter opponent rating and result";
            }

            const be = node.querySelector(".breakeven.cumulative");
            if (be) {
                be.textContent = this.games[i].breakEvenNote || "";
            }

            const expected = node.querySelector(".breakeven.expected");
            if (expected) {
                expected.textContent = this.games[i].expectedNote || "";
            }
        },
    );
};

SessionController.prototype.updateRankDisplay = function (
    finalRating,
    baselineRating,
) {
    if (!this.els.rankDisplay) {
        return;
    }
    const teamId = this.els.baselineTeam?.value || CUSTOM_TEAM_ID;
    const rank = computeRankText(
        finalRating,
        baselineRating,
        teamId,
    );
    this.els.rankValue.textContent = rank.value;
    this.els.rankNote.textContent = rank.note;
};

SessionController.prototype.updateWeekendPerformance = function (games) {
    const { weekendPerformance, weekendRating, weekendRank } = this.els;
    if (!weekendPerformance || !weekendRating || !weekendRank) return;
    weekendPerformance.hidden = games.length === 0;
    if (!games.length) return;
    const goalDiff = games.reduce((sum, game) => sum + game.goalDiff, 0);
    const schedule = games.reduce((sum, game) => sum + game.sched, 0);
    const rating = computeRating(goalDiff, schedule, games.length);
    const rank = estimatePosition(
        rating,
        this.els.baselineTeam?.value || CUSTOM_TEAM_ID,
    );
    weekendRating.textContent = fmt(rating);
    weekendRank.textContent = `${formatPerformanceRank(rank)} · based on ${games.length} completed ${games.length === 1 ? "game" : "games"}`;
};

function estimatePosition(rating, teamId) {
    if (!teamData.ready || !Number.isFinite(Number(rating))) return null;
    const rounded = Number(fmt(rating));
    return 1 + teamData.teams.filter(team => String(team.teamID ?? team.teamId ?? "") !== teamId && Number.isFinite(Number(team.rating)) && Number(team.rating) > rounded + 0.005).length;
}

function formatPerformanceRank(rank) {
    if (!Number.isFinite(rank)) return "rank unavailable";
    if (teamData.coverage === "partial") return `estimated #${rank} of ${teamData.teams.length} collected teams`;
    return `performance equivalent: #${rank}`;
}

function computeRankText(finalRating, baselineRating, teamId) {
    if (!teamData.ready) {
        return { value: "—", note: teamData.error ? "Rank estimate unavailable" : "Rank data loading…" };
    }

    const finalValue = parseFloat(fmt(finalRating));
    const baselineValue = parseFloat(fmt(baselineRating));

    const rows = teamData.teams
        .map((team) => {
            const rating = Number(team.rating);
            if (!Number.isFinite(rating)) {
                return null;
            }
            return {
                rank: Number(team.rank),
                rating,
                id: String(team.teamID ?? team.teamId ?? ""),
            };
        })
        .filter(Boolean)
        .sort((a, b) => {
            if (b.rating !== a.rating) {
                return b.rating - a.rating;
            }
            return a.rank - b.rank;
        });

    // Exclude the selected team's old entry when estimating its new position.
    const projectedRank = estimatePosition(finalRating, teamId);

    if (teamData.coverage === "partial")
        return { value: `#${projectedRank}`, note: `of ${rows.length + (getTeamById(teamId) ? 0 : 1)} collected teams` };
    const team = getTeamById(teamId);
    if (!team) {
        return { value: `#${projectedRank}`, note: "current rank unknown" };
    }

    const baselineRank = Number(team.rank);
    if (!Number.isFinite(baselineRank)) {
        return { value: `#${projectedRank}`, note: "current rank unknown" };
    }

    if (Math.abs(finalValue - baselineValue) < 0.005) {
        return { value: `#${projectedRank}`, note: `stays at #${baselineRank}` };
    }

    if (projectedRank < baselineRank) {
        return { value: `#${projectedRank}`, note: `up from #${baselineRank}` };
    }
    if (projectedRank > baselineRank) {
        return { value: `#${projectedRank}`, note: `down from #${baselineRank}` };
    }

    return { value: `#${projectedRank}`, note: `stays at #${baselineRank}` };
}

// ---------- Session Input Handling ----------
SessionController.prototype.onGameInput = function (ev) {
    const input = ev.target;
    const role = input.dataset.role;
    const wrapper = input.closest(".game");
    const id = Number(wrapper?.dataset.id);
    const idx = this.games.findIndex((x) => x.id === id);

    if (idx < 0) {
        return;
    }

    if (role === "teamSelect") {
        this.applyTeamSelectionToGame(input, this.games[idx], true);
        return;
    }

    if (role === "sched") {
        const s = String(input.value ?? "").trim();
        this.games[idx].sched = s === "" ? "" : toNum(s);
        this.recalcAll();
        this.manager.saveAll();
        return;
    }

    if (role === "goalDiff") {
        const s = String(input.value ?? "");
        if (s === "") {
            this.games[idx].goalDiff = null;
        } else {
            this.games[idx].goalDiff = parseInt(s, 10);
        }
        this.recalcAll();
        this.manager.saveAll();
    }
};

// ---------- Session Manager ----------
const sessionManager = {
    sessions: new Map(),
    order: [],
    activeId: null,
    nextSessionNumber: 1,
    tabsEl: null,
    addTabButton: null,
    sessionsRoot: null,
    template: null,

    init() {
        this.tabsEl = document.getElementById("tabs");
        this.addTabButton = document.getElementById("addTab");
        this.sessionsRoot = document.getElementById("sessions");
        this.template = document.getElementById("sessionTemplate");

        const stored = loadSessionsFromStorage();
        if (stored && stored.sessions) {
            this.order = Array.isArray(stored.order)
                ? stored.order.slice()
                : Object.keys(stored.sessions);
            this.activeId = stored.activeId || this.order[0] || null;
            this.nextSessionNumber = Number(stored.nextSessionNumber) || 1;
            this.order.forEach((id) => {
                const data = stored.sessions[id];
                if (data) {
                    this.createSessionFromData(data);
                }
            });
        } else {
            const legacy = null; // Previous seasons remain stored, but are never mixed into this season.
            if (legacy) {
                const name = "Team 1";
                const data = {
                    id: this.createSessionId(),
                    name,
                    baseline: legacy.baseline || null,
                    games: legacy.games || [],
                    nextId: 1,
                };
                this.order = [data.id];
                this.activeId = data.id;
                this.nextSessionNumber = 2;
                this.createSessionFromData(data);
            } else {
                const data = this.createEmptySessionData();
                this.order = [data.id];
                this.activeId = data.id;
                this.createSessionFromData(data);
            }
        }

        if (this.addTabButton) {
            this.addTabButton.addEventListener("click", () =>
                this.addSession(),
            );
        }

        if (this.activeId) {
            this.setActive(this.activeId);
        }

        this.saveAll();
    },

    createSessionId() {
        return `session-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    },

    createEmptySessionData() {
        const name = `Team ${this.nextSessionNumber}`;
        const data = {
            id: this.createSessionId(),
            name,
            baseline: null,
            games: [],
            nextId: 1,
        };
        this.nextSessionNumber += 1;
        return data;
    },

    createSessionFromData(data) {
        const fragment = this.template.content.cloneNode(true);
        const root = fragment.querySelector("[data-session]");
        root.dataset.sessionId = data.id;
        this.sessionsRoot.appendChild(fragment);
        const controller = new SessionController(root, data, this);
        this.sessions.set(data.id, controller);
        this.createTab(data.id, data.name);
        controller.refreshTeamData();
    },

    createTab(id, name) {
        const tab = document.createElement("div");
        tab.className = "tab";
        tab.dataset.sessionId = id;
        const select = document.createElement("button");
        select.type = "button";
        select.className = "tab-label";
        select.addEventListener("click", () => this.setActive(id));
        const close = document.createElement("button");
        close.type = "button";
        close.className = "tab-close";
        close.textContent = "×";
        close.addEventListener("click", () => this.removeSession(id));
        tab.append(select, close);
        this.tabsEl.appendChild(tab);
        this.updateTabLabel(id, name);
    },

    updateTabLabel(id, label) {
        const tab = this.tabsEl.querySelector(`[data-session-id="${id}"]`);
        if (tab) {
            const name = label || "Team Session";
            tab.querySelector('.tab-label').textContent = name;
            tab.querySelector('.tab-label').title = name;
            tab.querySelector('.tab-close').setAttribute('aria-label', `Remove ${name}`);
        }
    },

    setActive(id) {
        this.activeId = id;
        this.sessions.forEach((session, sessionId) => {
            const isActive = sessionId === id;
            session.root.classList.toggle("active", isActive);
        });
        Array.from(this.tabsEl.querySelectorAll(".tab")).forEach((tab) => {
            tab.classList.toggle("active", tab.dataset.sessionId === id);
            tab.querySelector(".tab-label").setAttribute("aria-pressed", String(tab.dataset.sessionId === id));
        });
        this.saveAll();
    },

    addSession() {
        const data = this.createEmptySessionData();
        this.order.push(data.id);
        this.createSessionFromData(data);
        this.setActive(data.id);
    },

    removeSession(id) {
        const controller = this.sessions.get(id);
        if (!controller) {
            return;
        }

        const wasActive = this.activeId === id;
        controller.root.remove();
        this.sessions.delete(id);
        this.order = this.order.filter((sessionId) => sessionId !== id);
        const tab = this.tabsEl.querySelector(`[data-session-id="${id}"]`);
        if (tab) {
            tab.remove();
        }

        if (this.order.length === 0) {
            const data = this.createEmptySessionData();
            this.order = [data.id];
            this.createSessionFromData(data);
        }

        const nextActive = wasActive
            ? this.order[0]
            : this.activeId || this.order[0];
        if (nextActive) {
            this.setActive(nextActive);
        }
    },

    refreshTeamData() {
        this.sessions.forEach((session) => session.refreshTeamData());
    },

    saveAll() {
        const sessionsData = {};
        this.order.forEach((id) => {
            const session = this.sessions.get(id);
            if (session) {
                sessionsData[id] = session.exportData();
            }
        });

        saveSessionsToStorage({
            activeId: this.activeId,
            order: this.order,
            nextSessionNumber: this.nextSessionNumber,
            sessions: sessionsData,
        });
    },
};

SessionController.prototype.exportData = function () {
    return {
        id: this.id,
        name: this.name,
        baseline: this.getBaselineState(),
        games: this.games,
        nextId: this.nextId,
    };
};

// ---------- Team Data Loading ----------
function hydrateTeamData(payload) {
    if (!payload) {
        return false;
    }
    if (
        !payload.source ||
        !payload.source.includes("y=2026") ||
        !payload.source.includes("v=114") ||
        !payload.teams?.length
    )
        return false;
    const teams = Array.isArray(payload?.teams) ? [...payload.teams] : [];
    teams.sort((a, b) => {
        const rankA = Number(a.rank);
        const rankB = Number(b.rank);
        if (Number.isFinite(rankA) && Number.isFinite(rankB)) {
            return rankA - rankB;
        }
        if (Number.isFinite(rankA)) {
            return -1;
        }
        if (Number.isFinite(rankB)) {
            return 1;
        }
        return 0;
    });

    teamData.coverage = payload.coverage;
    teamData.teams = teams;
    teamData.map.clear();
    teamData.source = payload?.source || teamData.source;
    teamData.scrapedAt =
        payload?.scrapedAt || payload?.scraped_at || teamData.scrapedAt;
    teams.forEach((team) => {
        const id = String(team.teamID ?? team.teamId ?? "");
        if (id) {
            teamData.map.set(id, team);
        }
    });
    updateFreshness(payload);

    teamData.ready = true;
    teamData.error = false;

    sessionManager.refreshTeamData();
    return true;
}

function updateFreshness(payload) {
    const el = document.getElementById("dataStatus");
    const checked = Date.parse(payload.checkedAt || payload.scrapedAt);
    const age = Date.now() - checked;
    const stale =
        !Number.isFinite(checked) || age > 7 * 24 * 3600000 || age < -300000;
    el.classList.toggle("stale", stale);
    const label =
        payload.collectionMethod === "manual" ? "Collected" : "Checked";
    el.textContent = stale
        ? `Updates overdue — last successful check: ${formatDateLabel(payload.checkedAt || payload.scrapedAt)}. Ratings may be out of date.`
        : `${payload.teams.length} teams · ${label} ${new Date(checked).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`;
}

function loadTeamData() {
    const imported = window.readManualRankings?.();
    if (imported) {
        window.__RANKINGS_DATA__ = imported;
        hydrateTeamData(imported);
        return;
    }

    fetch("rankings-data.json", { cache: "no-cache" })
        .then((res) => {
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            return res.json();
        })
        .then((data) => {
            window.__RANKINGS_DATA__ = data;
            if (!hydrateTeamData(data))
                throw new Error("Rankings source does not match this season");
        })
        .catch((err) => {
            console.warn("Unable to load rankings data:", err);
            document.getElementById("dataStatus").textContent =
                "2026–27 rankings unavailable. You can still enter custom season totals. Last season’s data is not used.";
            document.getElementById("dataStatus").classList.add("stale");
            document.getElementById("manualImport").open = true;
            teamData.error = true;
            sessionManager.refreshTeamData();
        });
}

// ---------- Init ----------
document.addEventListener("DOMContentLoaded", () => {
    sessionManager.init();
    sessionManager.refreshTeamData();
    loadTeamData();
});

setInterval(() => {
    if (teamData.ready && window.__RANKINGS_DATA__)
        updateFreshness(window.__RANKINGS_DATA__);
}, 60000);

// Keep appearance preference independent from saved teams and scenarios.
(function () {
    const button = document.getElementById('themeToggle');
    const apply = () => {
        const dark = document.documentElement.dataset.theme !== 'light';
        button.textContent = dark ? 'Light mode' : 'Dark mode';
        button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
        document.querySelector('meta[name="theme-color"]').content = dark ? '#11161c' : '#f5f5f5';
    };
    button.addEventListener('click', () => {
        document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
        try { localStorage.setItem('hockeyRanker.theme', document.documentElement.dataset.theme); } catch {}
        apply();
    });
    apply();
})();
