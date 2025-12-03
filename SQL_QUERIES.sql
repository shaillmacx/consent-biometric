-- ==========================================
-- SQL ЗАПРОСЫ ДЛЯ ПОЛУЧЕНИЯ ДАННЫХ ИЗ SUPABASE
-- ==========================================
-- Скопируйте нужные запросы в SQL Editor Supabase

-- ==========================================
-- 1. ОСНОВНЫЕ ЗАПРОСЫ
-- ==========================================

-- Получить все записи верификации
SELECT 
    id,
    user_id,
    email,
    selfie_url,
    passport_front_url,
    passport_back_url,
    consent_personal,
    consent_biometric,
    consent_privacy,
    consent_storage,
    status,
    created_at,
    updated_at
FROM verifications
ORDER BY created_at DESC;

-- Получить последние 20 записей
SELECT * FROM verifications
ORDER BY created_at DESC
LIMIT 20;

-- ==========================================
-- 2. ФИЛЬТРАЦИЯ ПО СТАТУСУ
-- ==========================================

-- Все ожидающие проверки
SELECT * FROM verifications
WHERE status = 'pending'
ORDER BY created_at DESC;

-- Все одобренные
SELECT * FROM verifications
WHERE status = 'approved'
ORDER BY created_at DESC;

-- Все отклонённые
SELECT * FROM verifications
WHERE status = 'rejected'
ORDER BY created_at DESC;

-- ==========================================
-- 3. ПОИСК ПО ПОЛЬЗОВАТЕЛЮ
-- ==========================================

-- По user_id (замените UUID)
SELECT * FROM verifications
WHERE user_id = '00000000-0000-0000-0000-000000000000'
ORDER BY created_at DESC;

-- По email
SELECT * FROM verifications
WHERE email = 'user@example.com'
ORDER BY created_at DESC;

-- По части email
SELECT * FROM verifications
WHERE email ILIKE '%gmail%'
ORDER BY created_at DESC;

-- ==========================================
-- 4. СТАТИСТИКА
-- ==========================================

-- Общая статистика
SELECT 
    COUNT(*) as total,
    COUNT(*) FILTER (WHERE status = 'pending') as pending,
    COUNT(*) FILTER (WHERE status = 'approved') as approved,
    COUNT(*) FILTER (WHERE status = 'rejected') as rejected
FROM verifications;

-- Статистика по дням
SELECT 
    DATE(created_at) as date,
    COUNT(*) as total,
    COUNT(*) FILTER (WHERE status = 'pending') as pending,
    COUNT(*) FILTER (WHERE status = 'approved') as approved,
    COUNT(*) FILTER (WHERE status = 'rejected') as rejected
FROM verifications
WHERE created_at >= NOW() - INTERVAL '30 days'
GROUP BY DATE(created_at)
ORDER BY date DESC;

-- ==========================================
-- 5. ПОИСК ПО ДАТЕ
-- ==========================================

-- За последние 7 дней
SELECT * FROM verifications
WHERE created_at >= NOW() - INTERVAL '7 days'
ORDER BY created_at DESC;

-- За сегодня
SELECT * FROM verifications
WHERE DATE(created_at) = CURRENT_DATE
ORDER BY created_at DESC;

-- За конкретный период
SELECT * FROM verifications
WHERE created_at >= '2024-01-01'
  AND created_at < '2024-02-01'
ORDER BY created_at DESC;

-- ==========================================
-- 6. ОБНОВЛЕНИЕ СТАТУСА
-- ==========================================

-- Одобрить верификацию (замените ID)
UPDATE verifications
SET status = 'approved',
    updated_at = NOW()
WHERE id = '00000000-0000-0000-0000-000000000000'
RETURNING *;

-- Отклонить верификацию
UPDATE verifications
SET status = 'rejected',
    updated_at = NOW()
WHERE id = '00000000-0000-0000-0000-000000000000'
RETURNING *;

-- ==========================================
-- 7. ПРОВЕРКА ДАННЫХ
-- ==========================================

-- Записи без фотографий
SELECT 
    id,
    email,
    status,
    CASE WHEN selfie_url IS NULL THEN 'Нет' ELSE 'Есть' END as selfie,
    CASE WHEN passport_front_url IS NULL THEN 'Нет' ELSE 'Есть' END as passport_front,
    CASE WHEN passport_back_url IS NULL THEN 'Нет' ELSE 'Есть' END as passport_back
FROM verifications
WHERE selfie_url IS NULL 
   OR passport_front_url IS NULL 
   OR passport_back_url IS NULL
ORDER BY created_at DESC;

-- Записи без email или user_id
SELECT * FROM verifications
WHERE email IS NULL OR user_id IS NULL
ORDER BY created_at DESC;

-- ==========================================
-- 8. СВЯЗЬ С ПОЛЬЗОВАТЕЛЯМИ
-- ==========================================

-- Записи с информацией о пользователе из auth.users
SELECT 
    v.id,
    v.email as verification_email,
    v.status,
    v.created_at,
    u.email as user_email,
    u.created_at as user_created_at
FROM verifications v
LEFT JOIN auth.users u ON v.user_id = u.id
ORDER BY v.created_at DESC
LIMIT 50;

-- ==========================================
-- 9. АНАЛИТИКА
-- ==========================================

-- Количество верификаций на пользователя
SELECT 
    user_id,
    email,
    COUNT(*) as verification_count,
    MAX(created_at) as last_verification,
    COUNT(*) FILTER (WHERE status = 'approved') as approved_count
FROM verifications
GROUP BY user_id, email
ORDER BY verification_count DESC;

-- Пользователи с несколькими верификациями
SELECT 
    user_id,
    email,
    COUNT(*) as count
FROM verifications
GROUP BY user_id, email
HAVING COUNT(*) > 1
ORDER BY count DESC;

-- ==========================================
-- 10. ЭКСПОРТ ДАННЫХ
-- ==========================================

-- Для экспорта в CSV (используйте в Supabase Dashboard)
SELECT 
    id,
    email,
    status,
    TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI:SS') as created_at,
    selfie_url,
    passport_front_url,
    passport_back_url,
    consent_personal,
    consent_biometric,
    consent_privacy,
    consent_storage
FROM verifications
ORDER BY created_at DESC;

-- ==========================================
-- 11. ПОЛЕЗНЫЕ ЗАПРОСЫ ДЛЯ АДМИНИСТРАТОРОВ
-- ==========================================

-- Все записи с полной информацией (для админов)
SELECT 
    v.*,
    u.email as auth_email,
    u.created_at as user_registered_at
FROM verifications v
LEFT JOIN auth.users u ON v.user_id = u.id
ORDER BY v.created_at DESC;

-- Статистика по согласиям
SELECT 
    COUNT(*) FILTER (WHERE consent_personal = true) as consent_personal_count,
    COUNT(*) FILTER (WHERE consent_biometric = true) as consent_biometric_count,
    COUNT(*) FILTER (WHERE consent_privacy = true) as consent_privacy_count,
    COUNT(*) FILTER (WHERE consent_storage = true) as consent_storage_count,
    COUNT(*) as total
FROM verifications;

-- ==========================================
-- 12. ОЧИСТКА ДАННЫХ (ОСТОРОЖНО!)
-- ==========================================

-- Удалить старые записи (старше 90 дней)
-- DELETE FROM verifications
-- WHERE created_at < NOW() - INTERVAL '90 days'
--   AND status IN ('approved', 'rejected');

-- Удалить тестовые записи
-- DELETE FROM verifications
-- WHERE email LIKE '%test%' OR email LIKE '%example%';

-- ==========================================
-- 13. СОЗДАНИЕ ИНДЕКСОВ (для производительности)
-- ==========================================

-- Создать индексы для быстрого поиска
CREATE INDEX IF NOT EXISTS idx_verifications_user_id ON verifications(user_id);
CREATE INDEX IF NOT EXISTS idx_verifications_email ON verifications(email);
CREATE INDEX IF NOT EXISTS idx_verifications_status ON verifications(status);
CREATE INDEX IF NOT EXISTS idx_verifications_created_at ON verifications(created_at DESC);

-- ==========================================
-- 14. ПРОВЕРКА ИНДЕКСОВ
-- ==========================================

-- Посмотреть все индексы таблицы
SELECT 
    indexname,
    indexdef
FROM pg_indexes
WHERE tablename = 'verifications';

-- ==========================================
-- 15. РАЗМЕР ТАБЛИЦЫ
-- ==========================================

-- Размер таблицы и количество записей
SELECT 
    pg_size_pretty(pg_total_relation_size('verifications')) as total_size,
    pg_size_pretty(pg_relation_size('verifications')) as table_size,
    (SELECT COUNT(*) FROM verifications) as row_count;

