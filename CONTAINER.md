# The container

The repository ships a Linux container so that every person, and Claude Code itself, runs
the factory with the same tools: Node 24, Lean 4.36.0 and bubblewrap. The root `makefile`
builds the image from `vm/Dockerfile` and runs the workspace's goals inside it. The project
stays on the host; the container only mounts it.

You need **Docker** and **make** on the host, and nothing else. GNU Make 3.81, the make of
macOS, is enough.

> **The image was never built and no container goal was ever run.** Docker's daemon was
> not running on the machine where these files were written, and the CI workflow cannot be
> run from there either. What was checked without them, and what was not, is listed at the
> end, under [What was checked, and what was not](#what-was-checked-and-what-was-not).
> Treat the first `make init` as the test.

## Quick start

From the repository root:

```sh
make init            # build the image, then run the workspace's init goal inside the container
make check-sandbox   # one short run: can Lake's sandbox start in the container?
make claude          # Claude Code in the container, in workspace/
```

`make claude` starts `claude` through an interactive bash (`bash -ic claude`), so the
container's `.bashrc` puts `workspace/node_modules/.bin` on `PATH` first. It passes
`ANTHROPIC_API_KEY` from the host when that variable is set, so a login with an API key
needs no step inside the container. To work in a shell, run `make shell` and start
`claude` there.

**The image holds no Claude Code.** As in the reference, `claude` is expected to come from
`workspace/node_modules/.bin`, which means `@anthropic-ai/claude-code` has to be among the
devDependencies of `workspace/package.json`, where `make init` installs it. If it is not
listed there, `make claude` ends with `claude: command not found`; see
[Troubleshooting](#troubleshooting).

**The login is kept.** Every container is removed when it exits (`--rm`), but Claude Code
keeps its login and history in `.claude-home/` at the repository root, which is mounted
into the container. See [How the login is kept](#how-the-login-is-kept).

## What the image holds

| What | Where it comes from | Why |
| :-- | :-- | :-- |
| Debian 13, slim | the base `node:24-trixie-slim` | Lean's release binaries need glibc, so Alpine is out |
| Node 24 | the same base | runs the kit's TypeScript directly, with no build step |
| elan, in `/builder/.elan` | elan's installer script, with `-y --no-modify-path --default-toolchain none` | the kit's tools look for elan in `ELAN_HOME`, else `~/.elan` |
| Lean `leanprover/lean4:v4.36.0` | `elan toolchain install`, with the name in `workspace/lean-toolchain` | the gate downloads nothing, so the toolchain must be there |
| bubblewrap | Debian's package | `lake check` starts every kernel inside `bwrap` at the paranoid level |
| git | Debian's package | `lake check` refuses to start without it; Claude Code uses it |
| make, curl, ca-certificates, less | Debian's packages | the goals, the two downloads, git's pager |

Settings of the image:

- The user is `builder`, with home `/builder`. It is not root. Its user id is the id of
  whoever built the image (`BUILDER_UID`), so that on a Linux host the files it writes on
  the mount belong to that person.
- `PATH` and `ELAN_HOME` are set with `ENV`, not in `.bashrc`. `make` started as the entry
  point is not an interactive shell and reads no `.bashrc`, and it still finds `node`,
  `lean` and `lake`. The gate gives its own child processes a `PATH` of its own making
  (`<elan>/bin:/usr/bin:/bin`); `bwrap`, `git` and `env` are in `/usr/bin`.
- elan has no default toolchain. Only a `lean-toolchain` file or `elan run <toolchain>`
  picks one, which is what the gate expects.
- git trusts every repository in the container (`safe.directory = *`, system-wide). The
  only repositories there are the mounted ones, and they may belong to another user id.
- `/run/user` exists. Lake binds `/` read-only and then covers `/run/user`; `bwrap` cannot
  create a missing folder on a read-only root.
- The entry point is `/bin/bash`.

Not in the image: Claude Code, the project, and `node_modules`. The Lean toolchain is about
3 GB on a Mac; its size on Linux was not measured, so expect an image of a few gigabytes.

The last step of the build is the image's own check: it runs `node`, `lean`, `lake`,
`bwrap`, `git` and `make`, and the build fails if one of them does not start. It also
asks what Lake asks: does `which` find `bwrap`, `git` and `env` under the `PATH` the gate
gives Lake?

## The goals

Run them in the repository root. `make` alone, or `make help`, lists them.

| Goal | What it does |
| :-- | :-- |
| `docker-image` | `docker build` of `vm/Dockerfile`, with the toolchain named in `workspace/lean-toolchain` and your user id |
| `init` | `docker-image`, then `make init` in `workspace/` inside the container |
| `test` | `make test` in `workspace/` inside the container: the fast tooling tests |
| `test-lean` | `make test-lean` in `workspace/` inside the container: the tests that run Lean |
| `factory-final-gate` | `make factory-final-gate` in `workspace/` inside the container: every frozen component, its gates at the paranoid level and the observed re-run where there is an observed step, plus the tooling tests. The re-run runs the component's production code in the container, with git on the mounted repository |
| `shell` | an interactive bash in the container, in `workspace/` |
| `claude` | Claude Code in the container, in `workspace/`, through `bash -ic claude` |
| `root` | a root shell (`-u 0`) in a new container, without the project |
| `check-sandbox` | runs `sandbox-probe` inside the container |
| `sandbox-probe` | Linux only, no Docker: starts `bwrap` on the machine it runs on, with the arguments `lake check` gives it. It looks for `bwrap` in `/usr/bin` and `/bin`, where the gate's Lake looks |

- Only `init` and `docker-image` build the image. Every other goal uses the image that is
  there and stops with `No image … Run make init first` when there is none. This differs
  from the reference, where `test` rebuilds too. The reason: the base image moves whenever
  Node or Debian publishes an update, and each move would turn the next `make test` into a
  new download of the toolchain. Run `make docker-image` after a change to `vm/Dockerfile`
  or to `workspace/lean-toolchain`.
- The image is never pulled from a registry. It exists only where it was built.
- `test`, `test-lean`, `factory-final-gate` and `check-sandbox` run with a terminal (`-t`)
  and no input, as the reference's goals do, so that Ctrl-C reaches the tests. A terminal
  turns every line end into CR LF. When the output is stored or compared, run with
  `DOCKER_TTY=`.
- The other workspace goals have no twin here. Most of them take a `COMPONENT=`: `build`,
  `check-spec`, `read-back`, `freeze`, `evidence`, `factory-proof-gate`,
  `factory-evidence-gate`, `report`; `factory-component-gates` takes none. Run them in
  `make shell`, or let Claude Code run them in `make claude`. The final gate is not one for
  Claude Code: it takes about ten minutes, and an agent's Bash command stops at ten.
- `root` is for trying a system change, such as a package to add. It mounts nothing and
  its container is removed on exit. Put a change you want to keep into `vm/Dockerfile`.

To see the exact commands without running them:

```sh
make -n init
make -n claude
```

## Overrides

Set them on the command line (`make init DOCKER_PLATFORM=linux/amd64`) or in the
environment. Use the same values for every goal: `shell` runs the image that `init` built
under that name.

| Variable | Default | What it changes |
| :-- | :-- | :-- |
| `DOCKER_IMAGE_NAME` | `simalexan/lean-gated-software-factory` | the image's name |
| `DOCKER_PLATFORM` | `linux/amd64` or `linux/arm64`, from `uname -m` on the host | the platform to build and run. `linux/amd64` on an arm64 Mac makes the paranoid level and one fast test (`tests/gate/doppio.test.ts`) red: the gate sees x86-64 Linux and requires Doppio, but Doppio's original program did not start under Docker's Rosetta when it was tried. It needs a real x86-64 processor |
| `DOCKER_IMAGE_DIR` | `vm` | the build context that holds the `Dockerfile` |
| `BUILDER_UID` | your user id (`id -u`); 1000 when that is 0 | the user id of `builder` in the image |
| `DOCKER_SANDBOX_OPTS` | three `--security-opt` options, see [The sandbox inside the container](#the-sandbox-inside-the-container) | what the container may do that Docker forbids by default |
| `DOCKER_TTY` | `-t` | the terminal of the goals that run `make` in the container |

On an arm64 Mac the default image is arm64 Linux. There the `kernel-independent` line of the
paranoid level says that Doppio did not run.

The Dockerfile takes one more build argument that the makefile does not pass:
`NODE_IMAGE`, default `node:24-trixie-slim`. To pin the base, build with
`docker build --build-arg NODE_IMAGE=node@sha256:<digest> …`.

## Mounts

Every container goal except `root` mounts two folders and nothing else:

| On the host | In the container | Holds |
| :-- | :-- | :-- |
| the repository root | the same absolute path | the project; the working directory is its `workspace/` |
| `.claude-home/` in the repository root | `/builder/.claude` | Claude Code's login and history |

The project is mounted at its own path, so a path means the same thing on both sides. The
variable `PROJECT` holds it inside the container.

Everything else is inside the container and gone when it exits. That includes
`/tmp/lean-factory`, the kit's transient directory: build trees, verdict files and reader
bundles. A gate builds in a fresh tree on every run, `make report` runs the gates itself
and trusts no verdict file it finds, and `make read-back` writes a reader bundle again.
It also includes anything installed with `npm install -g`.

## How the login is kept

Every container goal mounts `.claude-home/` as `/builder/.claude` and sets
`CLAUDE_CONFIG_DIR` to it. The makefile creates the folder before the first `docker run`,
so it belongs to you and not to root. `.gitignore` leaves it out.

It keeps, from one container to the next:

- the login, when you log in instead of passing `ANTHROPIC_API_KEY`;
- the session history, so `claude --resume` works in a new container;
- the first-run state, so Claude Code does not ask its first questions again.

It is separate from the `~/.claude` of a Claude Code on the host. To start clean, remove
`.claude-home/`. It holds your login: never commit it and never copy it into another
repository.

## The sandbox inside the container

At the paranoid level the gate runs `lake check`, and on Linux Lake starts each kernel
inside `bwrap` (bubblewrap): a new set of namespaces, `/` bound read-only, the home
folders covered, a fresh `/proc`, no network. Docker's defaults forbid a process in a
container to do that. So every container goal except `root` runs with three options:

| Option | What it lifts | Why `bwrap` needs it |
| :-- | :-- | :-- |
| `--security-opt seccomp=unconfined` | Docker's filter on system calls | the filter refuses `unshare` and `mount` to a process without `CAP_SYS_ADMIN` |
| `--security-opt apparmor=unconfined` | Docker's AppArmor profile, on hosts that have AppArmor | the profile refuses `mount` |
| `--security-opt systempaths=unconfined` | Docker's masks over parts of `/proc` | the kernel refuses a new `/proc` in a user namespace while the old one is partly covered |

**This was not run.** The three options come from reading: Lake's source for the arguments
it gives `bwrap`, Docker's documentation of its default system-call filter and of
`systempaths`, the text of Docker's default AppArmor profile, and reports of the `/proc`
rule. One command tests them:

```sh
make check-sandbox
```

It starts `bwrap` in the container with the arguments `lake check` gives it and prints
`ok sandbox-probe: …` or `FAIL sandbox-probe: …` together with `bwrap`'s own message.
If it fails, try `make check-sandbox DOCKER_SANDBOX_OPTS=--privileged`, and use the same
value for the other goals.

What the three options give up: the container is a weaker wall than a default Docker
container. A process in it may make any system call the kernel offers to an unprivileged
user, and it sees the parts of `/proc` and `/sys` that Docker hides by default. The user
is still not root, and of the host's files the container still sees only the two mounts.
The container is there so that everybody has the same tools. It is not a jail for an
agent, in the same way that the gate catches mistakes and shortcuts and is not a sandbox
against a determined attacker.

To keep Docker's defaults, set `DOCKER_SANDBOX_OPTS=` (empty). The standard level of the
gate does not use `bwrap` and still works. The paranoid level, and with it
`factory-component-gates` and `factory-final-gate`, is then red at `kernel-independent` inside
the container, and CI is where it runs.

## `node_modules`: host or container

`workspace/node_modules` is on the mount, so the host and the container see the same
folder. The type checker (`typescript` 7) is a native program with one package per
platform; a Mac install holds `@typescript/typescript-darwin-arm64` and the container
needs a Linux one. The kit itself has no runtime dependency, so the tests and the gates
run without `node_modules`; the type check does not.

**Install in one place.** If an install from the other side is there, replace it:

```sh
rm -rf workspace/node_modules
make init
```

The same holds after a change of `DOCKER_PLATFORM`.

## Changing the Lean version

Four files decide which Lean is installed and which one is accepted. The gate decides by
the first two; the other two are copies.

1. `workspace/lean-toolchain`: the pin. `make docker-image` installs what it names.
2. `workspace/factory/src/gate/pins.ts`: the version strings the gate accepts.
3. `.github/workflows/gates.yml`: the `env` block, a copy of the pins for an early check.
4. `vm/Dockerfile`: the default of `LEAN_TOOLCHAIN`, used only by a bare `docker build`.

The kit's tests, fixtures and comments name the version too. This lists every file:

```sh
grep -rIl --exclude-dir=node_modules '4\.36\.0' workspace vm .github
```

Then run `make docker-image`. An image with the old toolchain turns the gate red at
`toolchain`; it does not download the new one.

## CI

`.github/workflows/gates.yml` runs on every push and every pull request. It does not use
this image: each runner gets Node 24, elan, the pinned toolchain and, where the paranoid level
runs, bubblewrap directly. It splits the final gate into jobs that run at the same time.
Together they are the final gate, and no test runs twice; each cheat job first runs the sample's
proof gate once, as the sign that a gate can be green on that runner:

- `fast`: the claims check, the type check and the fast tests.
- One job per area of Lean-running tests, `make test-lean AREA=<area>`, every area at once,
  the cheat suite, the longest, in six jobs, each with a part of its test files. The list of
  areas is read from the folders under `workspace/factory/tests/lean`, so a new area gets its
  job without an edit to the workflow.
- `gates`: `make factory-component-gates`, the gates at the paranoid level for every frozen
  component, with the observed re-run where there is an observed step.

It uses no secret, a token that can only read, and no cache: the gate builds every component
from nothing by design. Each job checks out the whole history, because the observed re-run
needs the commit a component's `connect/observed.json` records. Its first lines say what it
rests on.

**What has run.** The old layout was one job that ran `make -C workspace init`, `claims`,
`test`, `test-lean` and `factory-final-gate`, one after another. It ran on GitHub's Ubuntu
runner on commit 7e3ab56. The fast tests and the Lean-running tests passed; the Lean-running
tests took 52 minutes in that one job. One job per area passed on commit 354240c, and a
later green run took 16 minutes. The present layout, with the cheat suite in six jobs, passed
on commit 18f7fad: all 21 jobs, in 5 minutes. In its `gates` job Doppio accepted the exports of
the proof, evidence and connect gates.

A red run stops a merge only when the repository's branch protection requires each of these
jobs as a check. That is a setting of the repository on GitHub; no file here can make it.

## Troubleshooting

**`No image … on this machine, or docker is not running`.** Start Docker, then run
`make init`.

**`claude: command not found`.** `workspace/package.json` does not list Claude Code, or
`make init` has not run since it was added. Check with
`grep claude-code workspace/package.json`. To try it without changing the project, run
`npm install -g @anthropic-ai/claude-code` in `make shell` and start `claude` in that same
shell; that install is gone when the container exits.

**`FAIL kernel-independent` in the container, green elsewhere.** Run `make check-sandbox`
and read `bwrap`'s own message. A message that it may not create a new namespace points
at the system-call filter. `Can't mount proc` points at the masks over `/proc`.
`setting up uid map: Permission denied` points at the host; see the next entry.
A second cause: the line speaks of Doppio and the image is amd64 on an arm64 Mac. That is
no finding about the proof. Use the default platform, and read Doppio's answer in CI.

**`bwrap: setting up uid map: Permission denied` on an Ubuntu host.** Ubuntu 24.04 and
later let a process make a user namespace only when an AppArmor profile allows it, and
that rule belongs to the host's kernel, so no option of `docker run` lifts it. On the
host: `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`. This was read, not
run. Docker Desktop on a Mac runs its own Linux, which is not Ubuntu.

**Files on the mount belong to the wrong user, or `permission denied` in `make init`, on
a Linux host.** The image was built by another user. Rebuild it: `make docker-image`. The
build gives `builder` your user id.

**`FAIL toolchain … is not installed under ELAN_HOME`.** `workspace/lean-toolchain`
changed after the image was built. Run `make docker-image`.

**The type check cannot find its native program.** `node_modules` was installed on the
other side. See [`node_modules`: host or container](#node_modules-host-or-container).

**A Lean process is killed, or `make` ends with exit code 137.** The container ran out of
memory. Give Docker more.

**`make docker-image` downloads everything again.** The base image `node:24-trixie-slim`
moved, and every layer is built on it. Pin it with `NODE_IMAGE`, see
[Overrides](#overrides).

**Stored output has a CR at each line end.** The goal ran with a terminal. Run it with
`DOCKER_TTY=`.

**`Run make in the repository root`.** The makefile takes the project's path from the
folder make runs in, so that a path with a space in it works. Use `make -C <root>` from
elsewhere. A path that holds a colon or a double quote is not handled.

## What was checked, and what was not

Checked, on a Mac with GNU Make 3.81 and no Docker daemon:

- `make -n <goal>` for every goal prints the commands this file describes, also from a
  folder whose path holds a space, and also with each override.
- Run for real: `make help`; `make sandbox-probe`, which fails as it should on a machine
  without `bwrap`, and passes and fails as it should with a stand-in `bwrap` that only
  returns 0 or 1; `make test` without a Docker daemon, which stops at the missing image;
  `make -f` from another folder, which is refused; `make docker-image` with an empty
  `lean-toolchain`, which is refused before Docker is called.
- Every recipe as the shell receives it, and every `RUN` line of the Dockerfile, passes
  `sh -n` and `dash -n`. The Dockerfile's check of the Node version and its `.bashrc` line
  were run.
- The three flags given to elan's installer are in the installer script.
- The workflow file parses as YAML. Its toolchain check and its version check were run
  against the same toolchain on the Mac, and each fails on a planted wrong value. The `v7`
  tags of both actions exist and take the inputs the workflow gives them.
- The tag `node:24-trixie-slim` exists on Docker Hub for `amd64` and `arm64`.
- No file of the kit imports anything but Node's own modules and the kit's own files, so
  the tests and the gates need no `node_modules`.
- `.gitattributes`: in a scratch repository with `core.autocrlf=true`, a checkout leaves
  the bytes of every file alone; without the file, the same checkout changes them.

Not checked:

- The image was not built, so no line of the Dockerfile has run inside Docker.
- No container was started: not `init`, `test`, `test-lean`, `factory-final-gate`,
  `shell`, `claude`, `root` or `check-sandbox`.
- `bwrap` was never started in a container. That the three options of
  `DOCKER_SANDBOX_OPTS` are enough rests on reading. On GitHub's runner it was started by the
  gates at the paranoid level and by the Lean-running tests, which passed in the CI runs named there
  ([CI](#ci)).
- The workflow's layout of one job per area passed on 354240c, all 16 jobs, and in a later
  run. With the cheat suite in six jobs, all 21 jobs passed on 18f7fad. The old layout of one job ran
  once, on 7e3ab56, and passed, `make factory-final-gate` included.
- On Linux the kit has run only in CI: the fast tests, the Lean-running tests,
  `make factory-final-gate` (7e3ab56) and `make factory-component-gates` (354240c, 18f7fad), all
  passing. No gate goal was run there by hand.
- `make claude` was not run, and at the time of writing `workspace/package.json` does not
  list Claude Code.
- The size of the image and the time of a build were not measured. CI's old layout took
  1 hour 50 minutes: the Lean-running tests 52 minutes, then the final gate, which ran them
  again, 56 minutes. One job per area took 42 minutes on 354240c, set by the cheat suite's
  job, every other job ending within 7 minutes, and 16 minutes in a later run. With the cheat
  suite in six jobs the run took 5 minutes on 18f7fad; the longest job was the area `gate`.
