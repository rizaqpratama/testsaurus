/**
 * Maximal Marginal Relevance (MMR) reranking.
 *
 * Reduces near-duplicate results by greedily picking candidates that are
 * both relevant to the query and dissimilar to already-selected results.
 */

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export interface MmrCandidate {
  id: number;
  embedding: number[];
  hybridScore: number;
}

/**
 * Returns an ordered list of candidate IDs selected by MMR.
 *
 * At each step picks the candidate maximising:
 *   (1 - λ) * hybridScore  −  λ * max_sim_to_selected
 *
 * @param queryEmbedding  Embedding of the search query
 * @param candidates      Pool of candidates (typically top 20 from hybrid SQL)
 * @param topK            Number of results to return (default 10)
 * @param diversityWeight λ — higher = more diverse results (default 0.3)
 */
export function maximalMarginalRelevance(
  queryEmbedding: number[],
  candidates: MmrCandidate[],
  topK = 10,
  diversityWeight = 0.3,
): number[] {
  if (!candidates.length) return [];
  const k = Math.min(topK, candidates.length);

  const selected: MmrCandidate[] = [];
  const remaining = [...candidates];

  while (selected.length < k && remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const c = remaining[i];
      const relevance = c.hybridScore;

      const maxSimilarityToSelected =
        selected.length === 0
          ? 0
          : Math.max(...selected.map((s) => cosineSimilarity(c.embedding, s.embedding)));

      const mmrScore =
        (1 - diversityWeight) * relevance - diversityWeight * maxSimilarityToSelected;

      if (mmrScore > bestScore) {
        bestScore = mmrScore;
        bestIdx = i;
      }
    }

    selected.push(remaining[bestIdx]);
    remaining.splice(bestIdx, 1);
  }

  return selected.map((c) => c.id);
}
