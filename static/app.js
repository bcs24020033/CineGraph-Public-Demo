
(() => {
    "use strict";

    // =========================================================
    // CINEGRAPH — FRONTEND APPLICATION
    // Phase 1 · Step 3
    // Compatible with:
    // templates/index.html
    // static/style.css
    // Existing Flask API
    // =========================================================

    // ---------------------------------------------------------
    // 01. DOM HELPERS
    // ---------------------------------------------------------

    const $ = (selector, root = document) => root.querySelector(selector);

    const $$ = (selector, root = document) =>
        Array.from(root.querySelectorAll(selector));


    // ---------------------------------------------------------
    // 02. API ROUTES
    // ---------------------------------------------------------

    const API = {
        stats: "/api/stats",
        movies: "/api/movies",
        users: "/api/users",
        network: "/api/network",
        recommend: (id) =>
            `/api/recommend/${encodeURIComponent(id)}`,
        similar: (id, limit = 10) =>
            `/api/similar/${encodeURIComponent(id)}?limit=${limit}`,
        history: (id) =>
            `/api/history/${encodeURIComponent(id)}`,
    };


    // ---------------------------------------------------------
    // 03. APPLICATION STATE
    // ---------------------------------------------------------

    const state = {
        movies: [],
        filteredMovies: [],
        users: [],
        recommendations: [],

        currentView: "home",
        previousView: "explore",

        selectedMovie: null,

        exploreLimit: 24,
        movieRequestId: 0,
        similarRequestId: 0,
        recommendRequestId: 0,
        networkRequestId: 0,

        searchTimer: null,
        networkLoaded: false,
        networkRenderedWidth: 0,
        recommendationsLoading: false,
        recommendationsInitialized: false,
    };


    // ---------------------------------------------------------
    // 04. GENERAL HELPERS
    // ---------------------------------------------------------

    function esc(value) {
        return String(value ?? "").replace(/[&<>"']/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        })[char]);
    }


    function number(value, fallback = 0) {
        const result = Number(value);

        return Number.isFinite(result)
            ? result
            : fallback;
    }


    function fmt(value) {
        return number(value).toLocaleString();
    }


    function setText(selector, value) {
        const element = $(selector);

        if (element) {
            element.textContent = value ?? "";
        }
    }


    function setHTML(selector, value) {
        const element = $(selector);

        if (element) {
            element.innerHTML = value ?? "";
        }
    }


    function normaliseGenres(genres) {
        if (Array.isArray(genres)) {
            return genres
                .map((genre) => String(genre).trim())
                .filter(
                    (genre) =>
                        genre &&
                        genre !== "(no genres listed)"
                );
        }

        if (typeof genres === "string" && genres.trim()) {
            return genres
                .split(/[|,]/)
                .map((genre) => genre.trim())
                .filter(
                    (genre) =>
                        genre &&
                        genre !== "(no genres listed)"
                );
        }

        return [];
    }


    function getMovieId(movie) {
        return (
            movie?.movieId ??
            movie?.movie_id ??
            movie?.id ??
            ""
        );
    }


    function getTitle(movie) {
        return movie?.title ?? movie?.name ?? "Untitled movie";
    }


    function getAverageRating(movie) {
        return number(
            movie?.avgRating ??
            movie?.averageRating ??
            movie?.avg_rating,
            0
        );
    }


    function getRatingCount(movie) {
        return number(
            movie?.ratingCount ??
            movie?.rating_count ??
            movie?.numRatings,
            0
        );
    }


    function getGenres(movie) {
        return normaliseGenres(movie?.genres);
    }


    function ratingText(movie) {
        const rating = getAverageRating(movie);

        return rating > 0
            ? rating.toFixed(1)
            : "N/A";
    }


    // ---------------------------------------------------------
    // 05. API REQUEST HELPER
    // ---------------------------------------------------------

    async function api(url, options = {}) {
        const response = await fetch(url, {
            headers: {
                Accept: "application/json",
            },
            ...options,
        });

        let payload = null;
        try {
            payload = await response.json();
        } catch {
            payload = null;
        }

        if (!response.ok) {
            throw new Error(
                payload?.error || `Request failed (${response.status})`
            );
        }

        if (payload === null) {
            throw new Error("Server returned an invalid JSON response.");
        }

        return payload;
    }


    // ---------------------------------------------------------
    // 06. TOAST NOTIFICATION
    // ---------------------------------------------------------

    function toast(message) {
        const element = $("#toast");

        if (!element) return;

        element.textContent = message;

        element.classList.remove("hidden");
        element.classList.add("show");

        clearTimeout(toast.timer);

        toast.timer = setTimeout(() => {
            element.classList.remove("show");
            element.classList.add("hidden");
        }, 2800);
    }


    // ---------------------------------------------------------
    // 07. DATA HELPERS
    // ---------------------------------------------------------

    function extractMovieList(data) {
        if (Array.isArray(data)) {
            return data;
        }

        if (Array.isArray(data?.movies)) {
            return data.movies;
        }

        if (Array.isArray(data?.results)) {
            return data.results;
        }

        return [];
    }


    function findMovie(movieId) {
        return state.movies.find(
            (movie) =>
                String(getMovieId(movie)) === String(movieId)
        );
    }


    // =========================================================
    // 08. NAVIGATION
    // =========================================================

    function closeMobileMenu() {
        const mobileMenu = $("#mobile-menu");
        const menuToggle = $("#menu-toggle");

        if (mobileMenu) {
            mobileMenu.classList.add("hidden");
            mobileMenu.classList.remove("open");
        }

        if (menuToggle) {
            menuToggle.setAttribute(
                "aria-expanded",
                "false"
            );

            menuToggle.setAttribute(
                "aria-label",
                "Open navigation menu"
            );
        }
    }


    function showView(viewName, options = {}) {
        const target = document.getElementById(viewName);

        if (
            !target ||
            !target.classList.contains("view")
        ) {
            console.warn(
                `CineGraph: view "${viewName}" was not found.`
            );

            return;
        }

        if (
            viewName !== "details" &&
            state.currentView !== "details"
        ) {
            state.previousView = viewName;
        }

        // Switch visible pages.
        $$(".view").forEach((view) => {
            const active = view.id === viewName;

            view.classList.toggle("active", active);

            view.setAttribute(
                "aria-hidden",
                String(!active)
            );
        });

        // Synchronise desktop and mobile navigation.
        $$("[data-view]").forEach((link) => {
            const active = link.dataset.view === viewName;

            link.classList.toggle("active", active);

            if (active) {
                link.setAttribute("aria-current", "page");
            } else {
                link.removeAttribute("aria-current");
            }
        });

        state.currentView = viewName;

        closeMobileMenu();

        if (viewName === "explore") {
            renderMovies();
        }

        if (
            viewName === "for-you" &&
            !state.recommendationsInitialized &&
            !state.recommendationsLoading
        ) {
            state.recommendationsInitialized = true;
            generateRecommendations();
        }

        if (viewName === "research") {
            const graph = $("#network-graph");
            const currentWidth = graph?.clientWidth || 0;
            if (
                !state.networkLoaded ||
                (currentWidth > 0 &&
                    Math.abs(currentWidth - state.networkRenderedWidth) > 80)
            ) {
                loadNetwork();
            }
        }

        if (!options.keepScroll) {
            window.scrollTo({
                top: 0,
                behavior: "smooth",
            });
        }
    }


    function goBackFromDetails() {
        const previous = state.previousView;

        const validPrevious =
            document.getElementById(previous);

        showView(
            validPrevious?.classList.contains("view") &&
                previous !== "details"
                ? previous
                : "explore"
        );
    }


    function setupNavigation() {
        // Navigation links and movie detail back button.
        document.addEventListener("click", (event) => {
            const backButton =
                event.target.closest("#back-to-movies");

            if (backButton) {
                event.preventDefault();

                goBackFromDetails();

                return;
            }

            const navLink =
                event.target.closest("[data-view]");

            if (navLink) {
                event.preventDefault();

                showView(navLink.dataset.view);

                return;
            }

            // Close mobile navigation when clicking outside.
            const mobileMenu = $("#mobile-menu");
            const menuToggle = $("#menu-toggle");

            if (
                mobileMenu &&
                menuToggle &&
                !mobileMenu.contains(event.target) &&
                !menuToggle.contains(event.target)
            ) {
                closeMobileMenu();
            }
        });


        // Mobile menu toggle.
        const menuToggle = $("#menu-toggle");
        const mobileMenu = $("#mobile-menu");

        if (menuToggle && mobileMenu) {
            menuToggle.addEventListener("click", () => {
                const isOpen =
                    mobileMenu.classList.contains("hidden");

                if (isOpen) {
                    mobileMenu.classList.remove("hidden");
                    mobileMenu.classList.add("open");
                } else {
                    closeMobileMenu();
                }

                menuToggle.setAttribute(
                    "aria-expanded",
                    String(isOpen)
                );

                menuToggle.setAttribute(
                    "aria-label",
                    isOpen
                        ? "Close navigation menu"
                        : "Open navigation menu"
                );
            });


            // Escape key closes mobile menu.
            document.addEventListener("keydown", (event) => {
                if (event.key === "Escape") {
                    closeMobileMenu();
                }
            });
        }

        // Close mobile menu when resizing back to desktop layout.
        window.addEventListener("resize", () => {
            if (window.innerWidth > 760) {
                closeMobileMenu();
            }
        });
    }


    // =========================================================
    // 09. MOVIE CARDS & ORIGINAL ALGORITHMIC COVERS
    // =========================================================

    function parseMovieTitleYear(movie) {
        const fullTitle = getTitle(movie).trim();
        const match = fullTitle.match(/^(.*?)\s*\((\d{4})\)\s*$/);

        if (match && match[1]) {
            return {
                cleanTitle: match[1].trim(),
                year: match[2],
                fullTitle,
            };
        }

        return {
            cleanTitle: fullTitle,
            year: "",
            fullTitle,
        };
    }


    function hashString(text) {
        let hash = 2166136261;

        for (let i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }

        return hash >>> 0;
    }


    function resolveGenreTheme(genres) {
        const set = new Set(genres.map((g) => g.toLowerCase()));

        if (set.has("sci-fi") || set.has("imax")) return "scifi";
        if (set.has("action") || set.has("adventure") || set.has("war") || set.has("western")) {
            return "action";
        }
        if (set.has("drama") || set.has("romance") || set.has("documentary")) {
            return "drama";
        }
        if (set.has("comedy") || set.has("animation") || set.has("children") || set.has("musical")) {
            return "comedy";
        }
        if (set.has("thriller") || set.has("crime") || set.has("mystery") || set.has("horror") || set.has("film-noir")) {
            return "thriller";
        }
        if (set.has("fantasy")) return "fantasy";

        return "default";
    }


    const COVER_THEME_ACCENTS = {
        scifi: ["#65d8f0", "#818cf8", "#a78bfa"],
        action: ["#f472b6", "#9a7cff", "#62a8ff"],
        drama: ["#c4b5fd", "#62a8ff", "#a78bfa"],
        comedy: ["#65d8f0", "#93c5fd", "#c4b5fd"],
        thriller: ["#7dd3fc", "#9a7cff", "#6366f1"],
        fantasy: ["#d8b4fe", "#65d8f0", "#818cf8"],
        default: ["#a78bfa", "#62a8ff", "#65d8f0"],
    };


    function buildPosterSvgMotif(theme, hash) {
        const [primary, secondary, tertiary] =
            COVER_THEME_ACCENTS[theme] || COVER_THEME_ACCENTS.default;
        const pattern = hash % 6;
        const cx = 110 + (hash % 48);
        const cy = 95 + ((hash >> 4) % 70);
        const tilt = ((hash >> 8) % 50) - 25;

        let geometry = "";

        switch (pattern) {
            case 0: // Orbital rings
                geometry = `
                    <circle cx="${cx}" cy="${cy}" r="66" fill="none" stroke="${primary}" stroke-width="1.2" stroke-opacity="0.34" />
                    <circle cx="${cx}" cy="${cy}" r="42" fill="none" stroke="${secondary}" stroke-width="1.4" stroke-dasharray="6 5" stroke-opacity="0.45" />
                    <ellipse cx="100" cy="150" rx="84" ry="30" transform="rotate(${tilt} 100 150)" fill="none" stroke="${tertiary}" stroke-width="1.2" stroke-opacity="0.36" />
                    <circle cx="${cx + 42}" cy="${cy - 18}" r="4.5" fill="${primary}" fill-opacity="0.85" />
                `;
                break;

            case 1: { // Bipartite graph constellation
                const y1 = 68 + (hash % 24);
                const y2 = 138 + ((hash >> 3) % 24);
                const y3 = 208 + ((hash >> 6) % 24);
                geometry = `
                    <g stroke="${secondary}" stroke-opacity="0.34" stroke-width="1.2">
                        <line x1="42" y1="${y1}" x2="158" y2="${y2 - 14}" />
                        <line x1="42" y1="${y1}" x2="158" y2="${y3 - 8}" />
                        <line x1="42" y1="${y2}" x2="158" y2="${y1 + 10}" />
                        <line x1="42" y1="${y2}" x2="158" y2="${y3 - 8}" />
                        <line x1="42" y1="${y3}" x2="158" y2="${y2 - 14}" />
                    </g>
                    <g fill="${primary}" fill-opacity="0.72">
                        <circle cx="42" cy="${y1}" r="5" />
                        <circle cx="42" cy="${y2}" r="4" />
                        <circle cx="42" cy="${y3}" r="5" />
                    </g>
                    <g fill="${tertiary}" fill-opacity="0.82">
                        <circle cx="158" cy="${y1 + 10}" r="4.5" />
                        <circle cx="158" cy="${y2 - 14}" r="6" />
                        <circle cx="158" cy="${y3 - 8}" r="4.5" />
                    </g>
                `;
                break;
            }

            case 2: // Faceted diamond prism
                geometry = `
                    <polygon points="100,42 164,132 100,248 36,132" fill="${primary}" fill-opacity="0.08" stroke="${primary}" stroke-width="1.3" stroke-opacity="0.4" />
                    <polygon points="100,42 138,132 100,248 62,132" fill="none" stroke="${secondary}" stroke-width="1.1" stroke-opacity="0.38" />
                    <line x1="36" y1="132" x2="164" y2="132" stroke="${tertiary}" stroke-width="1.1" stroke-opacity="0.36" />
                    <circle cx="100" cy="132" r="4" fill="${primary}" fill-opacity="0.8" />
                `;
                break;

            case 3: // Cinema lens reticle
                geometry = `
                    <circle cx="100" cy="${cy}" r="74" fill="none" stroke="${primary}" stroke-width="1" stroke-opacity="0.28" />
                    <circle cx="100" cy="${cy}" r="50" fill="none" stroke="${secondary}" stroke-width="1.4" stroke-opacity="0.38" />
                    <line x1="20" y1="${cy}" x2="180" y2="${cy}" stroke="${tertiary}" stroke-width="0.9" stroke-opacity="0.26" />
                    <line x1="100" y1="30" x2="100" y2="270" stroke="${tertiary}" stroke-width="0.9" stroke-opacity="0.26" />
                    <rect x="64" y="${cy - 36}" width="72" height="72" rx="14" transform="rotate(${tilt} 100 ${cy})" fill="none" stroke="${primary}" stroke-width="1.1" stroke-opacity="0.32" />
                `;
                break;

            case 4: // Isometric facets
                geometry = `
                    <g transform="rotate(${tilt} 100 150)">
                        <rect x="34" y="64" width="66" height="66" rx="12" fill="${primary}" fill-opacity="0.09" stroke="${primary}" stroke-opacity="0.35" />
                        <rect x="86" y="114" width="76" height="76" rx="14" fill="${secondary}" fill-opacity="0.08" stroke="${secondary}" stroke-opacity="0.42" />
                        <polygon points="56,220 120,165 162,232" fill="none" stroke="${tertiary}" stroke-width="1.2" stroke-opacity="0.36" />
                    </g>
                `;
                break;

            default: // Harmonic waves
                geometry = `
                    <path d="M-10 ${cy - 20} Q 55 ${cy - 68}, 105 ${cy - 12} T 215 ${cy - 18}" fill="none" stroke="${primary}" stroke-width="1.5" stroke-opacity="0.44" />
                    <path d="M-10 ${cy + 14} Q 65 ${cy + 62}, 120 ${cy + 10} T 215 ${cy + 20}" fill="none" stroke="${secondary}" stroke-width="1.3" stroke-opacity="0.36" />
                    <path d="M-10 ${cy + 46} Q 75 ${cy + 4}, 135 ${cy + 52} T 215 ${cy + 44}" fill="none" stroke="${tertiary}" stroke-width="1.1" stroke-opacity="0.3" />
                    <circle cx="${cx}" cy="${cy - 14}" r="4.5" fill="${primary}" fill-opacity="0.85" />
                `;
        }

        return `
            <svg class="poster-svg-motif" viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                ${geometry}
            </svg>
        `;
    }


    function posterFallback(movie) {
        const movieId = getMovieId(movie);
        const genres = getGenres(movie);
        const label = genres[0] || "CINEMA";
        const { cleanTitle, year } = parseMovieTitleYear(movie);
        const theme = resolveGenreTheme(genres);
        const hash = hashString(`${movieId}:${cleanTitle}`);

        return `
            <div class="poster-art" data-genre-theme="${esc(theme)}" aria-hidden="true">

                ${buildPosterSvgMotif(theme, hash)}

                <div class="poster-art-top">
                    <span class="poster-art-label">
                        ${esc(label.toUpperCase())}
                    </span>
                    ${year ? `<span class="poster-art-year">${esc(year)}</span>` : ""}
                </div>

                <div class="poster-art-body">
                    <span class="poster-art-title">
                        ${esc(cleanTitle)}
                    </span>
                </div>

                <div class="poster-art-footer">
                  
                    <span class="poster-art-badge">
                        ORIGINAL COVER
                    </span>
                </div>

            </div>
        `;
    }


    function movieCard(movie, options = {}) {
        const movieId = getMovieId(movie);
        const title = getTitle(movie);
        const genres = getGenres(movie);

        const average = getAverageRating(movie);
        const count = getRatingCount(movie);

        const rankBadge = options.rank !== undefined
            ? `<span class="movie-rank-badge">#${esc(options.rank)} Recommended</span>`
            : "";

        const reason = options.reason
            ? `
                <p class="movie-reason">
                    ${esc(options.reason)}
                </p>
            `
            : "";

        const scoreLabel =
            options.scoreLabel || "Similarity score";

        const score = options.score !== undefined
            ? `
                <p class="movie-score">
                    ${esc(scoreLabel)}:
                    ${number(options.score).toFixed(2)}
                </p>
            `
            : "";

        const genreMarkup = genres.length
            ? genres
                .slice(0, 3)
                .map(
                    (genre) => `
                        <span class="genre-chip">
                            ${esc(genre)}
                        </span>
                    `
                )
                .join("")
            : `
                <span class="genre-chip">
                    Genre unavailable
                </span>
            `;

        return `
            <article
                class="movie-card"
                data-movie-id="${esc(movieId)}"
                tabindex="0"
                role="button"
                aria-label="View details for ${esc(title)}"
            >

                <div class="movie-poster">
                    ${posterFallback(movie)}
                </div>

                <div class="movie-card-content">

                    ${rankBadge}

                    <h3 class="movie-title">
                        ${esc(title)}
                    </h3>

                    <div class="movie-meta">

                        <span>
                            ★ ${average > 0
                ? average.toFixed(1)
                : "N/A"}
                        </span>

                        <span>
                            ${fmt(count)} ratings
                        </span>

                    </div>

                    <div class="genre-list">
                        ${genreMarkup}
                    </div>

                    ${reason}
                    ${score}

                </div>

            </article>
        `;
    }


    function attachMovieCardKeyboard() {
        document.addEventListener("keydown", (event) => {
            if (
                event.key !== "Enter" &&
                event.key !== " "
            ) {
                return;
            }

            const card = event.target.closest(
                ".movie-card[data-movie-id]"
            );

            if (!card) return;

            if (
                event.target.matches(
                    "button, input, select, textarea, a"
                ) ||
                event.target.isContentEditable
            ) {
                return;
            }

            event.preventDefault();

            openDetail(card.dataset.movieId);
        });
    }


    document.addEventListener("click", (event) => {
        const card = event.target.closest("[data-movie-id]");

        if (!card) return;

        if (!card.classList.contains("movie-card")) {
            return;
        }

        openDetail(card.dataset.movieId);
    });


    // =========================================================
    // 10. LOAD MOVIE DATA
    // =========================================================

    async function fetchMovies(query = "") {
        const params = new URLSearchParams();

        // Request the full MovieLens movie catalogue.
        params.set("limit", "10000");

        if (query.trim()) {
            params.set("q", query.trim());
        }

        const data = await api(
            `${API.movies}?${params.toString()}`
        );

        return extractMovieList(data);
    }


    async function loadMovies(query = "") {
        const requestId = ++state.movieRequestId;

        try {
            const movies = await fetchMovies(query);

            if (requestId !== state.movieRequestId) {
                return;
            }

            if (!query.trim()) {
                state.movies = movies;
            } else {
                // Keep the main dataset intact when
                // loading search results.
                const merged = new Map(
                    state.movies.map(
                        (movie) => [
                            String(getMovieId(movie)),
                            movie,
                        ]
                    )
                );

                movies.forEach((movie) => {
                    merged.set(
                        String(getMovieId(movie)),
                        movie
                    );
                });

                state.movies = Array.from(merged.values());
            }

            renderFeaturedMovies();
            renderMovies();

        } catch (error) {
            console.error(
                "Unable to load movies:",
                error
            );

            setHTML(
                "#movie-grid",
                `
                    <p class="empty-state">
                        Unable to load movies.
                        Check that the Flask server is running.
                    </p>
                `
            );
        }
    }


    // =========================================================
    // 11. HOME PAGE
    // =========================================================

    function renderFeaturedMovies() {
        const grid = $("#featured-grid");

        if (!grid || !state.movies.length) {
            return;
        }

        const featured = [...state.movies]
            .sort((a, b) => {
                const ratingDifference =
                    getAverageRating(b) -
                    getAverageRating(a);

                if (ratingDifference !== 0) {
                    return ratingDifference;
                }

                return (
                    getRatingCount(b) -
                    getRatingCount(a)
                );
            })
            .slice(0, 6);

        grid.innerHTML = featured
            .map((movie) => movieCard(movie))
            .join("");
    }


    async function loadStats() {
        try {
            const stats = await api(API.stats);

            setText(
                "#stat-users",
                fmt(stats.users)
            );

            setText(
                "#stat-movies",
                fmt(stats.movies)
            );

            setText(
                "#stat-ratings",
                fmt(stats.ratings)
            );

            const sparsity = number(
                stats.sparsity,
                NaN
            );

            setText(
                "#stat-sparsity",
                Number.isFinite(sparsity)
                    ? `${(
                        sparsity <= 1
                            ? sparsity * 100
                            : sparsity
                    ).toFixed(2)
                    }%`
                    : "N/A"
            );

        } catch (error) {
            console.error(
                "Unable to load statistics:",
                error
            );
        }
    }


    // =========================================================
    // 12. EXPLORE — SEARCH AND FILTERS
    // =========================================================

    function getSelectedValue(
        selector,
        fallback = ""
    ) {
        return $(selector)?.value ?? fallback;
    }


    function getSortedFilteredMovies() {
        const query = getSelectedValue(
            "#movie-search"
        ).trim().toLowerCase();

        const genre = getSelectedValue(
            "#genre-filter"
        );

        const minimumRating = number(
            getSelectedValue("#rating-filter"),
            0
        );

        const sort = getSelectedValue(
            "#sort-filter",
            "popular"
        );

        let movies = [...state.movies];


        // Search by title.
        if (query) {
            movies = movies.filter((movie) =>
                getTitle(movie)
                    .toLowerCase()
                    .includes(query)
            );
        }


        // Filter by genre.
        if (genre && genre !== "all") {
            movies = movies.filter((movie) =>
                getGenres(movie).some(
                    (item) =>
                        item.toLowerCase() ===
                        genre.toLowerCase()
                )
            );
        }


        // Filter by minimum rating.
        if (minimumRating > 0) {
            movies = movies.filter(
                (movie) =>
                    getAverageRating(movie) >=
                    minimumRating
            );
        }


        // Sorting.
        switch (sort) {
            case "title":
                movies.sort((a, b) =>
                    getTitle(a).localeCompare(
                        getTitle(b)
                    )
                );
                break;


            case "rating":
                movies.sort((a, b) => {
                    const difference =
                        getAverageRating(b) -
                        getAverageRating(a);

                    return (
                        difference ||
                        getRatingCount(b) -
                        getRatingCount(a)
                    );
                });
                break;


            case "recent":
                movies.sort((a, b) => {
                    const yearA = Number(
                        getTitle(a).match(
                            /\((\d{4})\)\s*$/
                        )?.[1] || 0
                    );

                    const yearB = Number(
                        getTitle(b).match(
                            /\((\d{4})\)\s*$/
                        )?.[1] || 0
                    );

                    return yearB - yearA;
                });
                break;


            default:
                movies.sort((a, b) => {
                    const difference =
                        getRatingCount(b) -
                        getRatingCount(a);

                    return (
                        difference ||
                        getAverageRating(b) -
                        getAverageRating(a)
                    );
                });
        }

        return movies;
    }


    function syncExploreFilterUI() {
        const query = getSelectedValue("#movie-search").trim();
        const genre = getSelectedValue("#genre-filter");
        const rating = getSelectedValue("#rating-filter", "0");
        const sort = getSelectedValue("#sort-filter", "popular");

        $$("#quick-genre-chips .genre-pill").forEach((pill) => {
            const active =
                (pill.dataset.genre || "").toLowerCase() ===
                genre.toLowerCase();
            pill.classList.toggle("active", active);
            pill.setAttribute("aria-pressed", String(active));
        });

        const parts = [];
        if (query) parts.push(`Query: "${query}"`);
        if (genre) parts.push(`Genre: ${genre}`);
        if (number(rating, 0) > 0) parts.push(`Rating ${rating}+`);
        if (sort !== "popular") {
            const sortLabels = {
                rating: "Highest rating",
                recent: "Newest release",
                title: "Title A–Z",
            };
            parts.push(`Sort: ${sortLabels[sort] || sort}`);
        }

        const summary = $("#active-filter-summary");
        const resetBtn = $("#reset-filters");
        const hasFilters = parts.length > 0;

        if (summary) {
            summary.textContent = parts.join(" · ");
            summary.hidden = !hasFilters;
            summary.classList.toggle("hidden", !hasFilters);
        }

        if (resetBtn) {
            resetBtn.hidden = !hasFilters;
            resetBtn.classList.toggle("hidden", !hasFilters);
        }
    }


    function renderMovies() {
        const grid = $("#movie-grid");

        if (!grid) return;

        syncExploreFilterUI();

        state.filteredMovies =
            getSortedFilteredMovies();

        const visibleMovies =
            state.filteredMovies.slice(
                0,
                state.exploreLimit
            );

        const empty = $("#explore-empty");
        const loadMore = $("#load-more");

        setText(
            "#results-count",
            `${fmt(state.filteredMovies.length)} movies`
        );


        if (!visibleMovies.length) {
            grid.innerHTML = "";

            if (empty) {
                empty.classList.remove("hidden");
                empty.hidden = false;
            }

            if (loadMore) {
                loadMore.hidden = true;
                loadMore.classList.add("hidden");
            }

            return;
        }


        if (empty) {
            empty.classList.add("hidden");
            empty.hidden = true;
        }

        grid.innerHTML = visibleMovies
            .map((movie) => movieCard(movie))
            .join("");


        if (loadMore) {
            const hideLoadMore =
                visibleMovies.length >=
                state.filteredMovies.length;

            loadMore.hidden = hideLoadMore;
            loadMore.classList.toggle("hidden", hideLoadMore);
        }
    }


    function resetExploreLimit() {
        state.exploreLimit = 24;

        renderMovies();
    }


    function resetAllExploreFilters() {
        const search = $("#movie-search");
        const genreFilter = $("#genre-filter");
        const ratingFilter = $("#rating-filter");
        const sortFilter = $("#sort-filter");

        if (search) search.value = "";
        if (genreFilter) genreFilter.value = "";
        if (ratingFilter) ratingFilter.value = "0";
        if (sortFilter) sortFilter.value = "popular";

        resetExploreLimit();
    }


    function setupExplore() {
        const search = $("#movie-search");

        const genreFilter = $("#genre-filter");
        const ratingFilter = $("#rating-filter");
        const sortFilter = $("#sort-filter");

        const loadMore = $("#load-more");
        const resetBtn = $("#reset-filters");
        const quickChips = $("#quick-genre-chips");


        if (search) {
            search.addEventListener("input", () => {
                clearTimeout(state.searchTimer);

                state.searchTimer = setTimeout(
                    resetExploreLimit,
                    180
                );
            });
        }


        [
            genreFilter,
            ratingFilter,
            sortFilter,
        ].forEach((element) => {
            if (element) {
                element.addEventListener(
                    "change",
                    resetExploreLimit
                );
            }
        });


        if (quickChips && genreFilter) {
            quickChips.addEventListener("click", (event) => {
                const pill = event.target.closest(".genre-pill");
                if (!pill) return;

                genreFilter.value = pill.dataset.genre || "";
                resetExploreLimit();
            });
        }


        if (resetBtn) {
            resetBtn.addEventListener("click", resetAllExploreFilters);
        }


        if (loadMore) {
            loadMore.addEventListener("click", () => {
                state.exploreLimit += 24;

                renderMovies();
            });
        }
    }


    // =========================================================
    // 13. SIMILAR MOVIES
    // =========================================================

    function genreSimilarity(selected, candidate) {
        const selectedGenres =
            new Set(getGenres(selected));

        const candidateGenres =
            new Set(getGenres(candidate));

        if (
            !selectedGenres.size ||
            !candidateGenres.size
        ) {
            return {
                score: 0,
                sharedGenres: [],
            };
        }

        const sharedGenres =
            [...selectedGenres].filter(
                (genre) => candidateGenres.has(genre)
            );

        const unionCount = new Set([
            ...selectedGenres,
            ...candidateGenres,
        ]).size;

        return {
            score: unionCount
                ? sharedGenres.length / unionCount
                : 0,

            sharedGenres,
        };
    }


    function getRatingEvidence(movie) {
        const rating = getAverageRating(movie);
        const count = getRatingCount(movie);

        const ratingQuality = rating > 0
            ? Math.min(rating / 5, 1)
            : 0;

        const countQuality = Math.min(
            Math.log10(count + 1) / 3,
            1
        );

        return (
            ratingQuality * 0.65 +
            countQuality * 0.35
        );
    }


    function findSimilarMovies(
        selectedMovie,
        limit = 10
    ) {
        const selectedId = String(
            getMovieId(selectedMovie)
        );

        return state.movies
            .filter(
                (movie) =>
                    String(getMovieId(movie)) !==
                    selectedId
            )
            .map((movie) => {
                const similarity = genreSimilarity(
                    selectedMovie,
                    movie
                );

                if (!similarity.sharedGenres.length) {
                    return null;
                }

                const ratingEvidence =
                    getRatingEvidence(movie);

                // Genre overlap carries most of the weight.
                // This is a relative similarity score,
                // not a rating prediction.
                const score =
                    similarity.score * 0.85 +
                    ratingEvidence * 0.15;

                return {
                    movie,
                    score,
                    sharedGenres:
                        similarity.sharedGenres,
                    reason: `Shares genres: ${similarity.sharedGenres.join(", ")}`,
                };
            })
            .filter(Boolean)
            .sort((a, b) => {
                const scoreDifference =
                    b.score - a.score;

                if (scoreDifference !== 0) {
                    return scoreDifference;
                }

                return (
                    getRatingCount(b.movie) -
                    getRatingCount(a.movie)
                );
            })
            .slice(
                0,
                Math.min(10, Math.max(0, limit))
            );
    }


    async function renderSimilarMovies(selectedMovie) {
        const grid = $("#similar-movies");
        const note = $("#similar-note");

        if (!grid) return;

        const movieId = getMovieId(selectedMovie);
        const requestId = ++state.similarRequestId;

        grid.innerHTML = `
            <div class="empty-state">
                <p>Finding similar movies…</p>
            </div>
        `;

        let similarItems = [];
        let noteText = "";

        try {
            const data = await api(API.similar(movieId, 10));

            if (requestId !== state.similarRequestId) {
                return;
            }

            const apiList = Array.isArray(data?.recommendations)
                ? data.recommendations
                : [];

            similarItems = apiList.map((item) => ({
                movie: item,
                score: number(item.similarityScore, 0),
                reason:
                    item.reason ||
                    "Related by shared genre metadata and ratings",
            }));

            noteText =
                data?.note ||
                `Showing ${similarItems.length} related movies from /api/similar.`;
        } catch (error) {
            if (requestId !== state.similarRequestId) {
                return;
            }

            console.warn(
                "Falling back to client-side similar movies:",
                error
            );

            similarItems = findSimilarMovies(selectedMovie, 10);
            noteText =
                `Showing ${similarItems.length} related movies sharing at least one genre. ` +
                "Ranked mainly by genre overlap, with average rating " +
                "and rating count as smaller supporting signals.";
        }

        if (!similarItems.length) {
            grid.innerHTML = `
                <div class="empty-state">
                    <p>
                        No similar movies could be identified
                        from the available genre data.
                    </p>
                </div>
            `;

            if (note) {
                note.textContent =
                    "Similarity depends on the genre metadata available in the dataset.";
            }

            return;
        }

        grid.innerHTML = similarItems
            .map((item) => {
                return movieCard(item.movie, {
                    reason: item.reason,
                    score: item.score,
                    scoreLabel: "Similarity score",
                });
            })
            .join("");

        if (note) {
            note.textContent = noteText;
        }
    }


    // =========================================================
    // 14. MOVIE DETAILS
    // =========================================================

    function openDetail(movieId) {
        const movie = findMovie(movieId);

        if (!movie) {
            toast(
                "Movie details are not available in the loaded dataset."
            );

            return;
        }

        if (state.currentView !== "details") {
            state.previousView = state.currentView;
        }

        state.selectedMovie = movie;

        const { year } = parseMovieTitleYear(movie);
        const genres = getGenres(movie);

        setText(
            "#detail-title",
            getTitle(movie)
        );

        setText(
            "#detail-year",
            year ? `Year: ${year}` : "Year unavailable"
        );

        setText(
            "#detail-genres",
            genres.join(" · ") ||
            "Genres unavailable"
        );

        setText(
            "#detail-rating",
            ratingText(movie)
        );

        setText(
            "#detail-count",
            `${fmt(getRatingCount(movie))} ratings`
        );

        setText(
            "#detail-id",
            `Movie ID: ${getMovieId(movie)}`
        );

        setText(
            "#detail-extra",
            "Metadata and rating statistics come from MovieLens (data/train.csv & data/movies.csv). Cover graphic is original genre-keyed SVG artwork."
        );

        const exploreGenreBtn = $("#detail-explore-genre");
        if (exploreGenreBtn) {
            const primaryGenre = genres[0] || "";
            exploreGenreBtn.dataset.genre = primaryGenre;
            exploreGenreBtn.hidden = !primaryGenre;
            exploreGenreBtn.classList.toggle("hidden", !primaryGenre);
            if (primaryGenre) {
                exploreGenreBtn.textContent = `Explore ${primaryGenre} →`;
            }
        }

        const poster = $(".detail-poster");

        if (poster) {
            poster.innerHTML = posterFallback(movie);
        }

        renderSimilarMovies(movie);

        showView("details");
    }


    function setupDetails() {
        const exploreGenreBtn = $("#detail-explore-genre");

        if (exploreGenreBtn) {
            exploreGenreBtn.addEventListener("click", () => {
                const genre = exploreGenreBtn.dataset.genre || "";
                const genreFilter = $("#genre-filter");
                const search = $("#movie-search");
                const ratingFilter = $("#rating-filter");

                if (search) search.value = "";
                if (ratingFilter) ratingFilter.value = "0";
                if (genreFilter) genreFilter.value = genre;

                resetExploreLimit();
                showView("explore");
            });
        }
    }


    // =========================================================
    // 15. FOR YOU — RECOMMENDATIONS & USER HISTORY
    // =========================================================

    function isPositiveIntegerString(value) {
        return /^[1-9]\d*$/.test(String(value ?? "").trim());
    }


    function renderRecommendationError(message, titleLabel = "Invalid user ID") {
        const container = $("#recommendations");
        const titleEl = $("#user-history-title");
        const summaryEl = $("#user-history-summary");
        const listEl = $("#user-history-list");

        state.recommendations = [];

        setText("#recommend-note", message);

        if (container) {
            container.innerHTML = `
                <div class="empty-state">
                    <h3>Unable to generate recommendations.</h3>
                    <p>${esc(message)}</p>
                </div>
            `;
        }

        if (titleEl) {
            titleEl.textContent = `${titleLabel} training profile`;
        }
        if (summaryEl) {
            summaryEl.textContent = "Profile unavailable";
        }
        if (listEl) {
            listEl.innerHTML = `<span class="results-count">${esc(message)}</span>`;
        }

        toast(message);
    }


    function syncUserControls(userId) {
        const idText = String(userId ?? "").trim();
        const presetSelect = $("#user-preset-select");

        if (presetSelect) {
            const hasOption = Array.from(presetSelect.options).some(
                (opt) => opt.value === idText
            );
            presetSelect.value = hasOption ? idText : "";
        }

        $$(".user-quick-chip").forEach((chip) => {
            chip.classList.toggle("active", chip.dataset.userId === idText);
        });
    }


    async function loadUsers() {
        const select = $("#user-preset-select");
        if (!select) return;

        try {
            const users = await api(API.users);
            state.users = Array.isArray(users) ? users : [];

            select.innerHTML = `<option value="">Choose from listed profiles…</option>`;
            state.users.forEach((user) => {
                const option = document.createElement("option");
                option.value = String(user.userId);
                option.textContent =
                    `User #${user.userId} (${fmt(user.ratedMovies)} rated · ${fmt(user.likedMovies)} liked)`;
                select.appendChild(option);
            });

            const currentId = $("#user-id")?.value?.trim() || "1";
            syncUserControls(currentId);
        } catch (error) {
            console.warn("Unable to populate MovieLens user dropdown:", error);
            select.innerHTML = `<option value="">Enter a user ID below</option>`;
        }
    }


    async function loadUserHistory(userId, requestId) {
        const titleEl = $("#user-history-title");
        const summaryEl = $("#user-history-summary");
        const listEl = $("#user-history-list");

        if (!listEl) return;

        if (titleEl) {
            titleEl.textContent = `User ${userId} training profile`;
        }
        if (summaryEl) {
            summaryEl.textContent = "Loading history…";
        }
        listEl.innerHTML = `<span class="results-count">Loading historical ratings…</span>`;

        try {
            const data = await api(API.history(userId));

            if (requestId !== state.recommendRequestId) {
                return;
            }

            if (summaryEl) {
                summaryEl.textContent =
                    `${fmt(data.ratedCount)} rated · ${fmt(data.likedCount)} liked (≥ 4.0)`;
            }

            const items = Array.isArray(data.history) ? data.history : [];
            if (!items.length) {
                listEl.innerHTML = `<span class="results-count">No recorded training ratings for this user.</span>`;
                return;
            }

            listEl.innerHTML = items
                .slice(0, 12)
                .map((item) => {
                    const id = getMovieId(item);
                    const ratingVal = number(item.rating, 0).toFixed(1);
                    const title = getTitle(item);
                    return `
                        <button
                            type="button"
                            class="history-movie-chip"
                            data-history-movie-id="${esc(id)}"
                            title="View ${esc(title)} (rated ${ratingVal})"
                        >
                            <span class="history-rating-pill">★ ${esc(ratingVal)}</span>
                            <span class="history-title-text">${esc(title)}</span>
                        </button>
                    `;
                })
                .join("");
        } catch (error) {
            if (requestId !== state.recommendRequestId) {
                return;
            }
            if (summaryEl) {
                summaryEl.textContent = "Profile unavailable";
            }
            listEl.innerHTML = `<span class="results-count">${esc(error.message || "Could not load rating history.")}</span>`;
        }
    }


    function renderRecommendations(data) {
        const container = $("#recommendations");
        const note = $("#recommend-note");

        if (!container) return;

        const recommendations =
            Array.isArray(data?.recommendations)
                ? data.recommendations
                : [];

        state.recommendations = recommendations;


        if (note) {
            note.textContent =
                data?.note ||
                "Recommendations are generated using user-based collaborative filtering.";
        }


        if (!recommendations.length) {
            container.innerHTML = `
                <div class="empty-state">
                    <h3>No recommendations found.</h3>
                    <p>
                        No recommendations were returned
                        for this user. Try another user ID.
                    </p>
                </div>
            `;

            return;
        }


        const cards = recommendations
            .map((movie) => {
                const score = number(
                    movie.score,
                    NaN
                );

                return movieCard(movie, {
                    recommended: true,
                    rank: movie.rank,
                    scoreLabel: "Relevance score",

                    reason:
                        movie.reason ||
                        "Selected by the user-based collaborative filtering baseline",

                    ...(Number.isFinite(score) && score > 0
                        ? { score }
                        : {}),
                });
            })
            .join("");

        container.innerHTML = `<div class="movie-grid">${cards}</div>`;
    }


    async function generateRecommendations(event) {
        if (event) {
            event.preventDefault();
        }

        const requestId = ++state.recommendRequestId;
        state.recommendationsInitialized = true;

        const userInput = $("#user-id");
        const button = $("#recommend-btn");
        const container = $("#recommendations");

        const rawUserId = userInput?.value?.trim() ?? "";

        if (!rawUserId || !isPositiveIntegerString(rawUserId)) {
            state.recommendationsLoading = false;
            if (button) {
                button.disabled = false;
                button.textContent = "✧ Generate Recommendations";
            }
            syncUserControls("");
            renderRecommendationError(
                !rawUserId
                    ? "Please enter a positive integer MovieLens user ID (1 or greater)."
                    : "Invalid user ID: only positive integers (1 or greater) are allowed.",
                !rawUserId ? "No user selected" : "Invalid user ID"
            );
            userInput?.focus();
            return;
        }

        const normalizedId = String(Number(rawUserId));
        syncUserControls(normalizedId);
        state.recommendationsLoading = true;


        if (button) {
            button.disabled = true;
            button.textContent = "Finding movies…";
        }


        if (container) {
            container.innerHTML = `
                <div class="empty-state">
                    <p>Generating recommendations…</p>
                </div>
            `;
        }


        const historyPromise = loadUserHistory(normalizedId, requestId);

        try {
            const data = await api(
                API.recommend(normalizedId)
            );

            await historyPromise;

            if (requestId !== state.recommendRequestId) {
                return;
            }

            renderRecommendations(data);

        } catch (error) {
            console.error(
                "Recommendation request failed:",
                error
            );

            await historyPromise;

            if (requestId !== state.recommendRequestId) {
                return;
            }

            const message =
                error?.message && !error.message.startsWith("Request failed")
                    ? error.message
                    : `User ID ${normalizedId} was not found in the MovieLens training dataset.`;

            renderRecommendationError(message, `User ${normalizedId}`);

        } finally {
            if (requestId === state.recommendRequestId) {
                state.recommendationsLoading = false;

                if (button) {
                    button.disabled = false;

                    button.textContent =
                        "✧ Generate Recommendations";
                }
            }
        }
    }


    function setupRecommendations() {
        const form = $("#recommend-form");
        const presetSelect = $("#user-preset-select");
        const userInput = $("#user-id");
        const quickWrap = $(".user-quick-chips");
        const historyList = $("#user-history-list");

        if (form) {
            form.addEventListener(
                "submit",
                generateRecommendations
            );
        }

        if (presetSelect && userInput) {
            presetSelect.addEventListener("change", () => {
                if (!presetSelect.value) return;
                userInput.value = presetSelect.value;
                generateRecommendations();
            });
        }

        if (quickWrap && userInput) {
            quickWrap.addEventListener("click", (event) => {
                const chip = event.target.closest(".user-quick-chip");
                if (!chip) return;
                userInput.value = chip.dataset.userId || "1";
                generateRecommendations();
            });
        }

        if (historyList) {
            historyList.addEventListener("click", (event) => {
                const chip = event.target.closest("[data-history-movie-id]");
                if (!chip) return;
                openDetail(chip.dataset.historyMovieId);
            });
        }
    }


    // =========================================================
    // 16. RESEARCH — SVG NETWORK
    // =========================================================

    function svgElement(name, attributes = {}) {
        const element = document.createElementNS(
            "http://www.w3.org/2000/svg",
            name
        );

        Object.entries(attributes).forEach(
            ([key, value]) => {
                element.setAttribute(
                    key,
                    String(value)
                );
            }
        );

        return element;
    }


    function truncateLabel(text, maxLength = 26) {
        const value = String(text ?? "");
        return value.length > maxLength
            ? `${value.slice(0, maxLength - 1)}…`
            : value;
    }


    async function loadNetwork() {
        const graph = $("#network-graph");

        if (!graph) return;

        const requestId = ++state.networkRequestId;

        graph.innerHTML = "";

        setText(
            "#network-note",
            "Loading user-movie interaction network…"
        );


        try {
            const data = await api(API.network);

            if (requestId !== state.networkRequestId) {
                return;
            }

            const users = Array.isArray(data.users)
                ? data.users
                : [];

            const movies = Array.isArray(data.movies)
                ? data.movies
                : [];

            const edges = Array.isArray(data.edges)
                ? data.edges
                : [];

            if (!users.length || !movies.length) {
                graph.innerHTML = `
                    <div class="empty-state">
                        <p>No network interactions available to display.</p>
                    </div>
                `;
                return;
            }


            const width = Math.max(
                graph.clientWidth || 720,
                320
            );

            const isNarrow = width < 520;
            const height = Math.max(
                440,
                Math.max(users.length, movies.length) * 22 + 70
            );


            // Create a real SVG inside the HTML container.
            const svg = svgElement("svg", {
                viewBox: `0 0 ${width} ${height}`,

                preserveAspectRatio:
                    "xMidYMid meet",

                role: "img",

                "aria-label":
                    "User movie interaction network",
            });

            graph.innerHTML = "";
            graph.appendChild(svg);


            const userNodes = users.slice(0, 30);
            const movieNodes = movies.slice(0, 30);


            const userPositions = new Map();
            const moviePositions = new Map();


            const leftX = isNarrow
                ? Math.max(70, width * 0.22)
                : Math.max(105, width * 0.18);
            const rightX = isNarrow
                ? Math.min(width - 115, width * 0.62)
                : Math.min(width - 210, width * 0.68);

            const topY = 44;
            const usableHeight = height - 76;


            // User positions.
            userNodes.forEach((user, index) => {
                const y = userNodes.length <= 1
                    ? height / 2
                    : topY +
                    (
                        index /
                        (userNodes.length - 1)
                    ) * usableHeight;

                userPositions.set(
                    String(user.userId),
                    {
                        x: leftX,
                        y,
                    }
                );
            });


            // Movie positions.
            movieNodes.forEach((movie, index) => {
                const id = getMovieId(movie);

                const y = movieNodes.length <= 1
                    ? height / 2
                    : topY +
                    (
                        index /
                        (movieNodes.length - 1)
                    ) * usableHeight;

                moviePositions.set(
                    String(id),
                    {
                        x: rightX,
                        y,
                    }
                );
            });


            // Draw edges first.
            const edgeGroup = svgElement("g", {
                class: "network-edges",
                "stroke-width": 1.2,
            });


            edges.forEach((edge) => {
                const user = userPositions.get(
                    String(edge.userId)
                );

                const movie = moviePositions.get(
                    String(edge.movieId)
                );

                if (!user || !movie) return;

                const ratingNorm = Math.min(
                    Math.max(number(edge.rating, 3) / 5, 0.2),
                    1
                );

                edgeGroup.appendChild(
                    svgElement("line", {
                        x1: user.x,
                        y1: user.y,

                        x2: movie.x,
                        y2: movie.y,

                        stroke: "#8fb2ff",
                        opacity: (0.18 + ratingNorm * 0.34).toFixed(2),
                    })
                );
            });


            svg.appendChild(edgeGroup);


            // Draw user and movie nodes with readable labels.
            const nodeGroup = svgElement("g", {
                class: "network-nodes",
            });


            userNodes.forEach((user) => {
                const position = userPositions.get(
                    String(user.userId)
                );

                if (!position) return;

                const circle = svgElement("circle", {
                    cx: position.x,
                    cy: position.y,

                    r: 5,

                    fill: "#9a7cff",
                });

                const title = svgElement("title");
                title.textContent = `User ${user.userId}`;
                circle.appendChild(title);

                const label = svgElement("text", {
                    x: position.x - 10,
                    y: position.y + 3.5,
                    "text-anchor": "end",
                    fill: "#a7afc3",
                    "font-size": isNarrow ? 9 : 11,
                });
                label.textContent = `User ${user.userId}`;

                nodeGroup.append(circle, label);
            });


            movieNodes.forEach((movie) => {
                const id = getMovieId(movie);

                const position = moviePositions.get(
                    String(id)
                );

                if (!position) return;

                const movieGroup = svgElement("g", {
                    style: "cursor: pointer;",
                    tabindex: "0",
                    role: "button",
                    "aria-label": `Open details for ${getTitle(movie)}`,
                });

                const circle = svgElement("circle", {
                    cx: position.x,
                    cy: position.y,

                    r: 4.5,

                    fill: "#65d8f0",
                });

                const title = svgElement("title");
                title.textContent = getTitle(movie);
                circle.appendChild(title);

                const label = svgElement("text", {
                    x: position.x + 10,
                    y: position.y + 3.5,
                    "text-anchor": "start",
                    fill: "#d9e2ff",
                    "font-size": isNarrow ? 9 : 11,
                });
                label.textContent = truncateLabel(
                    getTitle(movie),
                    isNarrow ? 16 : 28
                );

                movieGroup.addEventListener("click", () => {
                    openDetail(id);
                });

                movieGroup.addEventListener("keydown", (event) => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openDetail(id);
                    }
                });

                movieGroup.append(circle, label);
                nodeGroup.appendChild(movieGroup);
            });


            svg.appendChild(nodeGroup);


            // Draw column headers.
            const labels = svgElement("g", {
                class: "network-labels",

                fill: "#ad9cff",

                "font-size": 10.5,
                "letter-spacing": "0.12em",
            });


            const userLabel = svgElement("text", {
                x: leftX,
                y: 20,

                "text-anchor": "middle",

                "font-weight": "700",
            });

            userLabel.textContent = "USERS";


            const movieLabel = svgElement("text", {
                x: rightX,
                y: 20,

                "text-anchor": "middle",

                "font-weight": "700",
            });

            movieLabel.textContent = "MOVIES";


            labels.append(userLabel, movieLabel);

            svg.appendChild(labels);


            state.networkLoaded = true;
            state.networkRenderedWidth = width;


            setText(
                "#network-stats-bar",
                `${userNodes.length} users · ${movieNodes.length} movies · ${edges.length} sampled edges`
            );


            setText(
                "#network-note",

                data.note ||
                `Showing up to ${userNodes.length} users, ` +
                `${movieNodes.length} movies, and their available interactions. ` +
                "This is a sample view of the network."
            );

        } catch (error) {
            if (requestId !== state.networkRequestId) {
                return;
            }

            console.error(
                "Unable to load network:",
                error
            );

            setText(
                "#network-stats-bar",
                "Network unavailable"
            );

            setText(
                "#network-note",
                "Unable to load the network. Check that the Flask server and /api/network route are working."
            );

            graph.innerHTML = "";
        }
    }


    function setupResearch() {
        const refreshButton =
            $("#refresh-network");

        if (refreshButton) {
            refreshButton.addEventListener(
                "click",
                () => {
                    state.networkLoaded = false;

                    loadNetwork();
                }
            );
        }
    }


    // =========================================================
    // 17. INITIALISATION
    // =========================================================

    async function init() {
        setupNavigation();

        setupExplore();

        setupDetails();

        setupRecommendations();

        setupResearch();

        attachMovieCardKeyboard();


        // Load movie data and stats first.
        await loadMovies();

        await loadStats();

        loadUsers();


        // Populate genre filter using loaded dataset.
        const genreFilter = $("#genre-filter");

        if (genreFilter) {
            const currentValue =
                genreFilter.value;


            const genres = [
                ...new Set(
                    state.movies.flatMap(
                        (movie) => getGenres(movie)
                    )
                ),
            ].sort(
                (a, b) => a.localeCompare(b)
            );


            const existingOptions = new Set(
                Array.from(genreFilter.options)
                    .map((option) => option.value)
            );


            genres.forEach((genre) => {
                if (existingOptions.has(genre)) {
                    return;
                }

                const option =
                    document.createElement("option");

                option.value = genre;
                option.textContent = genre;

                genreFilter.appendChild(option);
            });


            if (genres.includes(currentValue)) {
                genreFilter.value = currentValue;
            }
        }


        // Respect the active page in HTML.
        const initialView =
            $(".view.active")?.id || "home";

        showView(initialView, {
            keepScroll: true,
        });
    }


    // =========================================================
    // 18. START APPLICATION
    // =========================================================

    document.addEventListener(
        "DOMContentLoaded",
        init
    );

})();
