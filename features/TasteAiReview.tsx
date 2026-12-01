import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Send, Sparkles } from 'lucide-react';
import type { LibraryEntry } from '../services/analytics';
import { openDeviceModel, runTasteAnalysis, tasteAiService } from '../services/taste-ai-client';
import { addCatalogueThemes, type buildTasteEvidence } from '../services/taste-ai-evidence';
import { readTasteRequest, tasteQuestionLimit, type TasteAiAnswer } from '../services/taste-ai-protocol';

type EvidenceCards = ReturnType<typeof buildTasteEvidence>;
type Turn = { question: string; answer: TasteAiAnswer };
const suggested = ['Do my favorite characters have anything in common?', 'What should I start from Planned?'];

export function TasteAiReview({ uid, format, evidence, onSelect }: {
  uid: string;
  format: string;
  evidence: EvidenceCards;
  onSelect: (entry: LibraryEntry) => void;
}) {
  const [service, setService] = useState<'checking' | 'device' | 'cloud' | null>('checking');
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [snapshot, setSnapshot] = useState<EvidenceCards>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController>();
  useEffect(() => {
    let active = true;
    void tasteAiService(uid).then(result => { if (active) setService(result); }, () => { if (active) setService(null); });
    return () => { active = false; pending.current?.abort(); };
  }, [uid]);

  async function analyze(prompt = '') {
    if (pending.current || !evidence.length || !service || service === 'checking') return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    const { signal } = controller;
    let session: Awaited<ReturnType<typeof openDeviceModel>> | undefined;
    try {
      // The native model may require the current click to begin downloading.
      if (service === 'device') session = await openDeviceModel(signal);
      const cards = prompt && snapshot.length ? snapshot : await addCatalogueThemes(evidence, signal).catch(() => evidence);
      const previous = prompt ? turns.at(-1)?.answer : undefined;
      const input = readTasteRequest({
        scope: format, evidence: cards.map(card => card.data), question: prompt,
        previous: previous && [previous.headline, ...previous.findings.map(finding => finding.text)].join(' '),
      });
      if (!input) throw new Error('There isn’t enough usable library evidence for an analysis yet.');
      signal.throwIfAborted();
      const answer = await runTasteAnalysis(input, uid, signal, session);
      if (signal.aborted) return;
      setSnapshot(cards);
      setTurns(current => prompt ? [...current.slice(-3), { question: prompt, answer }] : [{ question: '', answer }]);
      setQuestion('');
    } catch (failure) {
      if (!signal.aborted) setError(failure instanceof Error ? failure.message : 'Taste analysis is temporarily unavailable.');
    } finally {
      session?.destroy();
      if (pending.current === controller) pending.current = undefined;
      if (!signal.aborted) setBusy(false);
    }
  }

  const byId = new Map(snapshot.map(card => [card.data.id, card]));
  return <section className="stats-panel stats-taste-ai" aria-labelledby="taste-ai-heading">
    <div className="stats-panel-heading">
      <h2 className="flex items-center gap-2" id="taste-ai-heading"><Sparkles size={18} aria-hidden="true" /> Taste analysis</h2>
      {service && service !== 'checking' && <span>{service === 'device' ? 'On-device AI' : 'Cloudflare AI'}</span>}
    </div>
    <p>See what connects your favorite characters and stories, where your ratings break the pattern, and what to start next.</p>
    {service === 'cloud' && <p className="stats-taste-ai-disclosure">Generating sends selected titles, ratings, tracking signals, character favorites, and your question to Cloudflare for inference. Private notes stay in AniLog.</p>}
    {service === 'device' && <p className="stats-taste-ai-disclosure">Analysis runs in your browser. The first run may need to download the on-device model.</p>}
    {service === null && <p className="stats-taste-ai-disclosure">AI is unavailable in this browser on this Preview. Supported versions of desktop Chrome can run the on-device analysis.</p>}
    {service === 'checking' && <p className="stats-taste-ai-disclosure" role="status">Checking AI availability…</p>}
    {!evidence.length && <p className="stats-taste-ai-disclosure">Add favorites or log some titles to start an analysis.</p>}
    {service && service !== 'checking' && evidence.length > 0 && <>
      <button type="button" className="anilog-control stats-taste-analyze" disabled={busy} onClick={() => analyze()}>
        <Sparkles size={16} aria-hidden="true" />{turns.length ? 'Analyze again' : 'Analyze my taste'}
      </button>
      {turns.map(({ question: asked, answer }, index) => <article className="stats-taste-ai-response" key={index}>
        {asked && <p className="stats-taste-ai-question">{asked}</p>}
        <h3>{answer.headline}</h3>
        <div className="stats-taste-ai-grid">
          {answer.findings.map((finding, order) => <div className="stats-taste-ai-finding" key={order}>
            <h4>{finding.title}</h4>
            <p>{finding.text}</p>
            <div className="stats-taste-ai-citations" aria-label="Supporting evidence">
              {finding.evidence.map(id => {
                const card = byId.get(id);
                if (!card) return null;
                return card.entry
                  ? <button type="button" key={id} onClick={() => onSelect(card.entry)}>{card.data.title} <ArrowUpRight size={12} aria-hidden="true" /></button>
                  : <span key={id} title={card.data.facts}>{card.data.title}</span>;
              })}
            </div>
          </div>)}
        </div>
      </article>)}
      {turns.length > 0 && <div className="stats-taste-ai-followup">
        <div className="stats-taste-ai-citations" aria-label="Suggested questions">
          {suggested.map(prompt => <button type="button" disabled={busy} key={prompt} onClick={() => analyze(prompt)}>{prompt}</button>)}
        </div>
        <form onSubmit={event => { event.preventDefault(); if (question.trim()) void analyze(question.trim()); }}>
          <input className="anilog-control" aria-label="Ask about your taste" placeholder="Ask a follow-up…" value={question} maxLength={tasteQuestionLimit} onChange={event => setQuestion(event.target.value)} />
          <button type="submit" className="anilog-control" disabled={!question.trim() || busy}><Send size={15} aria-hidden="true" /> Ask</button>
        </form>
      </div>}
      {busy && <p role="status">Looking for patterns in your library…</p>}
      {error && <p className="stats-taste-ai-error" role="alert">{error}</p>}
    </>}
  </section>;
}
