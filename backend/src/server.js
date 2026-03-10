require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const { ChatAnthropic } = require('@langchain/anthropic');
const { ChatPromptTemplate, MessagesPlaceholder } = require('@langchain/core/prompts');
const { RunnableWithMessageHistory } = require('@langchain/core/runnables');
const { InMemoryChatMessageHistory } = require('@langchain/core/chat_history');
const { AIMessage, HumanMessage } = require('@langchain/core/messages');

const app = express();

app.use(cors({ origin: '*' }));
app.use(express.json());

// ─── Session Store ───────────────────────────────────────────────────────────
// sessionId → InMemoryChatMessageHistory
const sessionHistories = new Map();
const SESSION_TTL_MS = parseInt(process.env.SESSION_TTL_MS || '3600000', 10);

function getHistory(sessionId) {
  if (!sessionHistories.has(sessionId)) {
    sessionHistories.set(sessionId, {
      history: new InMemoryChatMessageHistory(),
      lastUsed: Date.now(),
    });
  }
  const entry = sessionHistories.get(sessionId);
  entry.lastUsed = Date.now();
  return entry.history;
}

// Prune stale sessions every 15 minutes
setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of sessionHistories.entries()) {
    if (now - entry.lastUsed > SESSION_TTL_MS) {
      sessionHistories.delete(id);
    }
  }
}, 15 * 60 * 1000);

// ─── LangChain Setup ─────────────────────────────────────────────────────────
const llm = new ChatAnthropic({
  model: 'claude-sonnet-4-6',
  apiKey: process.env.ANTHROPIC_API_KEY,
  temperature: 0.7,
  maxTokens: 2048,
});

const prompt = ChatPromptTemplate.fromMessages([
  [
    'system',
    `You are a helpful, knowledgeable assistant for the Edisco platform.
You help users with Excel uploads, data management, and Airflow pipeline questions.
Be concise and professional. When users ask follow-up questions, use the conversation
history to provide contextually relevant answers.`,
  ],
  new MessagesPlaceholder('history'),
  ['human', '{input}'],
]);

const chain = prompt.pipe(llm);

const chainWithHistory = new RunnableWithMessageHistory({
  runnable: chain,
  getMessageHistory: (sessionId) => getHistory(sessionId),
  inputMessagesKey: 'input',
  historyMessagesKey: 'history',
});

// ─── Routes ───────────────────────────────────────────────────────────────────

/**
 * POST /api/chat
 * Body: { message: string, sessionId?: string }
 * Returns: { sessionId, reply, timestamp }
 */
app.post('/api/chat', async (req, res) => {
  try {
    const { message, sessionId } = req.body;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'message is required and must be a non-empty string' });
    }

    const sid = sessionId || uuidv4();

    const response = await chainWithHistory.invoke(
      { input: message.trim() },
      { configurable: { sessionId: sid } }
    );

    res.json({
      sessionId: sid,
      reply: response.content,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[POST /api/chat] Error:', err.message);
    res.status(500).json({ error: 'Failed to process message. Check server logs.' });
  }
});

/**
 * GET /api/chat/:sessionId/history
 * Returns: { sessionId, messages: Array<{ role, content, timestamp }> }
 */
app.get('/api/chat/:sessionId/history', async (req, res) => {
  try {
    const { sessionId } = req.params;

    if (!sessionHistories.has(sessionId)) {
      return res.json({ sessionId, messages: [] });
    }

    const history = getHistory(sessionId);
    const raw = await history.getMessages();

    const messages = raw.map((msg) => ({
      role: msg instanceof HumanMessage ? 'user' : 'assistant',
      content: msg.content,
    }));

    res.json({ sessionId, messages });
  } catch (err) {
    console.error('[GET /api/chat/history] Error:', err.message);
    res.status(500).json({ error: 'Failed to retrieve history.' });
  }
});

/**
 * DELETE /api/chat/:sessionId
 * Clears the conversation history for a session.
 */
app.delete('/api/chat/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  sessionHistories.delete(sessionId);
  res.json({ message: `Session ${sessionId} cleared.` });
});

/**
 * GET /api/health
 */
app.get('/api/health', (_, res) => {
  res.json({ status: 'ok', sessions: sessionHistories.size, timestamp: new Date().toISOString() });
});

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '3000', 10);
app.listen(PORT, () => {
  console.log(`✅  Chat API running → http://localhost:${PORT}`);
  console.log(`    Health check  → http://localhost:${PORT}/api/health`);
});
