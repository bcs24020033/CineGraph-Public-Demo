# CineGraph — Public Movie Recommendation Demo

A standalone Flask web application providing an interactive public demonstration of the **CineGraph** movie recommendation prototype. It serves a responsive Liquid Glass web interface and a read-only REST API backed by a MovieLens Latest Small training split (`80,668` ratings across `610` users and `9,742` catalogue titles).

---

## Features

- **Catalogue Search & Discovery**: Search and browse all `9,742` MovieLens titles by title, genre, or movie ID.
- **Personalized User Recommendations**: Select any MovieLens user profile (`1–610`) to generate Top-N movie recommendations excluding already-seen movies.
- **Content-Based Similar Movies**: Find related movies ranked by genre Jaccard similarity with lightweight rating-support tie-breaking.
- **User Rating History**: Inspect a selected user's highest-rated historical training movies and rating counts.
- **Sampled Bipartite Interaction Graph**: View a bounded, interactive native inline SVG subgraph of real historical user–movie rating edges from `data/train.csv`.
- **Dataset & Service Telemetry**: Live `/api/health` and `/api/stats` endpoints reporting catalogue coverage, positive interaction counts, density, and sparsity.

---

## Research Integrity & Offline Experiment Separation

This public web application is an **online demonstration prototype** kept strictly separate from the offline CineGraph Final Year Project thesis experiments:

- **Online Demo Algorithm (Implemented Here)**:
  - User recommendations (`/api/recommend/<user_id>`): Binary positive-rating (`rating >= 4.0`) **User-based Cosine Collaborative Filtering** over the top-40 most similar users, backed by an **Item Popularity fallback**, excluding all movies already rated by the target user.
  - Similar movies (`/api/similar/<movie_id>`): **Genre-based Jaccard similarity** (`0.85` genre overlap + `0.15` rating/count support).
  - Data source: In-memory `data/train.csv` (`80,668` ratings) and `data/movies.csv` (`9,742` titles). Holdout test data is excluded from this deployment.
- **Offline Thesis Experiments (Not Deployed Here)**:
  - The offline thesis study evaluates five models (Item Popularity, CAR-based Local Community Paradigm, User Cosine CF, BiNE-inspired BPR, and **Hybrid V1**) on a separate chronological Split B (`80,896` train / `19,940` test).
  - **This online website does NOT run Hybrid V1, CAR/LCP, or canonical/BiNE-inspired BPR**, does not support authentication, Firebase/Firestore, or live rating submission, and uses its SVG panel strictly to illustrate sampled historical training interactions rather than model-generated explanation pathways.

---

## Technology Stack

- **Backend**: Python (`3.11.9` pinned for Render), Flask (`3.1.0`), Gunicorn (`23.0.0`), Python standard library (`csv`, `collections`, `math`, `pathlib`, `os`)
- **Frontend**: Vanilla HTML5, CSS3, JavaScript (ES6+), native inline SVG (no React, no Cytoscape.js, no Node.js build step)
- **Data Storage**: Local CSV files (`data/train.csv`, `data/movies.csv`) loaded into memory on startup (`~1.3 s` load time, `~20 MB` traced Python heap)

---

## Run Locally

Python 3.10+ is recommended (`3.11.9` verified).

```bash
# 1. Create and activate a virtual environment
python -m venv .venv

# Windows PowerShell
.venv\Scripts\Activate.ps1

# macOS / Linux
source .venv/bin/activate

# 2. Install dependencies
pip install -r requirements.txt

# 3. Start the Flask application
python app.py
```

Open `http://127.0.0.1:5000` in your browser (or set `PORT` to bind a different port).

---

## Deploy Publicly on Render

1. Push the contents of this standalone repository to GitHub (keeping `app.py`, `requirements.txt`, `render.yaml`, `Procfile`, `data/`, `templates/`, and `static/` at the repository root).
2. In the Render Dashboard, select **New + → Blueprint** and connect your GitHub repository.
3. Render automatically reads `render.yaml`:
   - **Runtime**: Python (`PYTHON_VERSION=3.11.9`)
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 120`
   - **Health Check Path**: `/api/health`
   - **Plan**: `free` (note: free-tier services spin down after 15 minutes of inactivity and wake in ~30–50 s on the first request)
4. Once live, verify `GET /api/health` returns `200 OK` JSON with `"status": "ok"`.

---

## API Endpoints

All 9 routes are read-only HTTP `GET` endpoints:

| Method & Route | Query Parameters | Description |
| :--- | :--- | :--- |
| `GET /` | — | Serves the CineGraph single-page web application (`templates/index.html`). |
| `GET /api/health` | — | Service health check returning loaded user, movie, rated-movie, and rating counts. |
| `GET /api/stats` | — | Training dataset summary statistics (users, movies, ratings, positive interactions, density, sparsity). |
| `GET /api/users` | `q` (optional user ID prefix) | Lists up to 100 MovieLens user profiles with rated and liked (`>= 4.0`) movie counts. |
| `GET /api/movies` | `q`, `limit` (`1–10000`, default `24`), `offset` (default `0`) | Searches and paginates the `9,742`-movie catalogue sorted by positive support and title. |
| `GET /api/similar/<movie_id>` | `limit` (`1–10`, default `10`) | Returns content-based similar movies using genre Jaccard overlap plus rating-support weighting. |
| `GET /api/recommend/<user_id>` | `limit` (`1–50`, default `10`) | Returns Top-N recommendations via top-40 User Cosine CF with Item Popularity fallback (excludes seen movies). |
| `GET /api/network` | `users` (`2–30`, default `14`), `movies` (`2–40`, default `18`), `edges` (`1–100`, default `55`) | Returns a bounded, deterministic sample of real historical training edges for the SVG graph panel. |
| `GET /api/history/<user_id>` | — | Returns up to 30 highest-rated historical training movies and summary counts for a user. |

---

## Dataset Attribution & Usage License

The dataset files included in this repository (`data/train.csv` and `data/movies.csv`) are derived from the **MovieLens Latest Small (`ml-latest-small`)** dataset created and distributed by the **GroupLens Research Group** at the **University of Minnesota** (<https://grouplens.org/datasets/movielens/>).

### Citation

> F. Maxwell Harper and Joseph A. Konstan. 2015. *The MovieLens Datasets: History and Context*. ACM Transactions on Interactive Intelligent Systems (TiiS), 5(4), Article 19, 19:1–19:19. <https://doi.org/10.1145/2827872>

### MovieLens Usage & Redistribution Conditions

In accordance with the original MovieLens `ml-latest-small` Usage License (`README.txt`), the included dataset files and transformations are redistributed under the exact same conditions:

- **Non-Commercial Research & Educational Use Only**: The dataset may be used for research and educational purposes and may **not** be used for any commercial or revenue-bearing purposes without first obtaining permission from a faculty member of the GroupLens Research Project at the University of Minnesota.
- **Same License on Redistribution**: Redistribution of the dataset, including transformations, is permitted only under these same GroupLens usage license conditions.
- **Acknowledgement**: Publications or derivative works using this dataset must acknowledge its use by citing Harper & Konstan (2015) above.
- **No Implied Endorsement**: Users may not state or imply any endorsement from the University of Minnesota or the GroupLens Research Group.
- **No Warranty ("As Is")**: Neither the University of Minnesota nor any of the researchers involved guarantees the correctness of the data, its suitability for any particular purpose, or the validity of results based on its use. All dataset files and associated scripts are provided **"as is"** without warranty of any kind, either expressed or implied, and in no event shall the University of Minnesota, its affiliates, or its employees be liable for any damages arising from their use.
