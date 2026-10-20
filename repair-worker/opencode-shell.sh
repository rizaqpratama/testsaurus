#!/bin/sh
set -eu
# Model HTTP stays in the OpenCode process. Tool commands get no network and
# do not inherit its provider credential. The outer filesystem boundary remains.
unset OPENCODE_AUTH_CONTENT CURSOR_API_KEY GEMINI_API_KEY GOOGLE_GENERATIVE_AI_API_KEY
# util-linux maps through /proc/self correctly when the outer PID namespace
# reuses Docker's masked proc mount. Nested bubblewrap can resolve the wrong PID.
# The mapped non-root UID loses namespace capabilities on exec.
exec /usr/bin/unshare --user --map-current-user --net -- /bin/sh "$@"
