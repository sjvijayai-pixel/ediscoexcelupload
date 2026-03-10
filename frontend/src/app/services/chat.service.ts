import { Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import {
  ChatMessage,
  ChatRequest,
  ChatResponse,
  HistoryResponse,
} from '../models/chat.models';

@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly apiBase = 'http://localhost:3000/api';

  // Reactive state using signals
  readonly messages = signal<ChatMessage[]>([]);
  readonly sessionId = signal<string | null>(null);
  readonly isLoading = signal(false);
  readonly error = signal<string | null>(null);

  constructor(private http: HttpClient) {}

  /** Send a message and append both the user message and AI reply to state. */
  sendMessage(text: string): void {
    if (!text.trim() || this.isLoading()) return;

    const userMsg: ChatMessage = {
      role: 'user',
      content: text.trim(),
      timestamp: new Date(),
    };

    // Optimistic: add user message + loading placeholder
    const loadingMsg: ChatMessage = {
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      pending: true,
    };

    this.messages.update((msgs) => [...msgs, userMsg, loadingMsg]);
    this.isLoading.set(true);
    this.error.set(null);

    const body: ChatRequest = {
      message: text.trim(),
      sessionId: this.sessionId() ?? undefined,
    };

    this.http
      .post<ChatResponse>(`${this.apiBase}/chat`, body)
      .pipe(
        tap((res) => {
          this.sessionId.set(res.sessionId);
          const assistantMsg: ChatMessage = {
            role: 'assistant',
            content: res.reply,
            timestamp: new Date(res.timestamp),
          };
          // Replace the loading placeholder with the real reply
          this.messages.update((msgs) => [
            ...msgs.filter((m) => !m.pending),
            assistantMsg,
          ]);
        }),
        catchError((err: HttpErrorResponse) => {
          this.messages.update((msgs) => msgs.filter((m) => !m.pending));
          this.error.set(err.error?.error ?? 'Network error. Please try again.');
          return throwError(() => err);
        })
      )
      .subscribe({
        complete: () => this.isLoading.set(false),
        error: () => this.isLoading.set(false),
      });
  }

  /** Load existing history from the server for the current session. */
  loadHistory(): Observable<HistoryResponse> {
    const sid = this.sessionId();
    if (!sid) return throwError(() => new Error('No active session'));

    return this.http.get<HistoryResponse>(`${this.apiBase}/chat/${sid}/history`).pipe(
      tap((res) => {
        const msgs: ChatMessage[] = res.messages.map((m) => ({
          role: m.role,
          content: m.content,
          timestamp: new Date(),
        }));
        this.messages.set(msgs);
      }),
      catchError((err) => {
        this.error.set('Failed to load history.');
        return throwError(() => err);
      })
    );
  }

  /** Clear conversation context on both client and server. */
  clearSession(): void {
    const sid = this.sessionId();
    if (sid) {
      this.http.delete(`${this.apiBase}/chat/${sid}`).subscribe();
    }
    this.messages.set([]);
    this.sessionId.set(null);
    this.error.set(null);
  }
}
