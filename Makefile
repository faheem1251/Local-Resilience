.PHONY: up down build test health balance node region database drill chaos demo backup restore logs monitor clean
up: build
	docker compose up -d --wait
down:
	docker compose down
build:
	docker compose build api-a1
test:
	bash scripts/demo.sh test
health:
	curl -fsS http://$$(docker compose port nginx 80)/health/live
	@echo
	curl -fsS http://$$(docker compose port nginx 80)/health/ready
	@echo
balance:
	@for i in $$(seq 12); do curl -fsSi http://$$(docker compose port nginx 80)/ | grep -i '^x-served-by' || exit 1; done
node region database drill chaos demo: build
	bash scripts/demo.sh $@
backup:
	docker compose exec -T backup sh /backup.sh create
restore:
	bash scripts/restore.sh "$(FILE)" "$(CONFIRM)"
logs:
	docker compose logs -f --tail=30
monitor:
	@echo http://$$(docker compose port prometheus 9090)
	@echo http://$$(docker compose port grafana 3000)/d/resilience
clean:
	@echo "$(PROJECT)" | grep -Eq '^lr-drill-[0-9a-f-]{36}$$'
	docker compose -p "$(PROJECT)" down -v --remove-orphans
