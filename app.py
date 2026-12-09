
from flask import Flask, jsonify, render_template, request
from pathlib import Path
from collections import defaultdict, Counter
import csv
import math
import os

BASE = Path(__file__).resolve().parent
DATA = BASE / "data"

app = Flask(__name__)

# =========================================================
# Dataset storage
# =========================================================

ratings = defaultdict(dict)
positive = defaultdict(set)
movie_users = defaultdict(set)
movie_ratings = defaultdict(list)

user_ids = set()
movie_ids = set()
rated_movie_ids = set()
movie_meta = {}


def load_data():
    """Load training ratings and the complete movie metadata catalogue."""

    train_path = DATA / "train.csv"
    movies_path = DATA / "movies.csv"

    if not train_path.exists():
        raise RuntimeError(
            "data/train.csv is missing. "
            "Expected columns: userId,movieId,rating."
        )

    # Load training ratings.
    with train_path.open(newline="", encoding="utf-8-sig") as file:
        for row in csv.DictReader(file):
            try:
                user_id = int(row["userId"])
                movie_id = int(row["movieId"])
                rating = float(row["rating"])
            except (KeyError, TypeError, ValueError):
                continue

            if not math.isfinite(rating):
                continue

            ratings[user_id][movie_id] = rating
            user_ids.add(user_id)
            rated_movie_ids.add(movie_id)
            movie_ids.add(movie_id)
            movie_ratings[movie_id].append(rating)

            # Ratings >= 4.0 count as positive interactions.
            if rating >= 4.0:
                positive[user_id].add(movie_id)
                movie_users[movie_id].add(user_id)

    # Load all movie metadata, including movies without training ratings.
    if movies_path.exists():
        with movies_path.open(newline="", encoding="utf-8-sig") as file:
            for row in csv.DictReader(file):
                try:
                    movie_id = int(row["movieId"])
                except (KeyError, TypeError, ValueError):
                    continue

                movie_meta[movie_id] = {
                    "title": row.get("title") or f"Movie {movie_id}",
                    "genres": (row.get("genres") or "").replace("|", ", "),
                }

                movie_ids.add(movie_id)

    print(
        f"Loaded {len(user_ids)} users, "
        f"{len(movie_ids)} catalogue movies, "
        f"{len(rated_movie_ids)} movies with training ratings, "
        f"{sum(len(items) for items in ratings.values())} ratings."
    )


# =========================================================
# Movie information
# =========================================================

def movie_info(movie_id):
    """Return metadata and training-set rating statistics."""

    metadata = movie_meta.get(movie_id, {})
    values = movie_ratings.get(movie_id, [])

    return {
        "movieId": movie_id,
        "title": metadata.get("title", f"Movie {movie_id}"),
        "genres": metadata.get("genres", "Genre metadata not loaded"),
        "avgRating": round(sum(values) / len(values), 2) if values else 0,
        "ratingCount": len(values),
    }


def genre_set(movie_id):
    """Return normalised genres for a movie."""

    raw = movie_meta.get(movie_id, {}).get("genres", "")
    return {
        genre.strip()
        for genre in raw.split(",")
        if genre.strip() and genre.strip() != "(no genres listed)"
    }


# =========================================================
# Content-based similar movies
# =========================================================

def find_similar_movies(movie_id, limit=10):
    """
    Rank movies by genre Jaccard similarity.

    Average rating and rating count are small tie-breaker signals.
    The score is not a predicted rating or probability.
    """

    if movie_id not in movie_ids:
        return []

    target_genres = genre_set(movie_id)

    if not target_genres:
        return []

    candidates = []

    for candidate_id in movie_ids:
        if candidate_id == movie_id:
            continue

        candidate_genres = genre_set(candidate_id)

        if not candidate_genres:
            continue

        shared = sorted(target_genres & candidate_genres)

        # Only return movies sharing at least one genre.
        if not shared:
            continue

        union = target_genres | candidate_genres
        genre_score = len(shared) / len(union) if union else 0.0

        info = movie_info(candidate_id)
        average = info["avgRating"]
        count = info["ratingCount"]

        rating_signal = min(average / 5.0, 1.0) if average > 0 else 0.0
        count_signal = min(math.log10(count + 1) / 3.0, 1.0)

        evidence = rating_signal * 0.65 + count_signal * 0.35
        score = genre_score * 0.85 + evidence * 0.15

        info.update({
            "similarityScore": round(score, 4),
            "genreSimilarity": round(genre_score, 4),
            "sharedGenres": shared,
            "reason": "Shares genres: " + ", ".join(shared),
        })

        candidates.append(info)

    candidates.sort(
        key=lambda item: (
            item["similarityScore"],
            item["genreSimilarity"],
            item["ratingCount"],
        ),
        reverse=True,
    )

    return candidates[:limit]


# =========================================================
# User similarity
# =========================================================

def cosine_users(user_a, user_b):
    """
    Cosine similarity based on binary positive-interaction sets,
    not the users' original numeric ratings.
    """

    positive_a = positive[user_a]
    positive_b = positive[user_b]

    if not positive_a or not positive_b:
        return 0.0

    intersection = len(positive_a & positive_b)

    if intersection == 0:
        return 0.0

    denominator = math.sqrt(len(positive_a) * len(positive_b))

    return intersection / denominator if denominator else 0.0


# =========================================================
# Collaborative-filtering recommendation baseline
# =========================================================

def recommend(user_id, limit=10):
    """
    Generate recommendations using user-based collaborative
    filtering, followed by a popularity fallback.

    The score is not a predicted personal rating or probability.
    """

    if user_id not in ratings:
        return [], "unknown_user"

    seen_movies = set(ratings[user_id])
    similarities = []

    for other_user in user_ids:
        if other_user == user_id:
            continue

        similarity = cosine_users(user_id, other_user)

        if similarity > 0:
            similarities.append((similarity, other_user))

    similarities.sort(reverse=True)
    neighbours = similarities[:40]

    scores = defaultdict(float)
    support = defaultdict(int)

    # Aggregate similarity weights for unseen positively rated movies.
    for similarity, other_user in neighbours:
        for movie_id in positive[other_user]:
            if movie_id in seen_movies:
                continue

            scores[movie_id] += similarity
            support[movie_id] += 1

    if scores:
        max_score = max(scores.values()) or 1.0

        ranked_movies = sorted(
            scores,
            key=lambda candidate_id: (
                scores[candidate_id] / max_score,
                support[candidate_id],
                len(movie_users[candidate_id]),
            ),
            reverse=True,
        )

        method = "user-based collaborative filtering"
    else:
        ranked_movies = []
        method = "popularity fallback"

    # Popularity fallback uses movies with training ratings.
    popular_movies = sorted(
        (
            candidate_id
            for candidate_id in rated_movie_ids
            if candidate_id not in seen_movies
        ),
        key=lambda candidate_id: (
            len(movie_users[candidate_id]),
            len(movie_ratings[candidate_id]),
        ),
        reverse=True,
    )

    chosen_movies = []
    chosen_set = set()

    for candidate_id in ranked_movies + popular_movies:
        if candidate_id in seen_movies or candidate_id in chosen_set:
            continue

        chosen_movies.append(candidate_id)
        chosen_set.add(candidate_id)

        if len(chosen_movies) >= limit:
            break

    max_score = max(scores.values()) if scores else 1.0
    results = []

    for rank, candidate_id in enumerate(chosen_movies, start=1):
        item = movie_info(candidate_id)
        supporting_users = support.get(candidate_id, 0)

        if supporting_users > 0:
            reason = (
                f"Recommended because {supporting_users} similar user(s) "
                "rated this movie 4.0 or above."
            )
            basis = "similar_users"
        else:
            reason = (
                "Suggested by the popularity fallback, based on positive "
                "interactions and rating counts in the training dataset."
            )
            basis = "popularity"

        item.update({
            "rank": rank,
            "score": round(scores.get(candidate_id, 0.0) / max_score, 4)
            if scores else 0.0,
            "supportingUsers": supporting_users,
            "reason": reason,
            "recommendationBasis": basis,
        })

        results.append(item)

    return results, method


# Load the dataset at application startup.
load_data()


# =========================================================
# Web page
# =========================================================

@app.get("/")
def home():
    return render_template("index.html")


# =========================================================
# Health endpoint
# =========================================================

@app.get("/api/health")
def health():
    return jsonify({
        "status": "ok",
        "users": len(user_ids),
        "movies": len(movie_ids),
        "moviesWithTrainingRatings": len(rated_movie_ids),
        "ratings": sum(len(items) for items in ratings.values()),
        "movieMetadataLoaded": bool(movie_meta),
    })


# =========================================================
# Dataset statistics
# =========================================================

@app.get("/api/stats")
def stats():
    number_users = len(user_ids)
    number_movies = len(movie_ids)
    number_ratings = sum(len(items) for items in ratings.values())

    possible_ratings = number_users * number_movies
    density = number_ratings / possible_ratings if possible_ratings else 0

    return jsonify({
        "users": number_users,
        "movies": number_movies,
        "ratings": number_ratings,
        "positiveInteractions": sum(len(items) for items in positive.values()),
        "density": round(density, 6),
        "sparsity": round(1 - density, 6),
        "movieMetadataLoaded": bool(movie_meta),
    })


# =========================================================
# User list
# =========================================================

@app.get("/api/users")
def users():
    query = request.args.get("q", "").strip()
    ids = sorted(user_ids)

    if query.isdigit():
        ids = [user_id for user_id in ids if query in str(user_id)]

    return jsonify([
        {
            "userId": user_id,
            "ratedMovies": len(ratings[user_id]),
            "likedMovies": len(positive[user_id]),
        }
        for user_id in ids[:100]
    ])


# =========================================================
# Movie search and listing
# =========================================================

@app.get("/api/movies")
def movies():
    query = request.args.get("q", "").strip().lower()

    try:
        limit = int(request.args.get("limit", "24"))
    except ValueError:
        limit = 24

    try:
        offset = int(request.args.get("offset", "0"))
    except ValueError:
        offset = 0

    # Allow the frontend to request the full MovieLens small catalogue.
    limit = min(max(limit, 1), 10000)
    offset = max(offset, 0)

    ids = list(movie_ids)

    if query:
        if query.isdigit():
            ids = [
                movie_id for movie_id in ids
                if query in str(movie_id)
            ]
        else:
            ids = [
                movie_id for movie_id in ids
                if (
                    query in movie_meta.get(movie_id, {}).get("title", "").lower()
                    or query in movie_meta.get(movie_id, {}).get("genres", "").lower()
                )
            ]

    ids.sort(
        key=lambda movie_id: (
            len(movie_users[movie_id]),
            len(movie_ratings[movie_id]),
            movie_meta.get(movie_id, {}).get("title", "").lower(),
        ),
        reverse=True,
    )

    total = len(ids)
    page_ids = ids[offset:offset + limit]

    return jsonify({
        "movies": [movie_info(movie_id) for movie_id in page_ids],
        "total": total,
        "limit": limit,
        "offset": offset,
    })


# =========================================================
# Similar movies endpoint
# =========================================================

@app.get("/api/similar/<int:movie_id>")
def similar_movies(movie_id):
    try:
        limit = int(request.args.get("limit", "10"))
    except ValueError:
        limit = 10

    limit = min(max(limit, 1), 10)

    if movie_id not in movie_ids:
        return jsonify({"error": "Movie ID not found."}), 404

    items = find_similar_movies(movie_id, limit)

    return jsonify({
        "movieId": movie_id,
        "count": len(items),
        "recommendations": items,
        "method": "content-based genre similarity",
        "note": (
            "Movies are ranked mainly by genre overlap, with rating evidence "
            "used as a smaller supporting signal. Similarity scores are not "
            "predicted ratings or probabilities."
        ),
    })


# =========================================================
# Recommendations endpoint
# =========================================================

@app.get("/api/recommend/<int:user_id>")
def recommendations(user_id):
    try:
        limit = int(request.args.get("limit", "10"))
    except ValueError:
        limit = 10

    limit = min(max(limit, 1), 50)
    items, method = recommend(user_id, limit)

    if method == "unknown_user":
        return jsonify({
            "error": "User ID not found in the training data."
        }), 404

    return jsonify({
        "userId": user_id,
        "method": method,
        "count": len(items),
        "recommendations": items,
        "note": (
            "Recommendations are generated from the included training "
            "interactions. The score is a normalized collaborative-filtering "
            "score, not a predicted rating or probability. Average ratings "
            "describe historical training-set ratings. This public demo does "
            "not claim to run the original BiNE model."
        ),
    })


# =========================================================
# Research network sample
# =========================================================

@app.get("/api/network")
def network_sample():
    """Return a bounded sample of actual training interactions."""

    try:
        user_limit = min(max(int(request.args.get("users", "14")), 2), 30)
        movie_limit = min(max(int(request.args.get("movies", "18")), 2), 40)
        edge_limit = min(max(int(request.args.get("edges", "55")), 1), 100)
    except ValueError:
        user_limit, movie_limit, edge_limit = 14, 18, 55

    selected_users = sorted(
        user_ids,
        key=lambda user_id: len(ratings[user_id]),
        reverse=True,
    )[:user_limit]

    candidate_edges = []
    movie_counts = Counter()

    for user_id in selected_users:
        for movie_id, rating in ratings[user_id].items():
            candidate_edges.append({
                "userId": user_id,
                "movieId": movie_id,
                "rating": rating,
            })
            movie_counts[movie_id] += 1

    selected_movies = {
        movie_id
        for movie_id, _ in movie_counts.most_common(movie_limit)
    }

    filtered_edges = [
        edge for edge in candidate_edges
        if edge["movieId"] in selected_movies
    ]

    filtered_edges.sort(
        key=lambda edge: (
            edge["rating"],
            edge["userId"],
            edge["movieId"],
        ),
        reverse=True,
    )

    filtered_edges = filtered_edges[:edge_limit]

    used_users = {edge["userId"] for edge in filtered_edges}
    used_movies = {edge["movieId"] for edge in filtered_edges}

    return jsonify({
        "users": [{"userId": user_id} for user_id in sorted(used_users)],
        "movies": [
            {"movieId": movie_id, **movie_info(movie_id)}
            for movie_id in sorted(used_movies)
        ],
        "edges": filtered_edges,
        "note": (
            "Sampled actual rating interactions from data/train.csv; "
            "this is not the complete graph."
        ),
    })


# =========================================================
# User rating history
# =========================================================

@app.get("/api/history/<int:user_id>")
def history(user_id):
    if user_id not in ratings:
        return jsonify({"error": "User ID not found."}), 404

    items = [
        {
            "rating": rating,
            **movie_info(movie_id),
        }
        for movie_id, rating in sorted(
            ratings[user_id].items(),
            key=lambda pair: pair[1],
            reverse=True,
        )[:30]
    ]

    return jsonify({
        "userId": user_id,
        "ratedCount": len(ratings[user_id]),
        "likedCount": len(positive[user_id]),
        "history": items,
    })


# =========================================================
# Start Flask
# =========================================================

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=False)
