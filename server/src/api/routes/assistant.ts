// SDD IApi: the AI assistant (US-36, US-37, decision D-124). The route reads the request and calls the C-17 Assistant
// Service; the consumer role is checked by protectedRoutes.ts.
import type { RequestHandler } from 'express';
import { chatWithAssistant } from '../../services/assistant/assistantChatService.js';
import { askAssistant } from '../../services/assistant/assistantService.js';
import { authOf } from '../middleware/auth.js';

/** POST /assistant/messages {text, latitude, longitude, recentOfferIds?} */
export const assistantMessageHandler: RequestHandler = async (req, res) => {
  const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};
  res.json(await askAssistant(authOf(res).user.id, body));
};

/** D-127: POST /assistant/chat {messages: [{role, text}], latitude, longitude, shownOfferIds?} */
export const assistantChatHandler: RequestHandler = async (req, res) => {
  const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};
  res.json(await chatWithAssistant(authOf(res).user.id, body));
};
