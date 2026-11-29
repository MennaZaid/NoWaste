-- Up Migration

-- D-127 (US-36, US-37, grounded chat): the chat's limits. The whole answer (every tool round) must come within
-- time_limit_seconds, or the consumer is told the assistant is unavailable and uses the map (E-AST-02); the model sees
-- the last max_history messages; it may call tools in at most max_tool_calls rounds; its reply is cut to
-- max_reply_length characters. The typed message length stays in the row ASSISTANT. Placeholders until the team
-- measures them (open question).
INSERT INTO settings (key, value, description, source) VALUES
  ('ASSISTANT-CHAT', '{"time_limit_seconds": 15, "max_history": 6, "max_tool_calls": 3, "max_reply_length": 800}',
   'AI assistant chat: time limit, messages the model sees, tool rounds and the longest reply',
   'Decision D-127; FR-AST-01, FR-AST-02, E-AST-02, NFR-05');

-- Down Migration

DELETE FROM settings WHERE key = 'ASSISTANT-CHAT';
