-- Up Migration

-- D-131 (US-36, US-37): Groq's free plan allows about 7,000 input tokens a minute, and each chat request carried the
-- 15 nearby offers. The number of nearby offers given to the model before it is asked is now a setting, 8 by
-- default (a placeholder until the team measures it; open question).
UPDATE settings
SET value = value || '{"max_nearby_offers": 8}'::jsonb,
    source = source || '; D-131 max_nearby_offers'
WHERE key = 'ASSISTANT-CHAT';

-- Down Migration

UPDATE settings
SET value = value - 'max_nearby_offers',
    source = replace(source, '; D-131 max_nearby_offers', '')
WHERE key = 'ASSISTANT-CHAT';
