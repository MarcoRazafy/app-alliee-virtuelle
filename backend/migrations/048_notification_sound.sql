ALTER TABLE user_alarm_sounds ADD COLUMN IF NOT EXISTS notification_sound varchar(30) NOT NULL DEFAULT 'ding';
