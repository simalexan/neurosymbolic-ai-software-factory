# The image that runs the whole factory: Node 24 for the tooling, Lean for the proofs, and
# bubblewrap for the sandbox that the paranoid level of the gate runs the independent kernels in.
#
# As delivered, this image was never built: Docker's daemon was not running where the file was
# written. CONTAINER.md ("What was checked, and what was not") lists what was checked instead.
# The last RUN below is the image's own check: the build fails if a tool does not start.
#
# Debian, not Alpine (the reference's base): Lean's release binaries are linked against glibc,
# and Alpine has musl. The slim Debian image of the Node project brings Node 24 with it.
# To pin the base, pass a digest: --build-arg NODE_IMAGE=node@sha256:<digest>.
ARG NODE_IMAGE=node:24-trixie-slim
FROM ${NODE_IMAGE}

# bubblewrap: `lake check` starts every kernel inside it on Linux, and stops without it.
# git: `lake check` refuses to start without git on PATH; Claude Code uses it too.
# curl and ca-certificates: the elan installer, and elan's download of the toolchain.
# make: the workspace's goals. less: git's pager.
RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    bubblewrap ca-certificates curl git less make \
  && rm -rf /var/lib/apt/lists/*

# The user id of whoever builds the image; the root makefile passes it. Each ARG stands just
# above its first use, so that a new value rebuilds only the layers from there on.
ARG BUILDER_UID=1000

# - The Node image has a user `node` with id 1000. It goes, so that `builder` can take any id,
#   1000 included. With the id of the person who builds the image, files written on the mount
#   belong to that person on a Linux host too.
# - /run/user: Lake binds / read-only and then covers /run/user with a tmpfs. bwrap cannot
#   create a missing folder on a read-only root, and a container has no login service to make
#   this one.
# - safe.directory: the project is a mount and may belong to another id than builder's. git
#   refuses such a repository unless told otherwise, and a .bashrc line would not reach `make`
#   started as the entry point. The only repositories in this container are the mounted ones.
RUN if id node > /dev/null 2>&1; then userdel --remove node; fi \
  && useradd --uid "${BUILDER_UID}" --user-group --create-home --home-dir /builder --shell /bin/bash builder \
  && mkdir -p /run/user \
  && git config --system --add safe.directory '*'

USER builder
WORKDIR /builder

# ENV, not .bashrc: `make` started as the container's entry point is not an interactive shell
# and reads no .bashrc, and the gate gives its children a PATH of its own making.
# elan stays at ~/.elan: the kit's tools look for it there (ELAN_HOME, else ~/.elan), and the
# gate starts Lean as <that folder>/bin/elan run <toolchain>.
# The npm prefix lets builder run `npm install -g` without root; it lasts until the container exits.
ENV ELAN_HOME=/builder/.elan \
    PATH=/builder/.elan/bin:/builder/.local/bin:$PATH \
    NPM_CONFIG_PREFIX=/builder/.local \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    LANG=C.UTF-8

# Interactive shells only (`make shell`, and `make claude`, which starts `bash -ic claude`):
# the workspace's own node_modules/.bin comes first, so that `claude` and `tsc` are the
# versions package.json asks for. The root makefile sets PROJECT at `docker run`; it is not
# known when the image is built.
RUN printf '%s\n' 'if [ -n "${PROJECT:-}" ]; then export PATH="$PROJECT/workspace/node_modules/.bin:$PATH"; fi' >> /builder/.bashrc

# The toolchain that workspace/lean-toolchain pins; the root makefile passes it. The default
# is for a bare `docker build vm`.
ARG LEAN_TOOLCHAIN=leanprover/lean4:v4.36.0

# elan, from its installer script.
#   -y                        no question is asked
#   --no-modify-path          no profile file is edited; PATH is set above
#   --default-toolchain none  there is no default: only a lean-toolchain file or
#                             `elan run <toolchain>` picks a toolchain, as the gate expects
# Then the one toolchain the workspace pins, so that no gate run has to download anything.
RUN curl -sSfL https://elan.lean-lang.org/elan-init.sh -o /tmp/elan-init.sh \
  && sh /tmp/elan-init.sh -y --no-modify-path --default-toolchain none \
  && rm /tmp/elan-init.sh \
  && elan toolchain install "${LEAN_TOOLCHAIN}"

# The image's own check. A tool that cannot start here (a libc it does not like, a missing
# package) fails the build now, and not at the first gate run. The gate still checks the exact
# version strings itself, on every run.
# The `which` line asks what Lake asks, under the PATH the gate gives Lake: `lake check` finds
# bwrap, git and env with `which`, and stops when one of them, or `which` itself, is not there.
RUN case "$(node --version)" in v24.*) ;; *) echo "node is not version 24: $(node --version)" >&2; exit 1 ;; esac \
  && elan run "${LEAN_TOOLCHAIN}" lean --version \
  && elan run "${LEAN_TOOLCHAIN}" lake --version \
  && bwrap --version \
  && git --version \
  && make --version | head -n 1 \
  && env -i PATH="${ELAN_HOME}/bin:/usr/bin:/bin" which bwrap git env \
  && test -d /run/user

ENTRYPOINT ["/bin/bash"]
