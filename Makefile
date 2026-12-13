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

.PHONY: run
run: node_modules/.package-lock.json
	@npm run dev -- -- --ozone-platform=x11 \
	    $(dev_stderr)

try_config_dir := $(CURDIR)/.maple-try
try_config_src := $(HOME)/.config/maple-vm/config.json

# ponytail: drops one known Chromium line; widen only if another one gets as noisy.
dev_stderr := 2> >(grep --line-buffered -v 'Frame latency is negative' >&2)

.PHONY: try
try: node_modules/.package-lock.json
	@mkdir -p $(try_config_dir)
	@cp $(try_config_src) $(try_config_dir)/config.json
	@MAPLE_CONFIG_DIR=$(try_config_dir) \
	    TMUX_TMPDIR=$(try_config_dir) \
	    npm run dev -- -- --ozone-platform=x11 \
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
test-e2e: node_modules/.package-lock.json
	@npm run build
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
    > $(apps_dir)/$(1).desktop
endef

.PHONY: package
package: node_modules/.package-lock.json
	@npm run build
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
