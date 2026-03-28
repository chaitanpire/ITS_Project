import React, { useState } from 'react';

export default function RemedialLesson({ its }) {
  const { currentNodeId, getRemedialContent, getNodeInfo, completeRemedial, goToDashboard } = its;
  const remedial = getRemedialContent(currentNodeId);
  const { node } = getNodeInfo(currentNodeId);

  const [phase, setPhase] = useState('lesson'); // 'lesson' | 'retry' | 'done'
  const [retrySelected, setRetrySelected] = useState(null);
  const [retrySubmitted, setRetrySubmitted] = useState(false);

  if (!remedial || !node) {
    completeRemedial();
    return null;
  }

  const handleRetrySubmit = () => {
    if (!retrySelected) return;
    setRetrySubmitted(true);
  };

  const handleContinue = () => {
    completeRemedial();
  };

  return (
    <div className="remedial-page">
      {/* ── Header ── */}
      <div className="remedial-header" style={{ background: node.color + '15', borderBottom: `3px solid ${node.color}` }}>
        <div className="remedial-badge" style={{ background: node.color }}>
          🔄 Micro-Lesson
        </div>
        <h2>{remedial.title}</h2>
        <p className="remedial-subtitle">
          Let's revisit this concept — a fresh angle makes all the difference!
        </p>
      </div>

      {phase === 'lesson' && (
        <div className="remedial-content">
          {/* Story / Context */}
          <div className="remedial-story card" style={{ borderLeft: `4px solid ${node.color}` }}>
            <h3>📖 Let's Think About It Differently</h3>
            {remedial.story.split('\n').filter(Boolean).map((line, i) => (
              <p key={i}>{line.trim()}</p>
            ))}
          </div>

          {/* Core Concept */}
          <div className="remedial-concept card">
            <h3>💡 The Key Idea</h3>
            <div className="concept-box">
              {remedial.concept.split('\n').filter(Boolean).map((line, i) => (
                <p key={i} className="concept-line">{line.trim()}</p>
              ))}
            </div>
          </div>

          {/* Analogy */}
          <div className="remedial-analogy card" style={{ borderLeft: `4px solid ${node.color}` }}>
            <h3>🎨 Remember It This Way</h3>
            <p className="analogy-text">{remedial.analogy}</p>
          </div>

          <button
            className="btn btn-primary btn-lg"
            onClick={() => setPhase('retry')}
          >
            I'm Ready to Try Again! →
          </button>
        </div>
      )}

      {phase === 'retry' && (
        <div className="remedial-retry card">
          <h3>✏️ Quick Check</h3>
          <p className="retry-intro">Let's confirm the concept has clicked:</p>

          <div className="retry-question">
            <p className="retry-stem">{remedial.retryTask.stem}</p>
            <p className="retry-hint">💭 {remedial.retryTask.hint}</p>
          </div>

          <div className="options-grid">
            {remedial.retryTask.options.map((opt) => {
              let cls = 'option';
              if (retrySubmitted) {
                if (opt === remedial.retryTask.correct) cls = 'option correct';
                else if (opt === retrySelected) cls = 'option incorrect';
                else cls = 'option dimmed';
              } else if (retrySelected === opt) {
                cls = 'option selected';
              }
              return (
                <button
                  key={opt}
                  className={cls}
                  onClick={() => !retrySubmitted && setRetrySelected(opt)}
                  disabled={retrySubmitted}
                >
                  {opt}
                  {retrySubmitted && opt === remedial.retryTask.correct && <span className="opt-icon correct-icon">✓</span>}
                </button>
              );
            })}
          </div>

          {!retrySubmitted ? (
            <button
              className="btn btn-primary"
              disabled={!retrySelected}
              onClick={handleRetrySubmit}
            >
              Check Answer
            </button>
          ) : (
            <div className="retry-feedback">
              {retrySelected === remedial.retryTask.correct ? (
                <div className="retry-success">
                  <p>🎉 Correct! Great — the concept has clicked. Let's continue with the practice!</p>
                </div>
              ) : (
                <div className="retry-fail">
                  <p>
                    The correct answer is <strong>{remedial.retryTask.correct}</strong>.
                    That's okay — take another look at the lesson above when you need to.
                  </p>
                </div>
              )}
              <button className="btn btn-primary btn-lg" onClick={handleContinue}>
                Continue Practice →
              </button>
            </div>
          )}

          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setPhase('lesson')}
          >
            ← Back to Lesson
          </button>
        </div>
      )}

      <button className="btn btn-ghost btn-sm remedial-exit" onClick={goToDashboard}>
        Return to Dashboard
      </button>
    </div>
  );
}
