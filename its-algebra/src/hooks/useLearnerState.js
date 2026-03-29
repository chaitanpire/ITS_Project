/**
 * useLearnerState.js
 * Central React hook managing all learner state with localStorage persistence.
 * Provides actions for: answering questions, requesting hints, completing remedial,
 * navigating nodes, and reading adaptive insights.
 */

import { useState, useCallback, useEffect } from 'react';
import {
  buildInitialLearnerState,
  processAttempt,
  resolveNodeStatus,
  MASTERY_THRESHOLD,
} from '../engine/learnerModel.js';
import {
  classifyLearner,
  getAdaptiveDifficulty,
  getPersonalizedMessage,
  getMostUrgentIntervention,
  getNextRecommendation,
} from '../engine/adaptationEngine.js';
import { KNOWLEDGE_NODES } from '../data/knowledgeNodes.js';
import { ASSESSMENT_BANK } from '../data/assessmentBank.js';
import { HINT_SCAFFOLDS } from '../data/hintScaffolds.js';
import { REMEDIAL_CONTENT } from '../data/remedialContent.js';

const STORAGE_KEY = 'aq_learner_state_v2';

// ─────────────────────────────────────────────
// Persistence helpers
// ─────────────────────────────────────────────
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveToStorage(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // silent fail (private browsing, storage full, etc.)
  }
}

// ─────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────
export function useLearnerState() {
  const [learnerState, setLearnerState] = useState(() => {
    return loadFromStorage() || buildInitialLearnerState();
  });

  // Current navigation state
  const [currentNodeId, setCurrentNodeId] = useState(null);
  const [currentView, setCurrentView] = useState('dashboard'); // 'dashboard' | 'learn' | 'practice' | 'remedial'
  const [currentQuestions, setCurrentQuestions] = useState([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [currentHintLevel, setCurrentHintLevel] = useState(0);
  const [questionStartTime, setQuestionStartTime] = useState(null);
  const [lastFeedback, setLastFeedback] = useState(null);
  const [showRemedial, setShowRemedial] = useState(false);
  const [sessionLog, setSessionLog] = useState([]);

  // Persist state to localStorage on every update
  useEffect(() => {
    saveToStorage(learnerState);
  }, [learnerState]);

  // ─────────────────────────────────────────────
  // Navigation
  // ─────────────────────────────────────────────
  const navigateTo = useCallback((view, nodeId = null) => {
    setCurrentView(view);
    if (nodeId) setCurrentNodeId(nodeId);
    setLastFeedback(null);
  }, []);

  const startLearn = useCallback((nodeId) => {
    setCurrentNodeId(nodeId);
    setCurrentView('learn');
    setLastFeedback(null);
  }, []);

  const startPractice = useCallback((nodeId) => {
    const questions = ASSESSMENT_BANK[nodeId] || [];

    // Adaptive question ordering: prioritise difficulty based on learner profile
    const profile = classifyLearner(learnerState, nodeId);
    const targetDifficulty = getAdaptiveDifficulty(profile, learnerState.nodeStates[nodeId]?.mastery || 0);

    // Sort: questions at target difficulty first, then others
    const sorted = [...questions].sort((a, b) => {
      const aDist = Math.abs(a.difficulty - targetDifficulty);
      const bDist = Math.abs(b.difficulty - targetDifficulty);
      return aDist - bDist;
    });

    setCurrentNodeId(nodeId);
    setCurrentQuestions(sorted);
    setCurrentQuestionIndex(0);
    setCurrentHintLevel(0);
    setCurrentView('practice');
    setShowRemedial(false);
    setLastFeedback(null);
    setQuestionStartTime(Date.now());
  }, [learnerState]);

  const goToDashboard = useCallback(() => {
    setCurrentView('dashboard');
    setCurrentNodeId(null);
    setLastFeedback(null);
  }, []);

  // ─────────────────────────────────────────────
  // Answering Questions
  // ─────────────────────────────────────────────
  const submitAnswer = useCallback((selectedOption) => {
    const question = currentQuestions[currentQuestionIndex];
    if (!question || !currentNodeId) return null;

    const isCorrect = selectedOption === question.correct;
    const timeSpent = questionStartTime ? Math.round((Date.now() - questionStartTime) / 1000) : 10;
    const errorTag = !isCorrect ? (question.errorTags?.[selectedOption] || 'unknown_error') : null;
    const explanation = question.explanations?.[selectedOption] || question.explanations?.correct;

    // Determine hint level used for scoring
    const hintLevelUsed = currentHintLevel;

    const { newState, pointsEarned, masteryDelta, shouldTriggerRemedial } = processAttempt(
      learnerState,
      currentNodeId,
      isCorrect,
      hintLevelUsed,
      errorTag,
      timeSpent
    );

    setLearnerState(newState);

    const profile = classifyLearner(newState, currentNodeId);
    const feedbackEvent = isCorrect
      ? hintLevelUsed > 0 ? 'correct_with_hint' : 'correct_first'
      : 'incorrect_encourage';
    const message = getPersonalizedMessage(feedbackEvent, profile, newState.streak);

    const feedback = {
      isCorrect,
      selectedOption,
      correctAnswer: question.correct,
      explanation,
      message,
      pointsEarned,
      masteryDelta,
      errorTag,
      shouldTriggerRemedial,
      hintLevelUsed,
      newMastery: newState.nodeStates[currentNodeId].mastery,
    };

    setLastFeedback(feedback);
    setSessionLog((prev) => [...prev, { ...feedback, questionId: question.id, nodeId: currentNodeId }]);

    // If mastery achieved, generate congratulations
    if (newState.nodeStates[currentNodeId].mastery >= MASTERY_THRESHOLD &&
        learnerState.nodeStates[currentNodeId].mastery < MASTERY_THRESHOLD) {
      feedback.masteryAchieved = true;
      feedback.message = getPersonalizedMessage('mastery_achieved', profile, newState.streak);
    }

    return feedback;
  }, [currentQuestions, currentQuestionIndex, currentNodeId, currentHintLevel, questionStartTime, learnerState]);

  // ─────────────────────────────────────────────
  // Hint System
  // ─────────────────────────────────────────────
  const requestHint = useCallback(() => {
    const newLevel = Math.min(currentHintLevel + 1, 3);
    setCurrentHintLevel(newLevel);
    return newLevel;
  }, [currentHintLevel]);

  const getHintText = useCallback((level) => {
    const question = currentQuestions[currentQuestionIndex];
    if (!question) return null;
    const hints = HINT_SCAFFOLDS[question.id];
    if (!hints) return null;
    return hints[`L${level}`] || null;
  }, [currentQuestions, currentQuestionIndex]);

  // ─────────────────────────────────────────────
  // Move to Next Question
  // ─────────────────────────────────────────────
  const nextQuestion = useCallback((triggerRemedial = false) => {
    if (triggerRemedial) {
      setShowRemedial(true);
      return;
    }

    const nextIndex = currentQuestionIndex + 1;
    if (nextIndex >= currentQuestions.length) {
      // Practice session complete
      setCurrentQuestionIndex(nextIndex); // advance past end so getCurrentQuestion() returns null
      setCurrentView('practice_complete');
    } else {
      setCurrentQuestionIndex(nextIndex);
      setCurrentHintLevel(0);
      setLastFeedback(null);
      setQuestionStartTime(Date.now());
    }
  }, [currentQuestionIndex, currentQuestions.length]);

  // ─────────────────────────────────────────────
  // Remedial Complete
  // ─────────────────────────────────────────────
  const completeRemedial = useCallback(() => {
    setShowRemedial(false);
    setCurrentHintLevel(0);
    setLastFeedback(null);
    setQuestionStartTime(Date.now());
    // Don't advance question — learner retries the same question
  }, []);

  // ─────────────────────────────────────────────
  // Reset (new learner)
  // ─────────────────────────────────────────────
  const resetAll = useCallback(() => {
    const fresh = buildInitialLearnerState();
    setLearnerState(fresh);
    saveToStorage(fresh);
    setCurrentView('dashboard');
    setCurrentNodeId(null);
    setSessionLog([]);
  }, []);

  // ─────────────────────────────────────────────
  // Computed / Adaptive Insights
  // ─────────────────────────────────────────────
  const getLearnerProfile = useCallback((nodeId) => {
    return classifyLearner(learnerState, nodeId || currentNodeId);
  }, [learnerState, currentNodeId]);

  const getAdaptiveInsights = useCallback(() => {
    const urgentIntervention = getMostUrgentIntervention(learnerState.flaggedPatterns);
    const nextRec = getNextRecommendation(learnerState);
    return { urgentIntervention, nextRec };
  }, [learnerState]);

  const getNodeInfo = useCallback((nodeId) => {
    const node = KNOWLEDGE_NODES.find((n) => n.id === nodeId);
    const state = learnerState.nodeStates[nodeId];
    return { node, state };
  }, [learnerState]);

  const getRemedialContent = useCallback((nodeId) => {
    return REMEDIAL_CONTENT[nodeId] || null;
  }, []);

  const getCurrentQuestion = useCallback(() => {
    return currentQuestions[currentQuestionIndex] || null;
  }, [currentQuestions, currentQuestionIndex]);

  const isNodeAccessible = useCallback((nodeId) => {
    const status = resolveNodeStatus(nodeId, learnerState.nodeStates);
    return status !== 'locked';
  }, [learnerState]);

  // ─────────────────────────────────────────────
  // Return API
  // ─────────────────────────────────────────────
  return {
    // State
    learnerState,
    currentNodeId,
    currentView,
    currentQuestions,
    currentQuestionIndex,
    currentHintLevel,
    lastFeedback,
    showRemedial,
    sessionLog,

    // Navigation
    startLearn,
    startPractice,
    goToDashboard,
    navigateTo,

    // Actions
    submitAnswer,
    requestHint,
    getHintText,
    nextQuestion,
    completeRemedial,
    resetAll,

    // Queries
    getLearnerProfile,
    getAdaptiveInsights,
    getNodeInfo,
    getRemedialContent,
    getCurrentQuestion,
    isNodeAccessible,

    // Data references
    KNOWLEDGE_NODES,
    ASSESSMENT_BANK,
  };
}

export default useLearnerState;
