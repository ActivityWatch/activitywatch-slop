.PHONY: build build-webui build-tauri run mirror test smoke pull-upstream

SLOP_PORT ?= 5688
TAURI_BIN := aw-tauri/src-tauri/target/debug/aw-tauri

build: build-webui build-tauri

build-webui:
	cd aw-webui && npm ci --no-audit --no-fund && $(MAKE) build

build-tauri:
	cd aw-tauri && npm ci --no-audit --no-fund && $(MAKE) src-tauri/icons/icon.png
	cd aw-tauri/src-tauri && cargo build

# Headless slop server + webui on :$(SLOP_PORT). Drop --daemon for the tray app.
run:
	AW_DISABLE_AUTO_UPDATE=1 $(TAURI_BIN) --daemon

mirror:
	python3 scripts/mirror-prod.py

test:
	cd aw-server-rust && cargo test --workspace --no-fail-fast
	cd aw-tauri/src-tauri && cargo test --no-fail-fast

# Start the built binary under an isolated HOME and check the slop identity.
smoke:
	scripts/smoke.sh $(TAURI_BIN)

MODULES := aw-server-rust aw-webui aw-tauri
pull-upstream:
	@for m in $(MODULES); do \
		git subtree pull --prefix=$$m https://github.com/ActivityWatch/$$m.git master -m "subtree: pull $$m from upstream master" || exit 1; \
	done
	git subtree pull --prefix=aw-webui/media https://github.com/ActivityWatch/media.git master -m "subtree: pull media from upstream master"
