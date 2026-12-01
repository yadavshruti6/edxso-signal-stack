import React, { useEffect, useMemo, useState } from 'react';
import api from '../api.js';
import { Badge, Empty, ErrorBox, Loading, fmtDate } from '../components.jsx';

function parseOptions(q) {
  if (!q) return [];
  if (Array.isArray(q.options)) return q.options;
  if (typeof q.options_json === 'string') {
    try {
      const parsed = JSON.parse(q.options_json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  if (Array.isArray(q.options_json)) return q.options_json;
  return [];
}

export default function Interview({ activeCompany, activeId }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [multi, setMulti] = useState([]);
  const [ranking, setRanking] = useState([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [transcript, setTranscript] = useState(null);
  const [regenerating, setRegenerating] = useState(false);

  const load = async () => {
    if (!activeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getInterview(activeId);
      setData(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setIndex(0);
    setShowTranscript(false);
    setTranscript(null);
    setNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const questions = useMemo(() => {
    if (!data) return [];
    return data.questions || data.interview || [];
  }, [data]);

  const answersByQ = useMemo(() => {
    const map = {};
    const answers = data?.answers || [];
    for (const a of answers) map[a.question_id] = a;
    return map;
  }, [data]);

  const answeredCount = useMemo(
    () => questions.filter((q) => answersByQ[q.id]).length,
    [questions, answersByQ]
  );

  const current = questions[index] || null;
  const currentAnswer = current ? answersByQ[current.id] : null;
  const options = parseOptions(current);

  // Reset the input widgets whenever the current question changes.
  useEffect(() => {
    if (!current) return;
    const existing = answersByQ[current.id];
    const raw = existing?.answer;
    if (current.qtype === 'ranking') {
      let arr = [];
      if (Array.isArray(raw)) arr = raw;
      else if (typeof raw === 'string') {
        try {
          arr = JSON.parse(raw);
        } catch {
          arr = [];
        }
      }
      setRanking(Array.isArray(arr) && arr.length ? arr : [...options]);
    } else if (current.qtype === 'selection') {
      let arr = [];
      if (Array.isArray(raw)) arr = raw;
      else if (typeof raw === 'string') {
        try {
          arr = JSON.parse(raw);
        } catch {
          arr = raw ? [raw] : [];
        }
      }
      setMulti(arr);
    } else {
      setAnswer(typeof raw === 'string' ? raw : raw == null ? '' : JSON.stringify(raw));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, current?.id]);

  const submit = async ({ skipped = false, goNext = true } = {}) => {
    if (!current) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload = { question_id: current.id };
      if (skipped) {
        payload.skipped = true;
      } else if (current.qtype === 'ranking') {
        payload.answer = ranking;
      } else if (current.qtype === 'selection') {
        payload.answer = multi;
      } else {
        payload.answer = answer.trim();
      }
      if (currentAnswer) {
        // Editing an existing answer: use the answer-edit endpoint.
        await api.updateAnswer(currentAnswer.id, {
          answer: payload.answer,
          skipped: payload.skipped || false,
        });
      } else {
        await api.answerQuestion(activeId, payload);
      }
      await load();
      if (goNext && index < questions.length - 1) setIndex(index + 1);
      else if (goNext) setNotice('Interview complete — all 10 questions answered or skipped.');
    } catch (err) {
      setNotice(`Could not save the answer: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const moveRank = (item, dir) => {
    const i = ranking.indexOf(item);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ranking.length) return;
    const next = [...ranking];
    [next[i], next[j]] = [next[j], next[i]];
    setRanking(next);
  };

  const loadTranscript = async () => {
    try {
      const res = await api.getTranscript(activeId);
      setTranscript(res);
      setShowTranscript(true);
    } catch (err) {
      setNotice(`Could not load the transcript: ${err.message}`);
    }
  };

  const exportTranscript = async (format) => {
    try {
      await api.downloadTranscript(activeId, format);
    } catch (err) {
      setNotice(`Export failed: ${err.message}`);
    }
  };

  const regenerate = async () => {
    if (!window.confirm('Regenerate all 10 questions from the current company profile? Existing answers are kept where they still apply.')) return;
    setRegenerating(true);
    try {
      await api.generateInterview(activeId);
      setIndex(0);
      await load();
      setNotice('Interview questions regenerated — exactly 10, with at least 4 free-text, 2 selection and 1 ranking.');
    } catch (err) {
      setNotice(`Regeneration failed: ${err.message}`);
    } finally {
      setRegenerating(false);
    }
  };

  if (!activeCompany) {
    return (
      <div>
        <div className="page-head">
          <h1>Interview</h1>
        </div>
        <Empty title="No company selected">Add a company under Company Setup first.</Empty>
      </div>
    );
  }

  if (loading) return <Loading text="Loading interview…" />;
  if (error) return <ErrorBox error={error} onRetry={load} />;

  const typeLabel = (q) =>
    q.qtype === 'free-text'
      ? 'Free text'
      : q.qtype === 'selection'
        ? 'Selection'
        : q.qtype === 'ranking'
          ? 'Ranking'
          : q.qtype;

  const renderInput = () => {
    if (!current) return null;
    if (current.qtype === 'selection') {
      return (
        <div className="option-list">
          <p className="small muted">Select all that apply.</p>
          {options.length === 0 && (
            <p className="muted">No options were supplied for this question.</p>
          )}
          {options.map((opt) => (
            <label key={opt}>
              <input
                type="checkbox"
                checked={multi.includes(opt)}
                onChange={(e) =>
                  setMulti(
                    e.target.checked ? [...multi, opt] : multi.filter((x) => x !== opt)
                  )
                }
              />
              {opt}
            </label>
          ))}
        </div>
      );
    }
    if (current.qtype === 'ranking') {
      return (
        <div>
          <p className="small muted">
            Rank the options by expected impact — use the arrows to move an item up or down.
          </p>
          {ranking.map((opt, i) => (
            <div className="rank-item" key={opt}>
              <span className="rank-num">{i + 1}</span>
              <span>{opt}</span>
              <span className="rank-btns">
                <button className="small" disabled={i === 0} onClick={() => moveRank(opt, -1)}>
                  ↑
                </button>
                <button
                  className="small"
                  disabled={i === ranking.length - 1}
                  onClick={() => moveRank(opt, 1)}
                >
                  ↓
                </button>
              </span>
            </div>
          ))}
        </div>
      );
    }
    return (
      <textarea
        rows={5}
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        placeholder="Type your answer…"
      />
    );
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Interview — {activeCompany.name}</h1>
          <div className="sub">
            Adaptive founder interview: 10 questions, one at a time. Answers feed the monitoring
            terms and source discovery.
          </div>
        </div>
        <div className="actions">
          <button onClick={loadTranscript}>View transcript</button>
          <button onClick={() => exportTranscript('json')}>Export JSON</button>
          <button onClick={() => exportTranscript('md')}>Export Markdown</button>
          <button onClick={regenerate} disabled={regenerating}>
            {regenerating ? 'Regenerating…' : 'Regenerate questions'}
          </button>
        </div>
      </div>

      {notice && <div className="alert info">{notice}</div>}

      {questions.length === 0 ? (
        <Empty title="No interview questions yet">
          Questions are generated when a company is created. If this company was created before
          the interview engine ran, click “Regenerate questions”.
        </Empty>
      ) : (
        <>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <strong>
                Question {index + 1} of {questions.length}
              </strong>
              <span className="muted small">
                {answeredCount} of {questions.length} answered or skipped
              </span>
            </div>
            <div className="progress-track">
              <div style={{ width: `${(answeredCount / questions.length) * 100}%` }} />
            </div>

            {current && (
              <>
                <div style={{ marginBottom: 8 }}>
                  <Badge tone="teal">{typeLabel(current)}</Badge>{' '}
                  {current.topic && <Badge tone="grey">{current.topic}</Badge>}{' '}
                  {currentAnswer && <Badge tone="green">Answered</Badge>}
                  {currentAnswer?.skipped && <Badge tone="amber">Skipped</Badge>}
                </div>
                <h2 style={{ fontSize: 20 }}>{current.text}</h2>
                {renderInput()}
                <div className="form-actions">
                  <button
                    className="primary"
                    onClick={() => submit()}
                    disabled={
                      saving ||
                      (current.qtype === 'free-text' && !answer.trim() && !currentAnswer) ||
                      (current.qtype === 'selection' && multi.length === 0 && !currentAnswer)
                    }
                  >
                    {saving ? 'Saving…' : currentAnswer ? 'Save changes' : 'Save & next'}
                  </button>
                  {!currentAnswer && (
                    <button onClick={() => submit({ skipped: true })} disabled={saving}>
                      Skip
                    </button>
                  )}
                  <button disabled={index === 0} onClick={() => setIndex(index - 1)}>
                    ← Previous
                  </button>
                  <button
                    disabled={index >= questions.length - 1}
                    onClick={() => setIndex(index + 1)}
                  >
                    Next →
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="card">
            <h2>All questions</h2>
            <table>
              <tbody>
                {questions.map((q, i) => {
                  const a = answersByQ[q.id];
                  return (
                    <tr key={q.id} style={i === index ? { background: 'var(--teal-light)' } : {}}>
                      <td style={{ width: 36 }}>
                        <strong>{i + 1}</strong>
                      </td>
                      <td>
                        <button className="linklike" onClick={() => setIndex(i)}>
                          {q.text}
                        </button>
                        <div className="small muted">
                          {typeLabel(q)}
                          {q.topic ? ` · ${q.topic}` : ''}
                        </div>
                      </td>
                      <td>
                        {a ? (
                          a.skipped ? (
                            <Badge tone="amber">Skipped</Badge>
                          ) : (
                            <Badge tone="green">Answered</Badge>
                          )
                        ) : (
                          <Badge tone="grey">Pending</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="small muted">
              Click any question to open it and edit your answer.
            </p>
          </div>
        </>
      )}

      {showTranscript && transcript && (
        <div className="card">
          <h2>Transcript</h2>
          <p className="small muted">
            Generated {transcript.generated_at ? fmtDate(transcript.generated_at) : '—'} · includes
            every question, answer and skip.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Question</th>
                  <th>Answer</th>
                </tr>
              </thead>
              <tbody>
                {(transcript.entries || transcript.items || []).map((e, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{e.question || e.text}</td>
                    <td>
                      {e.skipped
                        ? '— skipped —'
                        : Array.isArray(e.answer)
                          ? e.answer.join(', ')
                          : e.answer || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(transcript.entries || []).length === 0 && (
            <p className="muted">
              The transcript endpoint returned no entries. Raw response is available via the JSON
              export.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
