-- Up Migration

-- D-106 (US-36, US-37): the AI assistant's limits. The language model must answer within time_limit_seconds, or the
-- consumer is told the assistant is unavailable and uses the map (E-AST-02); typed text is at most max_text_length
-- characters. Placeholders until the team measures them (open question).
INSERT INTO settings (key, value, description, source) VALUES
  ('ASSISTANT', '{"time_limit_seconds": 8, "max_text_length": 200}',
   'AI assistant: time limit for the language model and the longest typed message',
   'Decision D-106; FR-AST-01, FR-AST-02, E-AST-02');

-- Down Migration

DELETE FROM settings WHERE key = 'ASSISTANT';
