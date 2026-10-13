# Seccomp profile

`seccomp.json` is copied without changes from OpenAI's Codex Security container
profile at commit `10e7a22461329083414713c379e97a0c352647fe`:

https://github.com/openai/codex-security/blob/10e7a22461329083414713c379e97a0c352647fe/docker/codex-security-seccomp.json

It is licensed under Apache-2.0; the license is included in `LICENSE.seccomp`.
The profile allows the unprivileged namespaces and mount operations needed by
Codex's Bubblewrap sandbox while retaining a syscall allowlist. The container
drops all capabilities except CHOWN, DAC_OVERRIDE, FOWNER, SETUID, and SETGID,
which the trusted worker needs to prepare and clean up the candidate and switch
users. The Codex subprocess runs as
UID 10001 with no effective capabilities. No SYS_ADMIN capability, privileged
container mode, or unconfined seccomp setting is used.
