export interface Lesson {
  id: string;
  title: string;
  order_index: number;
}

export interface Topic {
  id: string;
  lesson_id: string;
  title_uz_cyr: string;
  order_index: number;
  youtube_url: string | null;
}

export interface Question {
  id: string;
  topic_id: string;
  question_uz_cyr: string;
  image_path: string | null;
  order_index: number;
}

export interface Answer {
  id: string;
  question_id: string;
  answer_uz_cyr: string;
  is_correct: boolean;
}

export interface Database {
  public: {
    Tables: {
      lessons: {
        Row: Lesson;
      };
      topics: {
        Row: Topic;
      };
      questions: {
        Row: Question;
      };
      answers: {
        Row: Answer;
      };
    };
  };
}

export interface TopicProgress {
  topicId: string;
  bestScore: number;
  completed: boolean;
  bestTimeSeconds?: number | null;
  bestTimeQuestionCount?: number | null;
}

export interface QuestionWithAnswers extends Question {
  answers: Answer[];
}

export interface TrafficSign {
  id: string;
  number: string;
  /** Category key: the Latin name as stored (used for grouping/order and the Russian lookup). */
  category: string;
  /** Category name in the student's letters (Cyrillic in 'uz'). */
  category_label?: string;
  title: string;
  description: string;
  image_path: string | null;
  image_url: string | null;
}
