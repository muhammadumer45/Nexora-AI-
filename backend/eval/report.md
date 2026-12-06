# Offline RAG evaluation

This is not a live Pinecone or Groq accuracy claim. It checks chunk coverage and the lexical retrieval path on a labeled fixture.

This report does not claim 99.99% accuracy. Live accuracy depends on the uploaded documents, Pinecone embeddings, the reranker, and Groq.

- Chunks: 4
- Chunk coverage: 100.0%
- Mode accuracy (knowledge vs general): 100.0%
- Recall@5: 100.0%
- Precision@5: 20.0%
- MRR: 0.917
- Context precision: 91.7%
- Context recall: 100.0%
- Faithfulness: 100.0%
- Answer correctness (token F1): 84.6%
- Citation accuracy: 91.7%

| Case | Expected | Actual | Recall@5 | Faithfulness |
| --- | --- | --- | --- | --- |
| direct-date | knowledge | knowledge | 100.0% | 100.0% |
| number | knowledge | knowledge | 100.0% | 100.0% |
| methodology | knowledge | knowledge | 100.0% | 100.0% |
| multi-page | knowledge | knowledge | 100.0% | 100.0% |
| table-like | knowledge | knowledge | 100.0% | 100.0% |
| exact-name | knowledge | knowledge | 100.0% | 100.0% |
| missing | general | general | — | — |
| unrelated | general | general | — | — |
