# Seccomp profile

`seccomp.json` is copied without changes from OpenAI's Codex Security container
profile at commit `10e7a22461329083414713c379e97a0c352647fe`:

https://github.com/openai/codex-security/blob/10e7a22461329083414713c379e97a0c352647fe/docker/codex-security-seccomp.json

It is licensed under Apache-2.0; the license is included in `LICENSE.seccomp`.
The profile allows the unprivileged namespaces and mount operations needed by
the repair worker's whole-process Bubblewrap sandbox while retaining a syscall allowlist. The container
drops all capabilities except CHOWN, DAC_OVERRIDE, FOWNER, SETUID, and SETGID,
which the trusted worker needs to prepare and clean up the candidate and switch
users. The Cursor subprocess runs as
UID 10001 with no effective capabilities. No SYS_ADMIN capability, privileged
container mode, or unconfined seccomp setting is used.


# Cursor CLI

The image downloads the official Cursor CLI release archive from
`https://downloads.cursor.com/lab/`. `cursor-checksums.txt` pins the inspected
release for Linux arm64 and x64. Cursor remains third-party proprietary software;
its own included notices and terms apply. CLI auto-updates are disabled so the
runtime does not drift from the reviewed release. The original seccomp profile
and Apache-2.0 attribution above are retained unchanged.

# Schema validation

Ajv and its dependency licenses are included with the worker's installed npm
packages. Versions and integrity hashes are pinned in `package-lock.json`.
