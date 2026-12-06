# ADR-003: Hybrid RAG Pipeline (`corbenix_unaccent` FTS + 768-d pgvector HNSW + RRF `k=60`, `pypdf` Chunking & Token Budget)

- **Status:** Accepted
- **Date:** 2026-12-06
- **Owner:** Corbenix Architecture (`T-021`)

## Context

Users store mixed Vietnamese and technical notes as well as reference `.pdf`, `.md`, and `.txt` documents in Corbenix Memory. Retrieval queries blend exact ASCII identifiers (`4401`, `hmac.compare_digest`, `pgvector`), accented Vietnamese, unaccented Vietnamese (`tieng viet khong dau`), and conceptual/morphological phrasing. Pure vector search underperforms on exact symbols and short IDs, while pure full-text search misses synonyms and morphological variants. Furthermore, injected RAG context must obey strict token limits inside slim self-hosted containers without pulling multi-hundred-MB ML/tokenizer runtimes.

## Decision

Standardize Memory ingestion, retrieval, and context assembly around four composable mechanisms:

1. **Dual-Channel Hybrid Search with RRF (`k=60`) (`apps/api/app/modules/memory/hybrid_search.py` & `repository.py`):**
   - **Lexical Channel:** PostgreSQL GIN `search_tsv` normalized through an immutable `corbenix_unaccent` function so accented and unaccented Vietnamese tokens match cleanly, using OR-joined sanitized `query_tokens` (`build_tsquery`).
   - **Semantic Channel:** Fixed `768`-dimensional embeddings (`assert_embedding_dims`) stored in `pgvector` HNSW (`vector_cosine_ops`) filtered by a similarity threshold (`VECTOR_SIMILARITY_FLOOR = 0.25`, tunable per embedding provider).
   - **Fusion (`rrf_fuse`):** Combines top `CANDIDATE_POOL = 50` FTS and vector rankings using Reciprocal Rank Fusion `1 / (60 + rank)`, boosting documents matched by both channels without fragile cross-model score normalization.
2. **Citation-Aware Document Parsing & Overlapping Chunking (`apps/api/app/modules/memory/doc_parser.py`):**
   - Supports `.pdf` (via `pypdf.PdfReader`), `.md`/`.markdown`, and `.txt` up to `MAX_DOCUMENT_BYTES = 10 MiB`.
   - Splits extracted page/heading sections into overlapping `900`-character chunks (`DEFAULT_CHUNK_SIZE_CHARS = 900`, `DEFAULT_CHUNK_OVERLAP_CHARS = 150`) with sentence-boundary snapping and preserved `page_number` / `section_title` citations.
3. **Pure-Stdlib Unicode/Vietnamese Token Budget (`apps/api/app/core/token_budget.py`):**
   - `estimate_tokens` approximates BPE token density cleanly using pure Python (`~0.25` ASCII/whitespace, `~0.42` non-ASCII Latin such as precomposed Vietnamese vowels, `~0.22` combining marks, `~1.0` CJK/emoji).
   - `trim_context_chunks` packs highest-ranked chunks inside `DEFAULT_MAX_CONTEXT_TOKENS = 1800` and trims boundary chunks cleanly down to `MIN_PARTIAL_CHUNK_TOKENS = 60`.

## Consequences

### Positive
- **Verified Retrieval Lift:** In `tests/evals/test_retrieval_eval.py` (measured in `docs/BENCHMARKS.md`), Hybrid RRF (`k=60`) meets strict Recall@5 (`>= 0.90`) and MRR (`>= 0.80`) floors and matches or beats single-channel FTS-only and Vector-only baselines.
- **Zero Heavy ML Dependencies in API Container:** `pypdf` and pure-stdlib token estimation keep the multi-stage API image lean and cold-start fast.
- **Grounded Citations:** Every stored document chunk keeps origin filename, page number, and heading section metadata for Q&A responses.

### Trade-offs
- Fixing schema dimensionality at `768` (`EMBEDDING_DIMENSIONS = 768`) requires migrating or re-indexing if adopting an embedding model whose native vector dimension cannot project/truncate cleanly to `768`.
- Pure-stdlib token estimation is an analytical heuristic rather than model-exact BPE tokenization, so prompts leave a safety buffer relative to hard provider limits.
