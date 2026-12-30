# https://clarkgrubb.com/makefile-style-guide
MAKEFLAGS += --warn-undefined-variables
SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DEFAULT_GOAL := pre-pr
.DELETE_ON_ERROR:
.SUFFIXES:

.PHONY: pre-pr
pre-pr: format lint typecheck test-unit

node_modules/.package-lock.json: package-lock.json
	@npm ci --ignore-scripts
	@npm run postinstall

.PHONY: clean
clean:
	@rm -rf node_modules out dist coverage test-results playwright-report

.PHONY: format
format: node_modules/.package-lock.json
	@npm run format:check

.PHONY: lint
lint: node_modules/.package-lock.json
	@npm run lint

.PHONY: typecheck
typecheck: node_modules/.package-lock.json
	@npm run typecheck

.PHONY: audit
audit:
	@found=$$({ npm audit --json || true; } | jq \
		--null-input \
		--raw-output \
		--rawfile ignore scripts/audit/ignore.txt \
		--from-file scripts/audit/highs.jq) || exit 1; \
	if [ -n "$$found" ]; then echo "$$found"; exit 1; fi

in_vm := $(wildcard /etc/xena/vm)
try_config_dir := $(CURDIR)/.maple-try
try_config_src := $(HOME)/.config/maple/config.json
try_max := 86400
try_poll := 60

ifneq ($(in_vm),)
vm_env := MAPLE_LOCAL_RUNNER=1 DISPLAY=$${DISPLAY:-:1}
try_env := $(vm_env)
export ELECTRON_GET_USE_PROXY := 1
else
vm_env :=
try_env := MAPLE_LOCAL_RUNNER=1
endif

.PHONY: run
run: node_modules/.package-lock.json
	@$(vm_env) npm run dev -- -- --ozone-platform=x11 \
	    $(dev_stderr)

# ponytail: drops one known Chromium line; widen only if another one gets as noisy.
dev_stderr := 2> >(grep --line-buffered -v 'Frame latency is negative' >&2)

.PHONY: try
try: node_modules/.package-lock.json
	@test -f $(try_config_src) || { \
	    echo 'make: create the Maple config this machine expects first; see README "Trying a branch"' >&2; \
	    echo 'make: looked for $(try_config_src)' >&2; \
	    exit 1; \
	}
	@mkdir -p $(try_config_dir)
	@cp $(try_config_src) $(try_config_dir)/config.json
	@rm -f $(try_config_dir)/expired
	@stop=$$(cat $(CURDIR)/scripts/try/stop.sh); \
	bash $(CURDIR)/scripts/try/expire.sh \
	    $$$$ \
	    $(try_config_dir) \
	    $(try_max) \
	    $(try_poll) & \
	watcher=$$!; \
	trap 'kill $$watcher 2>/dev/null || true; bash -c "$$stop" stop $(try_config_dir)' EXIT; \
	MAPLE_CONFIG_DIR=$(try_config_dir) \
	    TMUX_TMPDIR=$(try_config_dir) \
	    $(try_env) \
	    npm run dev -- -- --ozone-platform=x11 \
	    $(dev_stderr) \
	    || test -f $(try_config_dir)/expired \
	    || test ! -e $(CURDIR)/.git

.PHONY: try-clean
try-clean:
	@bash $(CURDIR)/scripts/try/stop.sh $(try_config_dir)
	@rm -rf $(try_config_dir)
	@echo 'make: nothing from make try is left'

vibe_dir := $(HOME)/Documents/code/wts/maple-vibe
vibe_branch := vibe
vibe_config_dir := $(HOME)/.config/maple
vibe_env := MAPLE_LOCAL_RUNNER=1

.PHONY: build
build: node_modules/.package-lock.json
	@npm run build

.PHONY: vibe-build
vibe-build:
	@bash $(CURDIR)/scripts/vibe/update.sh \
	    $(CURDIR) \
	    $(vibe_dir) \
	    $(vibe_branch)
	@MAPLE_CHANNEL=vibe $(MAKE) -C $(vibe_dir) build

.PHONY: vibe
vibe: vibe-build
	@MAPLE_CONFIG_DIR=$(vibe_config_dir) \
	    $(vibe_env) \
	    $(vibe_dir)/node_modules/electron/dist/electron \
	    $(vibe_dir) \
	    --ozone-platform=x11 \
	    $(dev_stderr)

.PHONY: test-all
test-all: test-unit test-live test-e2e

.PHONY: test-unit
test-unit: node_modules/.package-lock.json
	@npm run test

.PHONY: test-live
test-live: node_modules/.package-lock.json
	@npm run test:live

.PHONY: test-e2e
test-e2e: build
	@npx playwright test

app_dir := $(HOME)/.local/share/maple/app
apparmor_profile := /etc/apparmor.d/maple
login_shell := $(shell getent passwd $(USER) | cut -d: -f7)
apps_dir := $(HOME)/.local/share/applications

define launcher
@printf '%s\n' \
    '[Desktop Entry]' \
    'Type=Application' \
    'Name=$(2)' \
    'Exec=$(login_shell) -ic "$(3) exec $(app_dir)/maple --ozone-platform=x11"' \
    'Icon=$(HOME)/.local/share/icons/maple.png' \
    'StartupWMClass=maple' \
    'Terminal=false' \
    'Categories=Development;' \
    'Actions=open-release;' \
    '' \
    '[Desktop Action open-release]' \
    'Name=Open Release' \
    'Exec=$(login_shell) -ic "$(3) exec $(app_dir)/maple --ozone-platform=x11 --release"' \
    > $(apps_dir)/$(1).desktop
endef

.PHONY: package
package: build
	@npx electron-builder --linux dir

.PHONY: install
install: package
	@rm -rf $(app_dir)
	@mkdir -p $(dir $(app_dir))
	@cp -r dist/linux-unpacked $(app_dir)
	@rm -f $(HOME)/.local/bin/maple.AppImage
	@install \
	    -D \
	    -m 644 \
	    resources/maple.png \
	    $(HOME)/.local/share/icons/maple.png
	@mkdir -p $(apps_dir)
	@rm -f $(apps_dir)/maple.desktop
	$(call launcher,maple-vm,Maple (VM),MAPLE_CONFIG_DIR=$(HOME)/.config/maple-vm)
	$(call launcher,maple-host,Maple (H),MAPLE_LOCAL_RUNNER=1)
	@sed 's|@HOME@|$(HOME)|g' resources/apparmor/maple \
	    | cmp -s - $(apparmor_profile) \
	    || echo 'Run make install-apparmor: the AppArmor profile is missing or out of date.'

.PHONY: install-apparmor
install-apparmor:
	@sed \
	    's|@HOME@|$(HOME)|g' \
	    resources/apparmor/maple \
	    | sudo tee \
	    $(apparmor_profile) \
	    > /dev/null
	@sudo apparmor_parser \
	    -r \
	    $(apparmor_profile)
