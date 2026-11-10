# Catalog evidence for Intelligence search

Management owns catalog selection, metadata/tags, text-index evidence and derived
catalog field writes. Intelligence retains embedding providers, vector persistence,
vector/hybrid ranking, fingerprints/action parsing, MMR and AI orchestration. The
embedding table's existing catalog FK is schema metadata, not permission to query
foreign catalog tables from Intelligence.

`CatalogSearchFacade` supplies plain embedding input, indexing targets, duplicate
references and paged semantic candidates. It initializes/updates only catalog-owned
search columns. No entity, repository, manager, SQL fragment or vector table crosses
the public boundary. The text/tag score calculations and hard predicates move
unchanged to owner SQL; public evidence uses primitive values and arrays.

Intelligence combines that evidence with its own vectors through a parameterized
recordset, using its existing SQL weights and distance calculations. A short
repeatable-read coordinator scope binds both owners to one MVCC snapshot, including
all candidate pages and the persisted source vector for pure-vector similarity. Embedding generation happens before that read scope. Missing
index sweeps also combine catalog IDs and Intelligence index IDs in one snapshot.
Embedding generation and the subsequent catalog-index write retain the original
separate write ordering rather than inventing an atomic provider transaction.

Candidates are selected by increasing case ID in pages of at most 1,000. Each page
contributes its top pool; Intelligence merges those pools into the global top pool
before the unchanged MMR stage. It never caps the eligible population. Memory is
bounded by one page and the ranking pool. This adds database round trips for large
populations; provider requests do not hold the read transaction open. Ties retain
the old query's unspecified ordering rather than creating a new public sort promise.

Default deprecated exclusion, explicit status override, embedded exclusion, tag ANY
filtering versus tag similarity, case-insensitive metadata matching, folder scope,
project/all scope and candidate limits retain their existing behavior. The legacy
pure-vector methods continue including deprecated cases. Coverage analysis now uses
an owner capability while preserving independent population/reference failure
fallbacks. Chat active-case lookups use the existing scoped runnable-case capability.

Disposable PostgreSQL tests compare against the frozen pre-integration hybrid SQL
from cc64c7f, including exact results, scores and ordering over the filter matrix.
They cover pure-vector and missing-index behavior, derived document writes, scope,
concurrent catalog/vector edits, and global top-pool parity across more than 1,000
cases. The frozen SQL lives only in a test fixture and cannot be imported by
production code. Architecture validation continues rejecting that bypass.
