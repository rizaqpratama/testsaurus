# Platform

PlatformModule currently registers and exports the existing integration-token encryption,
LLM BYOK encryption, and secret hashing mechanisms once. Their public capabilities return
primitive values rather than SDK clients or persistence handles. Existing formats, key
configuration and error behavior are preserved.

Database, storage, HTTP and scheduling relocation remain ARCH-07 work. Business policy
must not move here; named ownership gates and exact exceptions track the remaining debt.

See ../../../docs/architecture/backend-architecture-conventions.md.
