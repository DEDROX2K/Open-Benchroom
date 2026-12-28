// Search by meaning (docs/DECISIONS.md, "AI harness"): turns text into numbers with the local embedding model in
// LM Studio. Nothing is kept or logged here. Answers { vectors: null } when there is no such model, and the search then
// goes by words alone.
const MAX = 32, CHARS = 2000;

export async function embed(gateway, { texts, kind } = {}, { timeoutMs = 60000 } = {}) {
  const list = (Array.isArray(texts) ? texts : []).slice(0, MAX).map(t => String(t ?? '').slice(0, CHARS));
  if (!list.length) return { vectors: [] };
  const signal = () => AbortSignal.timeout(timeoutMs);
  const known = await gateway.fetch(gateway.url('/v1/models'), { signal: signal() });
  const ids = known.ok ? ((await known.json()).data || []).map(m => m.id) : [];
  const model = ids.find(id => /nomic.*embed|embed.*nomic/i.test(id)) || ids.find(id => /embed/i.test(id));
  if (!model) return { vectors: null };
  // Nomic was trained to be told which side of the search it is reading
  const prefix = /nomic/i.test(model) ? (kind === 'query' ? 'search_query: ' : 'search_document: ') : '';
  const res = await gateway.fetch(gateway.url('/v1/embeddings'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, input: list.map(t => prefix + t) }), signal: signal() });
  if (!res.ok) return { vectors: null };
  const data = (await res.json()).data || [];
  return { vectors: data.length === list.length ? data.map(d => d.embedding) : null };
}
