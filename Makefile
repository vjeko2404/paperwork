# `make up` is the way to run Paperwork: it passes your user id to the container so everything
# in the data folder stays owned by you, and creates that folder before Docker can (as root).

-include .env
DATA_PATH ?= ./data
export DOCKER_UID := $(shell id -u)
export DOCKER_GID := $(shell id -g)

.PHONY: up down logs ps api web

up:
	@mkdir -p $(DATA_PATH)
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f --tail 100

ps:
	docker compose ps

# Development: the API alone on http://127.0.0.1:5080 (same data folder), for use with `make web`.
api:
	@mkdir -p $(DATA_PATH)
	docker build --target base -t paperwork-api:dev .
	-docker rm -f paperwork-api-dev
	docker run -d --name paperwork-api-dev --user $(DOCKER_UID):$(DOCKER_GID) -p 127.0.0.1:5080:8080 \
		-v $(abspath $(DATA_PATH)):/data \
		-v $(or $(OPENROUTER_KEY_FILE),/dev/null):/run/secrets/openrouter_key:ro \
		-e OPENROUTER_API_KEY_FILE=/run/secrets/openrouter_key -e OPENROUTER_API_KEY=$(OPENROUTER_API_KEY) \
		-e EXCHANGE_RATE_URL=$(EXCHANGE_RATE_URL) \
		paperwork-api:dev

# Development: the web app with hot reload on http://localhost:5173, talking to `make api`.
web:
	cd web && npm install && npm run dev
