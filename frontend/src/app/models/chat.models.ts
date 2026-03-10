export type MessageRole = 'user' | 'assistant';

export interface ChatMessage {
  role: MessageRole;
  content: string;
  timestamp: Date;
  pending?: boolean;
}

export interface ChatRequest {
  message: string;
  sessionId?: string;
}

export interface ChatResponse {
  sessionId: string;
  reply: string;
  timestamp: string;
}

export interface HistoryResponse {
  sessionId: string;
  messages: Array<{ role: MessageRole; content: string }>;
}
