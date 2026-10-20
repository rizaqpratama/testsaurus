# Seccomp profile

`seccomp.json` is copied without changes from OpenAI's Codex Security container
profile at commit `10e7a22461329083414713c379e97a0c352647fe`:

https://github.com/openai/codex-security/blob/10e7a22461329083414713c379e97a0c352647fe/docker/codex-security-seccomp.json

It is licensed under Apache-2.0; the license is included in `LICENSE.seccomp`.
The profile allows the unprivileged namespaces and mount operations needed by
the repair worker's whole-process Bubblewrap sandbox while retaining a syscall allowlist. The container
drops all capabilities except KILL, CHOWN, DAC_OVERRIDE, FOWNER, SETUID, and SETGID,
which the trusted worker needs to prepare and clean up the candidate and switch
users. The OpenCode subprocess runs as
UID 10001 with no effective capabilities. No SYS_ADMIN capability, privileged
container mode, or unconfined seccomp setting is used.
KILL is needed only by the trusted wrapper to terminate the UID 10001 process
tree on timeout/cancellation; startup probes verify that ability and that the
agent retains no effective capabilities. Shell tools use util-linux `unshare`
for a separate network namespace; startup checks repeated/concurrent shells,
credential removal and zero effective capabilities.


# OpenCode and providers

The default image installs `opencode-ai` 1.19.3 and the matching official
Linux native binary through npm's integrity-checked lockfile. It installs
`cursor-opencode-provider` 0.8.3 (MIT), a community Connect-RPC protocol provider,
and `@ai-sdk/google` 3.0.73 for Google's model API. Their license notices and
transitive dependency licenses remain in `node_modules`. Package lifecycle
scripts and runtime auto-updates are disabled; the binary is linked directly
from the pinned platform package. No Cursor CLI or Cursor local agent SDK is
installed. Cursor service/account terms still apply to API access.

The historical Cursor installer/checksums remain in source for earlier releases;
they are not used by the OpenCode image. Rollback uses a previous pinned image.

# Schema validation

Ajv and its dependency licenses are included with the worker's installed npm
packages. Versions and integrity hashes are pinned in `package-lock.json`.
