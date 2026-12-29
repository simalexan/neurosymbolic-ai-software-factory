# The workspace's goals: `make help` lists them.
#
# This file decides nothing. Every goal starts one of the kit's tools under factory/bin
# and passes on what the tool answered; a verdict is the line `VERDICT green` or `VERDICT red`
# that gate.ts prints, never the fact that make came back.
#
# Run it from this folder. GNU Make 3.81 or later; the recipes are POSIX sh; Node 24 on the PATH.
# The goal names build, evidence, check-spec, freeze, kit-freeze, factory-proof-gate,
# factory-evidence-gate, factory-connect-gate, observed-rerun and factory-component-gates are
# matched letter for letter by the guard hook. factory-final-gate is not: no agent may run it.

NODE ?= node
KIT := factory
BIN := $(KIT)/bin
# How many areas of Lean-running tests run side by side in test-lean.
JOBS ?= 4

# What was given on the command line, as text. make reads a value given there as its own syntax
# and would run a function call written inside it; taken with `value` it stays text, and the
# checks below refuse it.
component := $(value COMPONENT)
paranoid := $(value PARANOID)
draft := $(value DRAFT)
area := $(value AREA)
jobs-given := $(value JOBS)
shard := $(value SHARD)

# The approver's name reaches freeze.ts through the environment, so that no character of it is
# read by make or by the shell.
export FACTORY_APPROVED_BY := $(value APPROVED_BY)
unexport APPROVED_BY

# make exports a variable given on the command line, and since GNU Make 4.4 every $(shell …)
# expands the exported variables for its command: a function call written in one would run.
# No tool reads these from its environment; a nested make still gets them through MAKEFLAGS.
unexport COMPONENT PARANOID DRAFT AREA JOBS SHARD

comma := ,

# $(call without,<characters>,<text>) is the text with those characters taken out.
without = $(if $(1),$(call without,$(wordlist 2,$(words $(1)),$(1)),$(subst $(firstword $(1)),,$(2))),$(2))

# A component name is written into shell commands below, so it is held here to lowercase letters,
# digits and dashes, and may not start with a dash (a tool would read it as an option). The tools
# check the full rule again.
name-characters := a b c d e f g h i j k l m n o p q r s t u v w x y z 0 1 2 3 4 5 6 7 8 9 -
component-problem = $(if $(strip $(component)),$(if $(filter-out 1,$(words $(component)))$(filter -%,$(component))$(call without,$(name-characters),$(component)),not a component name (lowercase letters$(comma) digits and dashes): $(component)),$@ needs a component: make $@ COMPONENT=<name>)
need-component = $(if $(component-problem),$(error $(component-problem)))

paranoid-flag = $(if $(strip $(paranoid)),$(if $(filter-out 1,$(paranoid)),$(error PARANOID is 1 or is not given),--paranoid))
draft-flag = $(if $(strip $(draft)),$(if $(filter-out 1,$(draft)),$(error DRAFT is 1 or is not given),--draft-answers))

# The one rule for the transient directory is src/util/transient-dir.ts; it is asked, not repeated here.
transient-command := $(NODE) --input-type=module -e 'import { transientDir } from "./$(KIT)/src/util/transient-dir.ts"; process.stdout.write(transientDir());'
TRANSIENT = $(or $(shell $(transient-command)),$(error the transient directory could not be read: is Node 24 on the PATH and is this the workspace folder?))

# Every folder under tests/lean is one area of Lean-running tests.
lean-areas := $(sort $(patsubst $(KIT)/tests/lean/%/.,%,$(wildcard $(KIT)/tests/lean/*/.)))
areas = $(if $(strip $(area)),$(if $(filter-out 1,$(words $(area)))$(filter-out $(lean-areas),$(area)),$(error no such area of Lean-running tests: $(area). The areas are: $(lean-areas)),$(area)),$(lean-areas))
area-count = $(words $(areas)) $(if $(filter 1,$(words $(areas))),area,areas)
# The areas that take longest start first, so that no long one starts last and runs alone: the
# order they start in, not the order test-lean prints them in.
slow-areas := gate cheats audit rows
start-order = $(foreach slow,$(slow-areas),$(filter $(slow),$(areas))) $(filter-out $(slow-areas),$(areas))
jobs = $(if $(strip $(jobs-given)),$(if $(filter-out 1,$(words $(jobs-given)))$(call without,0 1 2 3 4 5 6 7 8 9,$(jobs-given)),$(error JOBS is a whole number),$(jobs-given)),1)

# One numbered part of an area's test files (bin/run-tests.ts). Only digits and `/` reach the
# command; the driver checks the numbers. It needs an area: a part of every area is no part of a
# run anyone asked for. An empty SHARD is none, because CI passes it so for the areas it does not split.
shard-characters := 0 1 2 3 4 5 6 7 8 9 /
shard-flag = $(if $(strip $(shard)),$(if $(filter-out 1,$(words $(shard)))$(call without,$(shard-characters),$(shard)),$(error SHARD is <i>/<n>$(comma) such as 2/6$(comma) or is not given),$(if $(strip $(area)),--shard $(strip $(shard)),$(error SHARD needs an area: make test-lean AREA=<area> SHARD=<i>/<n>))))

# The documents the claims check reads: whichever of them exist.
claim-files := $(wildcard ../*.md *.md $(KIT)/README.md $(KIT)/*/README.md $(KIT)/templates/component/README.md .claude/commands/*.md .claude/agents/*.md .claude/skills/*/SKILL.md components/*/REPORT.md)

# $(call run-gate,<proof|evidence|connect>): runs one gate and prints where it wrote its verdict.
# The file of an earlier run is removed first, so a verdict file found there is this run's.
define run-gate
@$(need-component)
@file="$(TRANSIENT)/verdicts/$(component).$(1).json"; rm -f "$$file"; \
$(NODE) $(BIN)/gate.ts $(1) $(component) $(paranoid-flag) --json "$$file"; status=$$?; \
if [ -f "$$file" ]; then echo "verdict file: $$file"; fi; \
exit $$status
endef

.PHONY: help init typecheck test test-lean claims new build check-spec lakefile read-back freeze evidence \
	factory-proof-gate factory-evidence-gate factory-connect-gate observed-rerun factory-component-gates factory-final-gate report kit-freeze FORCE

help: ## Show the goals and what each one does
	@awk 'BEGIN { FS = ":.*## " } /^[a-zA-Z_-]+:.*## / { printf "  %-24s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

init: ## Install the dependencies (npm install). Lean itself comes through elan and the lean-toolchain file
	npm install

typecheck: ## Type-check the tooling and every component's TypeScript
	@$(NODE) node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --pretty false
	@echo "TYPECHECK pass"

test: ## Run the fast tests of the tooling: every test except those under tests/lean
	@$(NODE) $(BIN)/run-tests.ts $(KIT) tests --skip tests/lean

test-lean: ## Run the tests that run Lean, JOBS areas side by side (AREA=<area> runs one area, with SHARD=<i>/<n> one part of it; JOBS=1 one after another)
	@$(if $(areas),,$(error no area of Lean-running tests under $(KIT)/tests/lean))
	@echo "test-lean: $(area-count), $(jobs) at a time ($(areas)); what each one printed follows when all have ended"
	@mkdir -p "$(TRANSIENT)" && logs=$$(mktemp -d "$(TRANSIENT)/test-lean-XXXXXX") || exit 2; \
	trap 'rm -rf "$$logs"' EXIT; \
	$(MAKE) --no-print-directory -j $(jobs) LEAN_LOGS="$$logs" $(addprefix lean-area-,$(strip $(start-order))) || exit 2; \
	failed=""; \
	for area in $(areas); do \
		echo "=== tests/lean/$$area ==="; \
		cat "$$logs/$$area.log"; \
		[ "$$(cat "$$logs/$$area.status" 2>/dev/null)" = 0 ] || failed="$$failed $$area"; \
	done; \
	if [ -n "$$failed" ]; then echo "TEST-LEAN fail:$$failed"; exit 1; fi; \
	echo "TEST-LEAN pass: $(area-count) ($(areas))$(if $(shard-flag),$(comma) shard $(strip $(shard)) only)"

# One area of test-lean. Its lines go to a file, so that areas running side by side do not mix
# theirs; test-lean prints the files in order. It always succeeds: the status is in a file too.
lean-area-%: FORCE
	@$(if $(LEAN_LOGS),,$(error lean-area-$* is a step of test-lean. Run: make test-lean AREA=$*))
	@$(NODE) $(BIN)/run-tests.ts $(KIT) tests/lean/$*$(if $(area-flags), $(area-flags))$(if $(shard-flag), $(shard-flag)) > "$(LEAN_LOGS)/$*.log" 2>&1; echo $$? > "$(LEAN_LOGS)/$*.status"

# The cheat suite, the longest area, runs its files in one process: they share the harness's one
# queue of gate runs, which then stays full from the first file to the last. The gate area's
# files each run one gate at a time, so two of them run side by side (bin/run-tests.ts).
lean-area-cheats: area-flags := --one-process
lean-area-gate: area-flags := --files-at-once 2

FORCE:

claims: ## Check the documents, commands, agents, skills and reports that exist for claims the factory never makes
	@$(if $(claim-files),,$(error no document found to check))
	@$(NODE) $(BIN)/check-claims.ts $(claim-files)

new: ## COMPONENT=<name>. Create components/<name>/ with an empty goals.md and world.md, ready for /goals
	@$(need-component)
	@$(NODE) $(BIN)/new-component.ts $(component)

build: ## COMPONENT=<name>. Compile the component's Lean files in a scratch tree and print the first error by file, line and column. Never a verdict
	@$(need-component)
	@$(NODE) $(BIN)/build.ts $(component)

check-spec: ## COMPONENT=<name>. Check factory.json, the comment grammar of Spec.lean, and goals.md and world.md against it word for word. Runs no Lean
	@$(need-component)
	@$(NODE) $(BIN)/check-spec.ts $(component)

lakefile: ## COMPONENT=<name>. Write the component's lakefile.toml: the one generated text, listing every Lean module present
	@$(need-component)
	@$(NODE) $(BIN)/lakefile.ts $(component) --write

read-back: ## COMPONENT=<name>. Write the reader's bundle: Spec.lean without its comments, under the transient directory
	@$(need-component)
	@$(NODE) $(BIN)/read-back.ts bundle $(component)

freeze: ## COMPONENT=<name> APPROVED_BY=<name> [DRAFT=1]. Have Lean decide the behaviour rows, record the person's approval and freeze the goal files by hash. DRAFT=1 accepts an agent's draft answers. The person's step
	@$(need-component)
	@$(if $(strip $(FACTORY_APPROVED_BY)),,$(error freeze needs the name of the person who approves: make freeze COMPONENT=$(component) APPROVED_BY=<name>))
	@$(NODE) $(BIN)/freeze.ts $(component) --approved-by "$$FACTORY_APPROVED_BY"$(if $(draft-flag), $(draft-flag))

evidence: ## COMPONENT=<name>. Ask every question of the model, write the certificates and evidence.json, then the lakefile. Claims, not a verdict
	@$(need-component)
	@$(NODE) $(BIN)/evidence.ts $(component)
	@$(NODE) $(BIN)/lakefile.ts $(component) --write

factory-proof-gate: ## COMPONENT=<name> [PARANOID=1]. The proof gate: every goal proven, every wrong version proven wrong. Prints VERDICT green or red
	$(call run-gate,proof)

factory-evidence-gate: ## COMPONENT=<name> [PARANOID=1]. The evidence gate: every answer of the search tool checked by Lean. Prints VERDICT green or red
	$(call run-gate,evidence)

factory-connect-gate: ## COMPONENT=<name> [PARANOID=1]. The connect gate: every goal holds for production's step as the harness observed it. Prints VERDICT green or red. Runs no production code
	$(call run-gate,connect)

observed-rerun: ## COMPONENT=<name>. Run the production harness again and require the bytes of connect/observed.json. Runs production code
	@$(need-component)
	@$(NODE) $(BIN)/observe.ts $(component) --check

# The gates at the paranoid level for every frozen component, with the observed re-run where
# there is an observed step. It is shell text for a recipe: the recipe sets `out` to a folder for
# the three lists it writes (gates.failed, frozen, unfrozen) and `beside` to what each heading
# adds. A frozen component that holds connect/observed.json gets the connect gate and the
# observed re-run too; the re-run runs that component's production code through its adapter.
gates-of-frozen-components = : > "$$out/gates.failed"; : > "$$out/frozen"; : > "$$out/unfrozen"; \
	for dir in components/*/; do \
		[ -d "$$dir" ] || continue; \
		name=$$(basename "$$dir"); \
		if [ ! -e "$$dir/frozen.sha256" ] && [ ! -L "$$dir/frozen.sha256" ]; then printf ' %s' "$$name" >> "$$out/unfrozen"; continue; fi; \
		printf ' %s' "$$name" >> "$$out/frozen"; \
		echo "=== proof gate: $$name$$beside ==="; \
		$(MAKE) --no-print-directory factory-proof-gate COMPONENT="$$name" PARANOID=1 || printf ' %s' "proof-gate:$$name" >> "$$out/gates.failed"; \
		if [ -e "$$dir/model.json" ] || [ -L "$$dir/model.json" ]; then \
			echo "=== evidence gate: $$name$$beside ==="; \
			$(MAKE) --no-print-directory factory-evidence-gate COMPONENT="$$name" PARANOID=1 || printf ' %s' "evidence-gate:$$name" >> "$$out/gates.failed"; \
		fi; \
		if [ -e "$$dir/connect/observed.json" ] || [ -L "$$dir/connect/observed.json" ]; then \
			echo "=== connect gate: $$name$$beside ==="; \
			$(MAKE) --no-print-directory factory-connect-gate COMPONENT="$$name" PARANOID=1 || printf ' %s' "connect-gate:$$name" >> "$$out/gates.failed"; \
			echo "=== observed re-run: $$name$$beside ==="; \
			$(MAKE) --no-print-directory observed-rerun COMPONENT="$$name" || printf ' %s' "observed-rerun:$$name" >> "$$out/gates.failed"; \
		fi; \
	done

# The part of the final gate that reads the components, on its own. CI runs it in a job of its
# own, beside the jobs that run the tests. Its scratch folder holds only the three lists, which it
# removes one by one before the folder itself.
factory-component-gates: ## The gates at the paranoid level for every frozen component, with the observed re-run where there is an observed step: the final gate without the tests. Prints COMPONENT GATES green or red
	@mkdir -p "$(TRANSIENT)" && out=$$(mktemp -d "$(TRANSIENT)/component-gates-XXXXXX") || exit 2; \
	trap 'rm -f "$$out/gates.failed" "$$out/frozen" "$$out/unfrozen"; rmdir "$$out"' EXIT; \
	beside=""; $(gates-of-frozen-components); \
	failed=$$(cat "$$out/gates.failed"); frozen=$$(cat "$$out/frozen"); unfrozen=$$(cat "$$out/unfrozen"); \
	[ -n "$$frozen" ] || failed="$$failed no-frozen-component"; \
	left="$${unfrozen:+; not frozen and so not gated:$$unfrozen}"; \
	if [ -n "$$failed" ]; then echo "COMPONENT GATES red:$$failed$$left"; exit 1; fi; \
	echo "COMPONENT GATES green: at the paranoid level the proof gate, the evidence gate where there is a model and the connect gate with the observed re-run where there is an observed step, for:$$frozen$$left"

# Every part runs whatever failed before it, and the last line names each part that failed.
# An AREA or SHARD given on the command line is not passed on: the final gate runs every area, whole.
# The Lean-running tests take longest by far. The type check, the fast tests and then the gates
# run one after another beside them, each into a file, and what they printed follows test-lean's
# lines. The gates read the workspace's components; the tests only read copies of them.
factory-final-gate: ## typecheck, test, test-lean, and the gates at the paranoid level for every frozen component, with the observed re-run where there is an observed step. The goal for CI
	@failed=""; \
	mkdir -p "$(TRANSIENT)" && fast=$$(mktemp -d "$(TRANSIENT)/final-gate-XXXXXX") || exit 2; \
	trap 'rm -rf "$$fast"' EXIT; \
	: > "$$fast/gates.failed"; : > "$$fast/frozen"; : > "$$fast/unfrozen"; \
	{ $(MAKE) --no-print-directory typecheck > "$$fast/typecheck.log" 2>&1; echo $$? > "$$fast/typecheck.status"; \
	  $(MAKE) --no-print-directory test > "$$fast/test.log" 2>&1; echo $$? > "$$fast/test.status"; \
	  out="$$fast"; beside=" (run beside test-lean)"; $(gates-of-frozen-components) > "$$fast/gates.log" 2>&1; } & \
	fastpid=$$!; \
	$(MAKE) --no-print-directory test-lean AREA= SHARD=; lean=$$?; \
	wait $$fastpid; \
	echo "=== typecheck (run beside test-lean) ==="; cat "$$fast/typecheck.log"; \
	echo "=== test (run beside test-lean) ==="; cat "$$fast/test.log"; \
	cat "$$fast/gates.log"; \
	[ "$$(cat "$$fast/typecheck.status" 2>/dev/null)" = 0 ] || failed="$$failed typecheck"; \
	[ "$$(cat "$$fast/test.status" 2>/dev/null)" = 0 ] || failed="$$failed test"; \
	[ "$$lean" = 0 ] || failed="$$failed test-lean"; \
	failed="$$failed$$(cat "$$fast/gates.failed")"; frozen=$$(cat "$$fast/frozen"); unfrozen=$$(cat "$$fast/unfrozen"); \
	[ -n "$$frozen" ] || failed="$$failed no-frozen-component"; \
	left="$${unfrozen:+; not frozen and so not gated:$$unfrozen}"; \
	if [ -n "$$failed" ]; then echo "FINAL GATE red:$$failed$$left"; exit 1; fi; \
	echo "FINAL GATE green: typecheck, test, test-lean, and at the paranoid level the proof gate, the evidence gate where there is a model and the connect gate with the observed re-run where there is an observed step, for:$$frozen$$left"

report: ## COMPONENT=<name> [PARANOID=1]. Run the gates afresh, and the observed re-run where there is an observed step, and write components/<name>/REPORT.md from what they printed and nothing else
	@$(need-component)
	@mkdir -p "$(TRANSIENT)" && dir=$$(mktemp -d "$(TRANSIENT)/report-XXXXXX") || exit 2; \
	trap 'rm -rf "$$dir"' EXIT; \
	$(NODE) $(BIN)/gate.ts proof $(component) $(paranoid-flag) --json "$$dir/proof.json"; \
	if [ $$? -eq 2 ] || [ ! -f "$$dir/proof.json" ]; then echo "REPORT not written: the proof gate could not run, so there is no verdict to report"; exit 2; fi; \
	set -- --proof "$$dir/proof.json"; \
	if [ -e "components/$(component)/model.json" ]; then \
		$(NODE) $(BIN)/gate.ts evidence $(component) $(paranoid-flag) --json "$$dir/evidence.json"; \
		if [ $$? -eq 2 ] || [ ! -f "$$dir/evidence.json" ]; then echo "REPORT not written: the evidence gate could not run, so there is no verdict to report"; exit 2; fi; \
		set -- "$$@" --evidence "$$dir/evidence.json"; \
	fi; \
	if [ -e "components/$(component)/connect/observed.json" ]; then \
		$(NODE) $(BIN)/gate.ts connect $(component) $(paranoid-flag) --json "$$dir/connect.json"; \
		if [ $$? -eq 2 ] || [ ! -f "$$dir/connect.json" ]; then echo "REPORT not written: the connect gate could not run, so there is no verdict to report"; exit 2; fi; \
		$(NODE) $(BIN)/observe.ts $(component) --check > "$$dir/rerun.txt" 2>&1; \
		cat "$$dir/rerun.txt"; \
		set -- "$$@" --connect "$$dir/connect.json" --rerun "$$dir/rerun.txt"; \
	fi; \
	$(NODE) $(BIN)/report.ts $(component) "$$@"

kit-freeze: ## Record the kit's own Lean files in kit.sha256, after a deliberate change to them. Review the diff
	@$(NODE) $(BIN)/kit-freeze.ts
