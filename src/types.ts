export type TesterId = 'emil' | 'gustav' | 'hanna' | 'ingrid' | 'isak' | 'louise' | 'ludwig';

export interface Tester {
  id: TesterId;
  name: string;
  avatarColor: string;
  shortName: string;
  accentBg: string;
  favoriteStyle?: string;
}

export interface BeerDay {
  day: number; // 1 - 24
  brewery: string;
  name: string;
  style: string;
  abv: number;
  imageUrl?: string;
  systembolagetUrl: string;
  description: string;
  origin?: string;
  servingTemp?: string;
}

export interface UserRating {
  score: number; // 0.0 to 10.0 with 0.1 granularity
  notes?: string;
  flavorTags?: string[];
  hasImage?: boolean;
  ratedAt: string;
  updatedByUid?: string;
}

export type DayRatings = Partial<Record<TesterId, UserRating>>;

export type CalendarRatings = Record<number, DayRatings>;

export interface RatingReply {
  id: string;
  day: number;
  targetTesterId: TesterId;
  authorTesterId: TesterId;
  authorUid: string;
  text: string;
  createdAt: string;
  createdAtMs: number;
}

export type DayReplies = Partial<Record<TesterId, RatingReply[]>>;

export type CalendarReplies = Record<number, DayReplies>;
