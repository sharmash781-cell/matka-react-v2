/**
 * Compound Multi-Step Natural-Language Action Executor & Post-Execution Verifier
 * Pure ES module (works in Browser and Node.js).
 *
 * Pipeline:
 *   1. Multilingual normalization + compound clause splitting (Telugu/Hindi/Tenglish/English/Typos)
 *   2. Sequential deterministic execution via supplied single-command executor
 *   3. Post-execution verification checking coordinate bounds, applied filters & delta counts
 *
 * Keeps Undo/Redo atomic: a 3-step sentence pushes ONE reversible state snapshot.
 */

import {
  splitCompoundCommand,
  translateVisualCommandToCanonical
} from './languageEngine.js';

/**
 * Verifies that all custom annotations sit inside valid chart bounds and reports exact state deltas.
 */
export const verifyVisualState = (prevState, nextState, stepResults, lab) => {
  const issues = [];
  const rows = lab?.rows || 0;
  const cols = lab?.cols || 0;
  const anns = nextState?.customAnnotations || [];

  let outOfBounds = 0;
  if (rows > 0 && cols > 0) {
    for (const ann of anns) {
      if (ann.r !== undefined && (ann.r < 0 || ann.r >= rows)) outOfBounds++;
      if (ann.c !== undefined && (ann.c < 0 || ann.c >= cols)) outOfBounds++;
      if (ann.r1 !== undefined && (ann.r1 < 0 || ann.r1 >= rows)) outOfBounds++;
      if (ann.r2 !== undefined && (ann.r2 < 0 || ann.r2 >= rows)) outOfBounds++;
      if (ann.c1 !== undefined && (ann.c1 < 0 || ann.c1 >= cols)) outOfBounds++;
      if (ann.c2 !== undefined && (ann.c2 < 0 || ann.c2 >= cols)) outOfBounds++;
    }
  }
  if (outOfBounds > 0) {
    issues.push(`${outOfBounds} annotation coordinate(s) out of chart bounds`);
  }

  const prevCount = prevState?.customAnnotations?.length || 0;
  const nextCount = anns.length;
  const annDelta = nextCount - prevCount;
  const appliedCount = stepResults.filter((s) => s.applied).length;
  const skippedCount = stepResults.length - appliedCount;

  if (stepResults.length > 0 && appliedCount === 0) {
    issues.push('No clause produced a state change');
  }

  const stateChanges = [];
  if (annDelta > 0) stateChanges.push(`+${annDelta} marker(s)`);
  if (annDelta < 0) stateChanges.push(`${annDelta} marker(s)`);
  if (prevState?.directionFilter !== nextState?.directionFilter) {
    stateChanges.push(`dir=${nextState.directionFilter}`);
  }
  if (prevState?.colorOverride !== nextState?.colorOverride) {
    stateChanges.push(`color=${nextState.colorOverride || 'default'}`);
  }
  if (prevState?.hideRepeated !== nextState?.hideRepeated) {
    stateChanges.push(`hideRepeated=${nextState.hideRepeated}`);
  }
  if (prevState?.onlyExact !== nextState?.onlyExact) {
    stateChanges.push(`onlyExact=${nextState.onlyExact}`);
  }
  if (prevState?.zoomScale !== nextState?.zoomScale) {
    stateChanges.push(`zoom=${Math.round((nextState.zoomScale || 1) * 100)}%`);
  }

  return {
    ok: issues.length === 0 && appliedCount > 0,
    totalSteps: stepResults.length,
    appliedSteps: appliedCount,
    skippedSteps: skippedCount,
    annDelta,
    totalCustomAnnotations: nextCount,
    changes: stateChanges,
    issues,
    badge:
      issues.length === 0 && appliedCount > 0
        ? `VERIFIED (${appliedCount}/${stepResults.length})`
        : skippedCount > 0 && appliedCount > 0
        ? `PARTIAL (${appliedCount}/${stepResults.length})`
        : 'CHECK'
  };
};

/**
 * Executes single OR compound multi-step natural language commands atomically.
 */
export const executeCompoundVisualPlan = (rawCommandText, visualState, lab, selectedFinding, singleExecutor) => {
  const raw = String(rawCommandText || '').trim();
  if (!raw) {
    return {
      nextState: visualState,
      historyOp: 'none',
      reply: 'Type a visual command first.',
      steps: [],
      verification: null
    };
  }

  // Split into atomic clauses while keeping "connect 69 and 32" intact
  const rawClauses = splitCompoundCommand(raw);
  if (rawClauses.length === 0) {
    return {
      nextState: visualState,
      historyOp: 'none',
      reply: 'Type a visual command first.',
      steps: [],
      verification: null
    };
  }

  // Fast path: single clause
  if (rawClauses.length === 1) {
    const canonical = translateVisualCommandToCanonical(rawClauses[0]);
    const res = singleExecutor(canonical || rawClauses[0], visualState, lab, selectedFinding);
    // Do not treat undo/redo/analyze/reset as compound state-push verification failures
    if (res.historyOp === 'undo' || res.historyOp === 'redo' || res.historyOp === 'restore' || res.analyzeNumber) {
      return {
        ...res,
        steps: [{ raw: rawClauses[0], canonical, applied: true, reply: res.reply }],
        verification: null
      };
    }
    const stepResults = [{ raw: rawClauses[0], canonical, applied: res.historyOp === 'push' || res.historyOp === 'reset', reply: res.reply }];
    const verification = verifyVisualState(visualState, res.nextState, stepResults, lab);
    return {
      ...res,
      steps: stepResults,
      verification
    };
  }

  // Multi-step compound execution!
  let curState = visualState;
  let anyPush = false;
  let focusRow;
  let analyzeNumber;
  let terminalHistoryOp = null;
  const stepResults = [];

  for (const clause of rawClauses) {
    const canonical = translateVisualCommandToCanonical(clause);
    const res = singleExecutor(canonical || clause, curState, lab, selectedFinding);

    if (res.historyOp === 'undo' || res.historyOp === 'redo' || res.historyOp === 'restore') {
      terminalHistoryOp = res.historyOp;
      stepResults.push({ raw: clause, canonical, applied: true, reply: res.reply });
      continue;
    }
    if (res.analyzeNumber) {
      analyzeNumber = res.analyzeNumber;
      stepResults.push({ raw: clause, canonical, applied: true, reply: res.reply });
      continue;
    }
    if (res.historyOp === 'push' || res.historyOp === 'reset') {
      curState = res.nextState;
      anyPush = true;
      if (res.focusRow !== undefined) focusRow = res.focusRow;
      stepResults.push({ raw: clause, canonical, applied: true, reply: res.reply });
    } else {
      stepResults.push({ raw: clause, canonical, applied: false, reply: res.reply });
    }
  }

  if (terminalHistoryOp && !anyPush) {
    return {
      nextState: visualState,
      historyOp: terminalHistoryOp,
      reply: stepResults[stepResults.length - 1]?.reply || 'Updated history.',
      steps: stepResults,
      verification: null
    };
  }

  const verification = verifyVisualState(visualState, curState, stepResults, lab);
  const summaryLines = stepResults.filter((s) => s.applied).map((s) => s.reply);
  const reply = summaryLines.length > 0
    ? `${verification.badge}: ${summaryLines.join(' | ')}`
    : `Could not execute compound command (${rawClauses.length} clauses checked).`;

  return {
    nextState: curState,
    historyOp: anyPush ? 'push' : 'none',
    reply,
    focusRow,
    analyzeNumber,
    steps: stepResults,
    verification
  };
};
