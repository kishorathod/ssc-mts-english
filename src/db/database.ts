import Dexie, { type Table } from 'dexie';
import type { AnswerIndex, Passage, Question, QuestionType } from '../schemas/question';
import type { ReviewStage } from '../lib/schedule';

export interface AttemptRecord {
  id?: number;
  questionId: string;
  type: QuestionType;
  selected: AnswerIndex | null;
  isCorrect: boolean;
  timeMs: number;
  mode: 'practice' | 'passage' | 'mock' | 'mistake' | 'vocab';
  mockId?: string;
  answeredAt: number;
}

export type ReviewKind = 'mistake' | 'vocab';

export interface ReviewItemRecord {
  id: string; // `${kind}:${questionId}`
  questionId: string;
  kind: ReviewKind;
  stage: ReviewStage; // 0=1d, 1=3d, 2=7d, 3=15d, 4=mastered
  nextDueAt: number | null;
  lastReviewedAt: number | null;
  mastered: boolean;
  createdAt: number;
}

export interface MockItemRecord {
  questionId: string;
  selected: AnswerIndex | null;
  markedForReview: boolean;
  timeMs: number;
  optionOrder: [number, number, number, number];
}

export interface MockTestRecord {
  id: string;
  paperId?: string;
  startedAt: number;
  finishedAt: number;
  durationMinutes: number;
  score: number;
  maxScore: number;
  correct: number;
  wrong: number;
  skipped: number;
  items: MockItemRecord[];
}

export interface PaperRecord {
  id: string;
  name: string;
  year: number;
  date: string;
  shift: string;
  questionIds: string[]; // exactly 25 question IDs in original paper order
  verified: boolean;
  verifiedAt: number | null;
  createdAt: number;
}

export interface ReportRecord {
  id: string;
  questionId: string;
  note: string;
  status: 'open' | 'resolved';
  createdAt: number;
  resolvedAt: number | null;
}

export type ThemeSetting = 'light' | 'dark';

export interface SettingRecord {
  key: string;
  value: string;
}

export class SscMtsDatabase extends Dexie {
  questions!: Table<Question, string>;
  passages!: Table<Passage, string>;
  attempts!: Table<AttemptRecord, number>;
  reviewItems!: Table<ReviewItemRecord, string>;
  mockTests!: Table<MockTestRecord, string>;
  papers!: Table<PaperRecord, string>;
  reports!: Table<ReportRecord, string>;
  settings!: Table<SettingRecord, string>;

  constructor(name = 'ssc-mts-english-db') {
    super(name);
    this.version(1).stores({
      questions: 'id, type, rule, passageId, checked, difficulty',
      passages: 'id',
      attempts: '++id, questionId, type, mockId, answeredAt',
      reviewItems: 'id, [kind+questionId], kind, nextDueAt, stage',
      mockTests: 'id, startedAt',
      reports: 'id, questionId, status',
      settings: 'key',
    });
    this.version(2).stores({
      questions: 'id, type, rule, passageId, checked, difficulty',
      passages: 'id',
      attempts: '++id, questionId, type, mockId, answeredAt',
      reviewItems: 'id, [kind+questionId], kind, nextDueAt, stage',
      mockTests: 'id, startedAt, paperId',
      papers: 'id, year, verified',
      reports: 'id, questionId, status',
      settings: 'key',
    });
  }
}

export const db = new SscMtsDatabase();
