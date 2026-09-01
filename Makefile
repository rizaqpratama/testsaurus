.DEFAULT_GOAL := help

# =============================================================================
# General
# =============================================================================
##@ General

.PHONY: help backend-migrate backend-baseline

help: ## Show this help message
	@awk 'BEGIN {FS = ":.*## "} /^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5); next } /^[a-zA-Z0-9_-]+:.*## / { printf "  \033[36m%-24s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

# =============================================================================
# Backend (database)
# =============================================================================
##@ Backend

backend-migrate: ## Run backend database migrations
	flyway -url="jdbc:postgresql://$$DB_HOST:$$DB_PORT/$$DB_NAME" \
		-user="$${DB_USER:-$$DB_USERNAME}" -password="$$DB_PASSWORD" \
		-locations="filesystem:backend/resources/sql" \
		-table="schema_version" migrate

backend-baseline: ## Record V1 as applied on an existing TypeORM-managed database
	flyway -url="jdbc:postgresql://$$DB_HOST:$$DB_PORT/$$DB_NAME" \
		-user="$${DB_USER:-$$DB_USERNAME}" -password="$$DB_PASSWORD" \
		-locations="filesystem:backend/resources/sql" \
		-table="schema_version" baseline -baselineVersion=1
