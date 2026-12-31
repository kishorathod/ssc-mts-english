import type { AnswerIndex, Question, QuestionType } from '../schemas/question';

const PINNED_OPTION_PATTERN = /^\s*(no\s+error|no\s+improvement)\s*\.?\s*$/i;

export interface ShuffledOptionsResult {
  options: [string, string, string, string];
  answer: AnswerIndex;
  /** optionOrder[newIndex] === originalIndex */
  optionOrder: [number, number, number, number];
}

export function isPinnedOptionText(text: string): boolean {
  return PINNED_OPTION_PATTERN.test(text);
}

export function shouldShuffleType(type: QuestionType): boolean {
  return type !== 'spot_error';
}

/**
 * Shuffles answer options while keeping:
 * - all options fixed for `spot_error` questions
 * - any "No error" or "No improvement" option at its original index
 *
 * The returned `answer` always points to the correct option in the shuffled array.
 */
export function shuffleQuestionOptions(
  question: Pick<Question, 'type' | 'options' | 'answer'>,
  rng: () => number = Math.random,
): ShuffledOptionsResult {
  const identityOrder: [number, number, number, number] = [0, 1, 2, 3];

  if (!shouldShuffleType(question.type)) {
    return {
      options: [...question.options] as [string, string, string, string],
      answer: question.answer,
      optionOrder: identityOrder,
    };
  }

  const fixedPositions = new Set<number>();
  const movableIndices: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    if (isPinnedOptionText(question.options[i])) {
      fixedPositions.add(i);
    } else {
      movableIndices.push(i);
    }
  }

  // Fisher-Yates shuffle on movable original indices.
  const shuffledMovable = [...movableIndices];
  for (let i = shuffledMovable.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledMovable[i], shuffledMovable[j]] = [shuffledMovable[j], shuffledMovable[i]];
  }

  const optionOrder: number[] = new Array(4);
  let cursor = 0;
  for (let i = 0; i < 4; i += 1) {
    if (fixedPositions.has(i)) {
      optionOrder[i] = i;
    } else {
      optionOrder[i] = shuffledMovable[cursor];
      cursor += 1;
    }
  }

  const typedOrder = optionOrder as [number, number, number, number];
  const options = typedOrder.map((origIdx) => question.options[origIdx]) as [
    string,
    string,
    string,
    string,
  ];
  const newAnswer = typedOrder.indexOf(question.answer) as AnswerIndex;

  return {
    options,
    answer: newAnswer,
    optionOrder: typedOrder,
  };
}
