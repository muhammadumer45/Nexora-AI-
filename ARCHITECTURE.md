# Nexora AI — System Architecture

## End-to-End RAG Pipeline
1. **Document Ingestion (Frontend):** Extracts structured text from PDF, DOCX, PPTX, TXT, MD, and CSV files, using browser-based Tesseract OCR for scanned PDFs.
2. **Chunking & Indexing (Backend):** Splits extracted text into 500-token chunks with a 100-token overlap and stores embeddings isolated per `companyId` namespace.
3. **Hybrid Retrieval:** Combines dense vector search (Pinecone) with keyword and lexical overlap scoring (Supabase) to retrieve the top 5 context chunks.
4. **Grounded Generation:** Uses Groq LLM models to answer user queries strictly from retrieved company knowledge with source citations.