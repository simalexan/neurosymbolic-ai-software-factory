# The container goals: build the image of vm/Dockerfile and run the workspace's goals inside it.
# The project stays on the host; the container only mounts it. CONTAINER.md explains each goal.
#
# As delivered, no goal that calls docker was ever run: Docker's daemon was not running where
# this file was written. Every goal was checked with `make -n`; `help`, `sandbox-probe` and the
# refusals were run. CONTAINER.md ("What was checked, and what was not") has the list.
#
# Written for GNU Make 3.81, the make of macOS: no $(file), no `!=`, no .ONESHELL, no
# .RECIPEPREFIX, no `define name =`.

.DEFAULT_GOAL := help

# $(CURDIR), and not the directory of this file taken from MAKEFILE_LIST: make splits that list
# at spaces, so a repository under a folder such as "My Projects" would mount the wrong paths.
# The price is that make must run in the repository root, which this refuses to get wrong.
ifeq ($(wildcard vm/Dockerfile),)
$(error Run make in the repository root, or with make -C <root>. There is no vm/Dockerfile in $(CURDIR))
endif
PROJECT := $(CURDIR)

HOST_ARCH := $(shell uname -m)
DOCKER_ARCH := $(if $(filter x86_64 amd64,$(HOST_ARCH)),amd64,$(if $(filter aarch64 arm64,$(HOST_ARCH)),arm64,$(HOST_ARCH)))
DOCKER_PLATFORM ?= linux/$(DOCKER_ARCH)
DOCKER_IMAGE_DIR ?= vm
DOCKER_IMAGE_NAME ?= simalexan/lean-gated-software-factory

# The image's user gets the id of whoever builds the image, so that on a Linux host the files
# the container writes on the mount belong to that person. Root's id cannot be given away.
HOST_UID := $(shell id -u)
BUILDER_UID ?= $(if $(filter 0,$(HOST_UID)),1000,$(HOST_UID))

# The paranoid level of the gate runs `lake check`, and Lake starts every kernel inside bwrap,
# which makes new namespaces and mounts a fresh /proc. Docker's defaults refuse both: its
# system-call filter refuses unshare and mount to a process without CAP_SYS_ADMIN, its AppArmor
# profile (on hosts that have AppArmor) refuses mount, and its masks over parts of /proc make
# the kernel refuse a new /proc inside a user namespace. Each option lifts one of the three
# whole: the whole filter, the whole profile, every mask. CONTAINER.md says what that gives up.
# They come from reading Docker's documentation and Lake's source; they were not run.
# `make check-sandbox` tests them in one short run. If it fails, try
# DOCKER_SANDBOX_OPTS=--privileged. With DOCKER_SANDBOX_OPTS= (empty) the container has
# Docker's defaults, and the paranoid level is red inside it.
DOCKER_SANDBOX_OPTS ?= --security-opt seccomp=unconfined --security-opt apparmor=unconfined --security-opt systempaths=unconfined

# A terminal for the goals that run make in the container, so that Ctrl-C reaches the tests.
# A terminal turns every line end into CR LF: set DOCKER_TTY= when the output is compared or stored.
DOCKER_TTY ?= -t

# The project is mounted at its own path, so a path means the same thing on both sides.
DOCKER_RUN = docker run --rm \
	--platform $(DOCKER_PLATFORM) \
	$(DOCKER_SANDBOX_OPTS) \
	-v "$(PROJECT):$(PROJECT)" \
	-e PROJECT="$(PROJECT)" \
	-v "$(PROJECT)/.claude-home:/builder/.claude" \
	-e CLAUDE_CONFIG_DIR=/builder/.claude \
	-w "$(PROJECT)/workspace"

MAKE_IN_CONTAINER = $(DOCKER_RUN) --entrypoint /usr/bin/make $(DOCKER_TTY) $(DOCKER_IMAGE_NAME)

# The arguments Lake 5.0.0 gives bwrap for each kernel of `lake check --from-export`, in Lake's
# order, without the read-only binds of the export file, the kernel and the toolchain
# (Lake/CLI/Check.lean in the toolchain's sources: buildSandboxArgs, forbiddenPaths,
# runExternalKernel). A copy: when Lake changes its arguments, this probe says less than it seems to.
BWRAP_AS_LAKE := --ro-bind / / --tmpfs /home --tmpfs /root --tmpfs /run/user --tmpfs /tmp \
	--dir /tmp/home --dev /dev --proc /proc --clearenv --tmpfs /run --tmpfs /var \
	--setenv LEAN_ABORT_ON_PANIC 1 --setenv HOME /tmp/home \
	--unshare-all --die-with-parent --new-session --chdir /tmp

# Where the gate's Lake finds bwrap: the gate starts Lake with PATH=<elan>/bin:/usr/bin:/bin,
# so a bwrap anywhere else on your PATH is one the gate never sees.
BWRAP_SEARCH_PATH ?= /usr/bin:/bin

.PHONY: help docker-image init test test-lean factory-final-gate shell claude root \
	check-sandbox sandbox-probe require-image

help: ## Show the goals and what each one does
	@awk 'BEGIN { FS = ":.*## " } /^[a-zA-Z_-]+:.*## / { printf "  %-20s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

docker-image: ## Build the image from vm/Dockerfile, with the Lean toolchain that workspace/lean-toolchain pins
	@test -s workspace/lean-toolchain || { echo "workspace/lean-toolchain is missing or empty, so the image would hold no Lean" >&2; exit 1; }
	docker build --platform $(DOCKER_PLATFORM) \
		--build-arg "LEAN_TOOLCHAIN=$$(cat workspace/lean-toolchain)" \
		--build-arg "BUILDER_UID=$(BUILDER_UID)" \
		-t $(DOCKER_IMAGE_NAME) $(DOCKER_IMAGE_DIR)

init: docker-image | .claude-home ## Build the image, then run `make init` in workspace/ inside the container
	$(MAKE_IN_CONTAINER) $@

test: require-image | .claude-home ## Run `make test` in workspace/ inside the container: the fast tooling tests
	$(MAKE_IN_CONTAINER) $@

test-lean: require-image | .claude-home ## Run `make test-lean` in workspace/ inside the container: the tests that run Lean
	$(MAKE_IN_CONTAINER) $@

factory-final-gate: require-image | .claude-home ## Run `make factory-final-gate` in workspace/ inside the container: every frozen component, both gates, paranoid
	$(MAKE_IN_CONTAINER) $@

shell: require-image | .claude-home ## Open an interactive bash in the container, in workspace/
	$(DOCKER_RUN) -it $(DOCKER_IMAGE_NAME)

claude: require-image | .claude-home ## Start Claude Code in the container, in workspace/ (passes ANTHROPIC_API_KEY when it is set)
	$(DOCKER_RUN) -e ANTHROPIC_API_KEY --entrypoint /bin/bash -it $(DOCKER_IMAGE_NAME) -ic claude

root: require-image ## Open a root shell in a new container without the project, to try a system change before it goes into vm/Dockerfile
	docker run --rm -u 0 --platform $(DOCKER_PLATFORM) -it $(DOCKER_IMAGE_NAME)

check-sandbox: require-image | .claude-home ## Run sandbox-probe inside the container: can bwrap start there the way `lake check` starts it?
	$(MAKE_IN_CONTAINER) -C "$(PROJECT)" sandbox-probe

sandbox-probe: ## Linux only, no docker: start bwrap on this machine with the arguments `lake check` gives it
	@PATH="$(BWRAP_SEARCH_PATH)" command -v bwrap > /dev/null 2>&1 || { echo "FAIL sandbox-probe: no bwrap in $(BWRAP_SEARCH_PATH), where the gate looks for it. Install bubblewrap; it needs Linux" >&2; exit 1; }
	@env -i "$$(PATH="$(BWRAP_SEARCH_PATH)" command -v bwrap)" $(BWRAP_AS_LAKE) -- /bin/true || { echo "FAIL sandbox-probe: bwrap could not start with the arguments of lake check, so the paranoid level of the gate is red on this machine" >&2; exit 1; }
	@echo "ok sandbox-probe: bwrap started with the arguments of lake check"

# The image is never pulled: it exists only where `make init` or `make docker-image` built it.
require-image:
	@docker image inspect $(DOCKER_IMAGE_NAME) > /dev/null 2>&1 || { echo "No image $(DOCKER_IMAGE_NAME) on this machine, or docker is not running. Run make init first" >&2; exit 1; }

# Made before the first `docker run`, so that it belongs to the person and not to root.
.claude-home:
	mkdir -p $@
