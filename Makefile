.PHONY: help data ingest api web dev up down logs warm clean

RETRACTION_CSV_URL ?= https://api.labs.crossref.org/data/retractionwatch?$(USER_EMAIL)

help:
	@echo "make data     Download the Retraction Watch CSV into data/"
	@echo "make ingest   Load the CSV into Postgres and map DOIs to OpenAlex IDs"
	@echo "make api      Run the API locally on :8000"
	@echo "make web      Run the frontend locally on :3000"
	@echo "make up       docker compose up --build"
	@echo "make down     docker compose down"
	@echo "make warm     Pre-cache the demo papers"
	@echo "make findings Run the bulk cohort analysis and write data/findings/"

# Crossref publishes the Retraction Watch database openly (CC0). The endpoint
# wants a contact address as the query string.
data:
	@mkdir -p data
	@test -n "$(USER_EMAIL)" || (echo "Set USER_EMAIL=you@example.com" && exit 1)
	curl -L "$(RETRACTION_CSV_URL)" -o data/retraction_watch.csv
	@wc -l data/retraction_watch.csv

ingest:
	cd api && python scripts/ingest.py

api:
	cd api && uvicorn ghostcite.api:app --reload --port 8000

web:
	cd web && npm run dev

warm:
	cd api && python scripts/warm_cache.py

findings:
	cd api && python scripts/bulk_analysis.py --anchor 10.1016/S0140-6736(20)31180-6 --limit 253

up:
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f

clean:
	find . -name __pycache__ -type d -prune -exec rm -rf {} +
