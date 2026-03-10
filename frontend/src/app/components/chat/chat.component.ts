import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewChecked,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChatService } from '../../services/chat.service';
import { MessageBubbleComponent } from '../message-bubble/message-bubble.component';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, MessageBubbleComponent],
  templateUrl: './chat.component.html',
  styleUrls: ['./chat.component.scss'],
})
export class ChatComponent implements OnInit, AfterViewChecked {
  @ViewChild('messageList') private messageListRef!: ElementRef<HTMLDivElement>;

  inputText = '';
  private shouldScroll = false;

  constructor(public chatService: ChatService) {}

  ngOnInit(): void {
    // Restore session from localStorage if available
    const savedSession = localStorage.getItem('chat_session_id');
    if (savedSession) {
      this.chatService.sessionId.set(savedSession);
      this.chatService.loadHistory().subscribe();
    }
  }

  ngAfterViewChecked(): void {
    if (this.shouldScroll) {
      this.scrollToBottom();
      this.shouldScroll = false;
    }
  }

  send(): void {
    const text = this.inputText.trim();
    if (!text || this.chatService.isLoading()) return;

    this.inputText = '';
    this.shouldScroll = true;
    this.chatService.sendMessage(text);

    // Persist session id after first message
    const sid = this.chatService.sessionId();
    if (sid) localStorage.setItem('chat_session_id', sid);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  clearChat(): void {
    this.chatService.clearSession();
    localStorage.removeItem('chat_session_id');
  }

  private scrollToBottom(): void {
    try {
      const el = this.messageListRef.nativeElement;
      el.scrollTop = el.scrollHeight;
    } catch (_) {}
  }

  trackById(index: number): number {
    return index;
  }

  get messages() { return this.chatService.messages(); }
  get isLoading() { return this.chatService.isLoading(); }
  get errorMsg() { return this.chatService.error(); }
  get hasMessages() { return this.messages.length > 0; }
}
