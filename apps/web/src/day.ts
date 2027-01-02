/** The day in the second scene: a mess that falls into order as you scroll. */
export interface DayTask {
  /** What the board says: when it's for. */
  when: string;
  /** When it gets ticked. */
  done: string;
  title: string;
  note?: string;
  tone: string;
  /** Where it lies in the mess, 0 to 1 across and down the board, and how it's turned, in degrees. */
  x: number;
  y: number;
  turn: number;
  /** Its place in the queue to fall. */
  order: number;
}

export const DAY: DayTask[] = [
  { when: "08:00", done: "08:20", title: "Get up and shower", tone: "#E6CF8F", x: 0.06, y: 0.86, turn: -8, order: 4 },
  { when: "09:00", done: "11:00", title: "Study for the exam", note: "It’s today", tone: "#8EC8F8", x: 0.8, y: 0.9, turn: 6, order: 2 },
  { when: "13:00", done: "13:40", title: "Lunch", tone: "#F4B48E", x: 0.16, y: 0.1, turn: 9, order: 5 },
  { when: "15:00", done: "17:00", title: "Exam", tone: "#F09C9C", x: 0.93, y: 0.38, turn: -12, order: 1 },
  { when: "by 18:00", done: "17:20", title: "Email the university", note: "Before they close", tone: "#B9A6F0", x: 0.1, y: 0.46, turn: 7, order: 3 },
  { when: "19:00", done: "20:10", title: "Gym", tone: "#A8CC8C", x: 0.62, y: 0.08, turn: -6, order: 6 },
  { when: "by 21:00", done: "20:50", title: "Buy groceries", note: "It can wait", tone: "#96DCC0", x: 0.47, y: 0.6, turn: -4, order: 0 },
];

export const TONES = DAY.map((t) => t.tone);
