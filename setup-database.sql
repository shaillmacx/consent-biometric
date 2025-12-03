-- ==========================================
-- SQL скрипт для настройки базы данных Supabase
-- ==========================================

-- 1. Создание таблицы verifications
CREATE TABLE IF NOT EXISTS verifications (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  selfie_url TEXT,
  passport_front_url TEXT,
  passport_back_url TEXT,
  consent_personal BOOLEAN DEFAULT false,
  consent_biometric BOOLEAN DEFAULT false,
  consent_privacy BOOLEAN DEFAULT false,
  consent_storage BOOLEAN DEFAULT false,
  user_agent TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Добавить поля, если таблица уже существует
DO $$ 
BEGIN
  -- Добавить user_id
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'verifications' AND column_name = 'user_id'
  ) THEN
    ALTER TABLE verifications ADD COLUMN user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
  
  -- Добавить email
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'verifications' AND column_name = 'email'
  ) THEN
    ALTER TABLE verifications ADD COLUMN email TEXT;
  END IF;
END $$;

-- 2. Создание индексов для быстрого поиска
CREATE INDEX IF NOT EXISTS idx_verifications_status ON verifications(status);
CREATE INDEX IF NOT EXISTS idx_verifications_created_at ON verifications(created_at DESC);

-- 3. Функция для автоматического обновления updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- 4. Триггер для автоматического обновления updated_at
DROP TRIGGER IF EXISTS update_verifications_updated_at ON verifications;
CREATE TRIGGER update_verifications_updated_at
    BEFORE UPDATE ON verifications
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- 5. Включение Row Level Security (RLS)
ALTER TABLE verifications ENABLE ROW LEVEL SECURITY;

-- 6. Политики доступа (RLS Policies)

-- Политика для вставки (INSERT) - разрешить всем
DROP POLICY IF EXISTS "Allow inserts" ON verifications;
CREATE POLICY "Allow inserts" ON verifications
    FOR INSERT
    WITH CHECK (true);

-- Политика для чтения (SELECT) - разрешить всем
DROP POLICY IF EXISTS "Allow reads" ON verifications;
CREATE POLICY "Allow reads" ON verifications
    FOR SELECT
    USING (true);

-- Политика для обновления (UPDATE) - разрешить всем (можно ограничить)
DROP POLICY IF EXISTS "Allow updates" ON verifications;
CREATE POLICY "Allow updates" ON verifications
    FOR UPDATE
    USING (true)
    WITH CHECK (true);

-- Политика для удаления (DELETE) - разрешить всем (можно ограничить)
DROP POLICY IF EXISTS "Allow deletes" ON verifications;
CREATE POLICY "Allow deletes" ON verifications
    FOR DELETE
    USING (true);

-- ==========================================
-- ПРИМЕЧАНИЯ:
-- ==========================================
-- 1. После выполнения этого скрипта создайте Storage Bucket:
--    - Название: verification-photos
--    - Public: true (для публичного доступа)
--
-- 2. Настройте политики Storage:
--    - INSERT: разрешить всем
--    - SELECT: разрешить всем (для публичного доступа)
--
-- 3. Для более строгой безопасности измените политики RLS
--    в соответствии с вашими требованиями

