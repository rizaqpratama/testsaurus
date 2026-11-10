#!/usr/bin/env bash
# Entry point of the runner container.
#
#   configure  register once; needs RUNNER_TOKEN (the one-hour token from
#              Settings → Actions → Runners → New self-hosted runner)
#   run        start the registered runner (default)
#
# Registration files are kept in /runner-state so recreating the container keeps the
# runner registered without a new token.
set -euo pipefail

state=/runner-state
files=(.runner .credentials .credentials_rsaparams)

case "${1:-run}" in
  configure)
    : "${RUNNER_TOKEN:?set RUNNER_TOKEN to the registration token}"
    ./config.sh --unattended --replace \
      --url "$RUNNER_URL" --token "$RUNNER_TOKEN" \
      --name "$RUNNER_NAME" --labels "$RUNNER_LABELS" --no-default-labels \
      --work "$RUNNER_WORKDIR"
    for f in "${files[@]}"; do cp "$f" "$state/$f"; done
    echo "Runner $RUNNER_NAME registered with labels $RUNNER_LABELS."
    ;;
  run)
    for f in "${files[@]}"; do
      [ -f "$state/$f" ] || { echo "Not registered; run the configure command first." >&2; exit 1; }
      cp "$state/$f" "$f"
    done
    docker version --format 'Docker client {{.Client.Version}}, server {{.Server.Version}}'
    exec ./run.sh
    ;;
  *)
    echo "usage: start-runner [configure|run]" >&2
    exit 2
    ;;
esac
