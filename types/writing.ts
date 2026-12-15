/** A writing topic in the list. */
export interface WritingTopicSummary {
  id: string;
  title: string;
  brief: string;
  /** Oldest first. */
  versions: { id: string; number: number; updatedAt: string }[];
  /** When the topic or any of its versions last changed. */
  updatedAt: string;
}

export interface WritingVersion {
  id: string;
  number: number;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface WritingTopic {
  id: string;
  title: string;
  brief: string;
  /** Oldest first. */
  versions: WritingVersion[];
}

/** Creating a topic: the new one, or the existing topic the AI thinks it is. */
export type CreateTopicResult =
  | { topicId: string; duplicate?: undefined }
  | { topicId?: undefined; duplicate: { id: string; title: string } };
