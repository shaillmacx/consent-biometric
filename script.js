/**
 * Система верификации личности с Face ID и паспортом
 * Интеграция с Supabase для хранения данных
 */

// ==========================================
// НАСТРОЙКИ SUPABASE
// ==========================================
const SUPABASE_URL = 'https://vldlpkhbmqzxwcvaqhcd.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZsZGxwa2hibXF6eHdjdmFxaGNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ2Njk0NDcsImV4cCI6MjA4MDI0NTQ0N30.QW0EmGpWmaLRNgpetSdu94roE6B8lMsl08JvtgPJDQY';

// Инициализация Supabase клиента
let supabase = null;

function initSupabase() {
    try {
        // Обновляем статус на "проверка"
        updateConnectionStatus('checking', 'Инициализация...');
        
        // Проверяем доступность Supabase из CDN (версия 2.x)
        // В CDN версии Supabase доступен глобально как supabase
        if (typeof window.supabase !== 'undefined' && window.supabase.createClient) {
            supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
            console.log('✅ Supabase подключен! URL:', SUPABASE_URL);
            // Автоматически тестируем соединение
            testSupabaseConnection();
            return true;
        } else {
            // Ждём загрузки библиотеки (если скрипт ещё не загрузился)
            updateConnectionStatus('checking', 'Загрузка библиотеки...');
            const checkSupabase = setInterval(() => {
                if (typeof window.supabase !== 'undefined' && window.supabase.createClient) {
                    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
                    console.log('✅ Supabase подключен после загрузки! URL:', SUPABASE_URL);
                    clearInterval(checkSupabase);
                    // Тестируем соединение после подключения
                    testSupabaseConnection();
                }
            }, 50);
            
            // Останавливаем проверку через 5 секунд
            setTimeout(() => {
                clearInterval(checkSupabase);
                if (!supabase) {
                    console.warn('⚠️ Supabase SDK не загружен. Проверьте подключение скрипта.');
                    updateConnectionStatus('disconnected', 'Библиотека не загружена');
                } else {
                    // Тестируем соединение
                    testSupabaseConnection();
                }
            }, 5000);
            
            return false;
        }
    } catch (error) {
        console.error('❌ Ошибка инициализации Supabase:', error);
        updateConnectionStatus('disconnected', 'Ошибка инициализации');
        return false;
    }
}

/**
 * Обновляет визуальный индикатор статуса подключения
 */
function updateConnectionStatus(status, message) {
    const statusElement = document.getElementById('connectionStatus');
    if (!statusElement) return;
    
    statusElement.className = 'connection-status ' + status;
    const statusText = statusElement.querySelector('.status-text');
    if (statusText) {
        statusText.textContent = message;
    }
}

/**
 * Тестирует соединение с Supabase
 */
async function testSupabaseConnection() {
    if (!supabase) {
        console.warn('⚠️ Supabase клиент не инициализирован');
        updateConnectionStatus('disconnected', 'Supabase не подключен');
        return false;
    }

    try {
        console.log('🔍 Тестирование соединения с Supabase...');
        updateConnectionStatus('checking', 'Проверка подключения...');
        
        // Проверяем подключение через простой запрос к API
        // Пробуем получить список таблиц через запрос к схеме
        const { data, error } = await supabase
            .from('verifications')
            .select('id')
            .limit(1);

        if (error) {
            // Если таблица не существует, это нормально - просто проверяем, что соединение работает
            if (error.code === 'PGRST116' || error.message.includes('relation') || error.message.includes('does not exist')) {
                console.log('✅ Соединение с Supabase установлено!');
                console.log('ℹ️ Таблица "verifications" пока не создана. Это нормально.');
                console.log('📝 Для работы приложения создайте таблицу "verifications" в Supabase.');
                updateConnectionStatus('connected', 'Подключено (таблица не создана)');
                return true;
            } else {
                console.error('❌ Ошибка при тестировании соединения:', error);
                updateConnectionStatus('disconnected', 'Ошибка подключения: ' + error.message);
                return false;
            }
        }

        console.log('✅ Соединение с Supabase установлено успешно!');
        console.log('✅ Таблица "verifications" существует и доступна');
        if (data && data.length > 0) {
            console.log(`📊 Найдено записей в таблице: ${data.length}`);
            updateConnectionStatus('connected', `Подключено (${data.length} записей)`);
        } else {
            console.log('📊 Таблица пуста');
            updateConnectionStatus('connected', 'Подключено');
        }
        return true;
    } catch (error) {
        console.error('❌ Ошибка при тестировании соединения:', error);
        updateConnectionStatus('disconnected', 'Ошибка: ' + error.message);
        return false;
    }
}

class VerificationApp {
    constructor() {
        this.currentStep = 0; // Начинаем с авторизации
        this.totalSteps = 3;
        this.photos = {
            selfie: null,
            passportFront: null,
            passportBack: null
        };
        this.streams = {};
        this.validationTimers = {};
        this.verificationId = null;
        this.currentUser = null;
        
        this.init();
    }

    init() {
        this.bindElements();
        this.bindEvents();
        this.updateProgress();
        
        // Инициализируем Supabase
        initSupabase();
        
        // Устанавливаем начальное состояние - Регистрация активна (только если пользователь не авторизован)
        // checkAuth() вызовется позже и установит правильное состояние
        if (!this.currentUser) {
            this.switchAuthMode('register');
        }
    }

    bindElements() {
        // Прогресс
        this.progressFill = document.getElementById('progressFill');
        this.stepItems = document.querySelectorAll('.step-item');
        this.stepContents = document.querySelectorAll('.step-content');

        // Авторизация
        this.loginTab = document.getElementById('loginTab');
        this.registerTab = document.getElementById('registerTab');
        this.loginForm = document.getElementById('loginForm');
        this.registerForm = document.getElementById('registerForm');
        this.loginEmail = document.getElementById('loginEmail');
        this.loginPassword = document.getElementById('loginPassword');
        this.registerEmail = document.getElementById('registerEmail');
        this.registerPassword = document.getElementById('registerPassword');
        this.registerPasswordConfirm = document.getElementById('registerPasswordConfirm');
        this.loginError = document.getElementById('loginError');
        this.registerError = document.getElementById('registerError');
        this.loginPasswordToggle = document.getElementById('loginPasswordToggle');
        this.registerPasswordToggle = document.getElementById('registerPasswordToggle');
        this.registerPasswordConfirmToggle = document.getElementById('registerPasswordConfirmToggle');

        // Шаг 1: Селфи
        this.selfieVideo = document.getElementById('selfieVideo');
        this.selfieCanvas = document.getElementById('selfieCanvas');
        this.selfiePreview = document.getElementById('selfiePreview');
        this.selfiePlaceholder = document.getElementById('selfiePlaceholder');
        this.selfieStatus = document.getElementById('selfieStatus');
        this.captureSelfieBtn = document.getElementById('captureSelfie');
        this.retakeSelfieBtn = document.getElementById('retakeSelfie');
        this.useSelfieBtn = document.getElementById('useSelfie');

        // Шаг 2: Паспорт лицевая
        this.passportFrontVideo = document.getElementById('passportFrontVideo');
        this.passportFrontCanvas = document.getElementById('passportFrontCanvas');
        this.passportFrontPreview = document.getElementById('passportFrontPreview');
        this.passportFrontPlaceholder = document.getElementById('passportFrontPlaceholder');
        this.passportFrontStatus = document.getElementById('passportFrontStatus');
        this.capturePassportFrontBtn = document.getElementById('capturePassportFront');
        this.retakePassportFrontBtn = document.getElementById('retakePassportFront');
        this.usePassportFrontBtn = document.getElementById('usePassportFront');

        // Шаг 3: Паспорт обратная
        this.passportBackVideo = document.getElementById('passportBackVideo');
        this.passportBackCanvas = document.getElementById('passportBackCanvas');
        this.passportBackPreview = document.getElementById('passportBackPreview');
        this.passportBackPlaceholder = document.getElementById('passportBackPlaceholder');
        this.passportBackStatus = document.getElementById('passportBackStatus');
        this.capturePassportBackBtn = document.getElementById('capturePassportBack');
        this.retakePassportBackBtn = document.getElementById('retakePassportBack');
        this.usePassportBackBtn = document.getElementById('usePassportBack');

        // Навигация
        this.backToStep1Btn = document.getElementById('backToStep1');
        this.backToStep2Btn = document.getElementById('backToStep2');
        this.backToStep3Btn = document.getElementById('backToStep3');

        // Финальный шаг
        this.submitBtn = document.getElementById('submitVerification');
        this.consentCheckboxes = document.querySelectorAll('.consent-item input');
        this.userEmailInput = document.getElementById('userEmail');
        this.emailValidation = document.getElementById('emailValidation');
        
        // Превью финального шага
        this.summarySelfi = document.getElementById('summarySelfi');
        this.summaryFront = document.getElementById('summaryFront');
        this.summaryBack = document.getElementById('summaryBack');
    }

    bindEvents() {
        // Авторизация
        if (this.loginTab) {
            this.loginTab.addEventListener('click', () => this.switchAuthMode('login'));
        }
        if (this.registerTab) {
            this.registerTab.addEventListener('click', () => this.switchAuthMode('register'));
        }
        if (this.loginForm) {
            this.loginForm.addEventListener('submit', (e) => this.handleLogin(e));
        }
        if (this.registerForm) {
            this.registerForm.addEventListener('submit', (e) => this.handleRegister(e));
        }
        if (this.registerPasswordConfirm) {
            this.registerPasswordConfirm.addEventListener('input', () => this.validatePasswordMatch());
        }
        // Валидация в реальном времени для регистрации
        if (this.registerEmail) {
            this.registerEmail.addEventListener('input', () => {
                if (this.registerEmail.value.length > 0) {
                    this.validateRegisterEmail();
                } else {
                    this.clearFieldError('registerEmailError');
                    this.registerEmail.classList.remove('invalid');
                }
            });
            this.registerEmail.addEventListener('blur', () => this.validateRegisterEmail());
        }
        if (this.registerPassword) {
            this.registerPassword.addEventListener('input', () => {
                if (this.registerPassword.value.length > 0) {
                    this.validateRegisterPassword();
                    // Также проверяем совпадение паролей при изменении
                    if (this.registerPasswordConfirm && this.registerPasswordConfirm.value.length > 0) {
                        this.validatePasswordMatch();
                    }
                } else {
                    this.clearFieldError('registerPasswordError');
                    this.registerPassword.classList.remove('invalid');
                }
            });
            this.registerPassword.addEventListener('blur', () => this.validateRegisterPassword());
        }
        if (this.registerPasswordConfirm) {
            this.registerPasswordConfirm.addEventListener('input', () => {
                if (this.registerPasswordConfirm.value.length > 0) {
                    this.validatePasswordMatch();
                } else {
                    this.clearFieldError('passwordMatch');
                    this.registerPasswordConfirm.classList.remove('invalid');
                }
            });
        }
        
        // Кнопки переключения между формами
        const switchToLoginBtn = document.getElementById('switchToLoginBtn');
        const switchToRegisterBtn = document.getElementById('switchToRegisterBtn');
        if (switchToLoginBtn) {
            switchToLoginBtn.addEventListener('click', () => this.switchAuthMode('login'));
        }
        if (switchToRegisterBtn) {
            switchToRegisterBtn.addEventListener('click', () => this.switchAuthMode('register'));
        }
        if (this.loginPasswordToggle) {
            this.loginPasswordToggle.addEventListener('click', () => this.togglePassword('loginPassword'));
        }
        if (this.registerPasswordToggle) {
            this.registerPasswordToggle.addEventListener('click', () => this.togglePassword('registerPassword'));
        }
        if (this.registerPasswordConfirmToggle) {
            this.registerPasswordConfirmToggle.addEventListener('click', () => this.togglePassword('registerPasswordConfirm'));
        }

        // Кнопка выхода
        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => this.handleLogout());
        }

        // Проверяем, авторизован ли пользователь
        this.checkAuth();

        // Слушаем изменения авторизации
        if (supabase) {
            supabase.auth.onAuthStateChange(async (event, session) => {
                console.log('🔔 Auth state changed:', event, session?.user?.email);
                
                if (event === 'SIGNED_IN' && session && session.user) {
                    this.currentUser = session.user;
                    this.updateUserInfo();
                    console.log('✅ Пользователь вошёл в систему:', session.user.email);
                    
                    // Если мы на шаге авторизации, переходим к верификации
                    if (this.currentStep === 0) {
                        setTimeout(() => {
                            this.goToStep(1);
                        }, 300);
                    }
                } else if (event === 'SIGNED_OUT') {
                    this.currentUser = null;
                    this.hideUserInfo();
                    console.log('👋 Пользователь вышел из системы');
                    
                    // Возвращаемся к форме входа
                    if (this.currentStep !== 0) {
                        this.goToStep(0);
                    }
                } else if (event === 'TOKEN_REFRESHED' && session && session.user) {
                    this.currentUser = session.user;
                    this.updateUserInfo();
                    console.log('🔄 Токен обновлён');
                } else if (event === 'USER_UPDATED' && session && session.user) {
                    this.currentUser = session.user;
                    this.updateUserInfo();
                    console.log('👤 Данные пользователя обновлены');
                }
            });
        }

        // Шаг 1: Селфи
        this.selfiePlaceholder.addEventListener('click', () => this.startCamera('selfie'));
        this.captureSelfieBtn.addEventListener('click', () => this.capturePhoto('selfie'));
        this.retakeSelfieBtn.addEventListener('click', () => this.retakePhoto('selfie'));
        this.useSelfieBtn.addEventListener('click', () => this.usePhoto('selfie'));

        // Шаг 2: Паспорт лицевая
        this.passportFrontPlaceholder.addEventListener('click', () => this.startCamera('passportFront'));
        this.capturePassportFrontBtn.addEventListener('click', () => this.capturePhoto('passportFront'));
        this.retakePassportFrontBtn.addEventListener('click', () => this.retakePhoto('passportFront'));
        this.usePassportFrontBtn.addEventListener('click', () => this.usePhoto('passportFront'));

        // Шаг 3: Паспорт обратная
        this.passportBackPlaceholder.addEventListener('click', () => this.startCamera('passportBack'));
        this.capturePassportBackBtn.addEventListener('click', () => this.capturePhoto('passportBack'));
        this.retakePassportBackBtn.addEventListener('click', () => this.retakePhoto('passportBack'));
        this.usePassportBackBtn.addEventListener('click', () => this.usePhoto('passportBack'));

        // Навигация
        this.backToStep1Btn.addEventListener('click', () => this.goToStep(1));
        this.backToStep2Btn.addEventListener('click', () => this.goToStep(2));
        this.backToStep3Btn.addEventListener('click', () => this.goToStep(3));

        // Согласия
        this.consentCheckboxes.forEach(checkbox => {
            checkbox.addEventListener('change', () => this.checkConsents());
        });

        // Валидация email
        if (this.userEmailInput) {
            this.userEmailInput.addEventListener('input', () => this.validateEmail());
            this.userEmailInput.addEventListener('blur', () => this.validateEmail());
        }

        // Финальная отправка
        this.submitBtn.addEventListener('click', () => this.submitVerification());
    }

    // ==========================================
    // УПРАВЛЕНИЕ КАМЕРОЙ
    // ==========================================

    async startCamera(type) {
        const config = this.getCameraConfig(type);
        
        try {
            // Запрашиваем доступ к камере
            const constraints = {
                video: {
                    facingMode: type === 'selfie' ? 'user' : 'environment',
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                }
            };

            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            this.streams[type] = stream;
            
            config.video.srcObject = stream;
            config.placeholder.classList.add('hidden');
            config.captureBtn.disabled = false;
            
            // Добавляем класс сканирования
            config.frame.classList.add('scanning');
            
            // Запускаем симуляцию валидации
            this.startValidation(type);
            
        } catch (error) {
            console.error('Ошибка доступа к камере:', error);
            this.showCameraError(type, error);
        }
    }

    stopCamera(type) {
        if (this.streams[type]) {
            this.streams[type].getTracks().forEach(track => track.stop());
            delete this.streams[type];
        }
        
        if (this.validationTimers[type]) {
            clearInterval(this.validationTimers[type]);
            delete this.validationTimers[type];
        }
    }

    getCameraConfig(type) {
        const configs = {
            selfie: {
                video: this.selfieVideo,
                canvas: this.selfieCanvas,
                preview: this.selfiePreview,
                placeholder: this.selfiePlaceholder,
                status: this.selfieStatus,
                captureBtn: this.captureSelfieBtn,
                retakeBtn: this.retakeSelfieBtn,
                useBtn: this.useSelfieBtn,
                frame: this.selfieVideo.closest('.camera-frame')
            },
            passportFront: {
                video: this.passportFrontVideo,
                canvas: this.passportFrontCanvas,
                preview: this.passportFrontPreview,
                placeholder: this.passportFrontPlaceholder,
                status: this.passportFrontStatus,
                captureBtn: this.capturePassportFrontBtn,
                retakeBtn: this.retakePassportFrontBtn,
                useBtn: this.usePassportFrontBtn,
                frame: this.passportFrontVideo.closest('.camera-frame')
            },
            passportBack: {
                video: this.passportBackVideo,
                canvas: this.passportBackCanvas,
                preview: this.passportBackPreview,
                placeholder: this.passportBackPlaceholder,
                status: this.passportBackStatus,
                captureBtn: this.capturePassportBackBtn,
                retakeBtn: this.retakePassportBackBtn,
                useBtn: this.usePassportBackBtn,
                frame: this.passportBackVideo.closest('.camera-frame')
            }
        };
        return configs[type];
    }

    showCameraError(type, error) {
        const config = this.getCameraConfig(type);
        config.placeholder.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <circle cx="12" cy="12" r="10"/>
                <line x1="15" y1="9" x2="9" y2="15"/>
                <line x1="9" y1="9" x2="15" y2="15"/>
            </svg>
            <span>Не удалось получить доступ к камере</span>
            <small style="font-size: 0.75rem; color: var(--text-muted);">Проверьте разрешения браузера</small>
        `;
    }

    // ==========================================
    // ВАЛИДАЦИЯ
    // ==========================================

    startValidation(type) {
        const config = this.getCameraConfig(type);
        const statusItems = config.status.querySelectorAll('.status-item');
        
        // Симулируем проверку каждые 2 секунды
        let checkIndex = 0;
        
        this.validationTimers[type] = setInterval(() => {
            if (checkIndex < statusItems.length) {
                // Симуляция: 80% шанс успешной проверки
                const isValid = Math.random() > 0.2;
                statusItems[checkIndex].classList.remove('valid', 'invalid');
                statusItems[checkIndex].classList.add(isValid ? 'valid' : 'invalid');
                checkIndex++;
            } else {
                // Все проверки завершены, сбрасываем
                checkIndex = 0;
            }
        }, 800);
        
        // Начальная симуляция - все проверки успешны через 2 секунды
        setTimeout(() => {
            statusItems.forEach(item => {
                item.classList.remove('invalid');
                item.classList.add('valid');
            });
        }, 2500);
    }

    // ==========================================
    // СЪЁМКА ФОТО
    // ==========================================

    capturePhoto(type) {
        const config = this.getCameraConfig(type);
        
        // Останавливаем валидацию
        if (this.validationTimers[type]) {
            clearInterval(this.validationTimers[type]);
        }
        
        // Настраиваем canvas
        const video = config.video;
        const canvas = config.canvas;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        
        // Для селфи зеркалим изображение
        const ctx = canvas.getContext('2d');
        if (type === 'selfie') {
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0);
        
        // Получаем изображение
        const imageData = canvas.toDataURL('image/jpeg', 0.9);
        
        // Показываем превью
        config.preview.src = imageData;
        config.preview.classList.add('visible');
        
        // Останавливаем видео
        video.style.display = 'none';
        config.frame.classList.remove('scanning');
        
        // Переключаем кнопки
        config.captureBtn.classList.add('hidden');
        config.retakeBtn.classList.remove('hidden');
        config.useBtn.classList.remove('hidden');
        
        // Сохраняем временно
        this.photos[type] = imageData;
    }

    retakePhoto(type) {
        const config = this.getCameraConfig(type);
        
        // Скрываем превью
        config.preview.classList.remove('visible');
        config.video.style.display = '';
        
        // Переключаем кнопки
        config.captureBtn.classList.remove('hidden');
        config.retakeBtn.classList.add('hidden');
        config.useBtn.classList.add('hidden');
        
        // Возобновляем сканирование
        config.frame.classList.add('scanning');
        
        // Перезапускаем валидацию
        this.startValidation(type);
        
        // Очищаем фото
        this.photos[type] = null;
    }

    usePhoto(type) {
        const config = this.getCameraConfig(type);
        
        // Останавливаем камеру
        this.stopCamera(type);
        
        // Переходим к следующему шагу
        if (type === 'selfie') {
            this.goToStep(2);
        } else if (type === 'passportFront') {
            this.goToStep(3);
        } else if (type === 'passportBack') {
            // Переходим к финальному шагу
            this.goToFinalStep();
        }
    }

    // ==========================================
    // АВТОРИЗАЦИЯ
    // ==========================================

    async checkAuth() {
        if (!supabase) {
            // Ждём инициализации Supabase
            setTimeout(() => this.checkAuth(), 500);
            return;
        }
        
        try {
            // Проверяем текущую сессию
            const { data: { session }, error } = await supabase.auth.getSession();
            
            if (error) {
                console.error('Ошибка проверки сессии:', error);
                this.currentUser = null;
                this.hideUserInfo();
                this.goToStep(0);
                return;
            }
            
            if (session && session.user) {
                // Проверяем, не истекла ли сессия
                const expiresAt = session.expires_at * 1000; // конвертируем в миллисекунды
                const now = Date.now();
                
                if (expiresAt > now) {
                    // Сессия активна
                    this.currentUser = session.user;
                    this.updateUserInfo();
                    this.goToStep(1); // Пропускаем авторизацию
                    console.log('✅ Пользователь авторизован:', session.user.email);
                    console.log('⏰ Сессия действительна до:', new Date(expiresAt).toLocaleString());
                } else {
                    // Сессия истекла - обновляем токен
                    console.log('⚠️ Сессия истекла, обновляем...');
                    const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
                    
                    if (!refreshError && refreshData.session) {
                        this.currentUser = refreshData.session.user;
                        this.updateUserInfo();
                        this.goToStep(1);
                        console.log('✅ Сессия обновлена');
                    } else {
                        // Не удалось обновить - показываем форму входа
                        this.currentUser = null;
                        this.hideUserInfo();
                        this.goToStep(0);
                    }
                }
            } else {
                // Нет сессии - показываем форму входа
                this.currentUser = null;
                this.hideUserInfo();
                this.goToStep(0);
            }
        } catch (error) {
            console.error('Ошибка проверки авторизации:', error);
            this.currentUser = null;
            this.hideUserInfo();
            this.goToStep(0);
        }
    }

    updateUserInfo() {
        if (!this.currentUser) {
            this.hideUserInfo();
            return;
        }

        const userInfo = document.getElementById('userInfo');
        const userEmailDisplay = document.getElementById('userEmailDisplay');
        
        if (userInfo && userEmailDisplay) {
            userEmailDisplay.textContent = this.currentUser.email || 'Пользователь';
            userInfo.style.display = 'flex';
        }
    }

    hideUserInfo() {
        const userInfo = document.getElementById('userInfo');
        if (userInfo) {
            userInfo.style.display = 'none';
        }
    }

    async handleLogout() {
        if (!supabase) return;

        try {
            const { error } = await supabase.auth.signOut();
            
            if (error) {
                console.error('Ошибка выхода:', error);
                alert('Ошибка при выходе. Попробуйте снова.');
                return;
            }

            this.currentUser = null;
            this.hideUserInfo();
            this.goToStep(0); // Возвращаемся к форме входа
            
            // Очищаем данные
            this.photos = {
                selfie: null,
                passportFront: null,
                passportBack: null
            };
            
            console.log('✅ Выход выполнен');
        } catch (error) {
            console.error('Ошибка выхода:', error);
            alert('Ошибка при выходе. Попробуйте снова.');
        }
    }

    switchAuthMode(mode) {
        const authStepIcon = document.getElementById('authStepIcon');
        const authStepTitle = document.getElementById('authStepTitle');
        const authStepSubtitle = document.getElementById('authStepSubtitle');

        if (mode === 'login') {
            this.loginTab.classList.add('active');
            this.registerTab.classList.remove('active');
            this.loginForm.classList.add('active');
            this.registerForm.classList.remove('active');
            
            if (authStepIcon) {
                authStepIcon.innerHTML = `
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>
                    </svg>
                `;
            }
            if (authStepTitle) authStepTitle.textContent = 'Вход в систему';
            if (authStepSubtitle) authStepSubtitle.textContent = 'Войдите в свой аккаунт для прохождения верификации';
        } else {
            this.registerTab.classList.add('active');
            this.loginTab.classList.remove('active');
            this.registerForm.classList.add('active');
            this.loginForm.classList.remove('active');
            
            if (authStepIcon) {
                authStepIcon.innerHTML = `
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                        <circle cx="8.5" cy="7" r="4"/>
                        <path d="M20 8v6M23 11h-6"/>
                    </svg>
                `;
            }
            if (authStepTitle) authStepTitle.textContent = 'Регистрация';
            if (authStepSubtitle) authStepSubtitle.textContent = 'Создайте аккаунт, чтобы пройти верификацию и пользоваться сервисом';
        }
        
        // Очищаем все ошибки и состояния полей
        this.clearRegisterErrors();
        if (this.loginError) {
            this.loginError.textContent = '';
            this.loginError.classList.remove('active');
        }
        
        // Очищаем поля формы входа
        if (this.loginEmail) {
            this.loginEmail.value = '';
            this.loginEmail.classList.remove('invalid');
        }
        if (this.loginPassword) {
            this.loginPassword.value = '';
            this.loginPassword.classList.remove('invalid');
        }
    }

    togglePassword(inputId) {
        const input = document.getElementById(inputId);
        const toggle = document.getElementById(inputId + 'Toggle');
        if (input && toggle) {
            if (input.type === 'password') {
                input.type = 'text';
                toggle.classList.add('active');
            } else {
                input.type = 'password';
                toggle.classList.remove('active');
            }
        }
    }

    validateRegisterEmail() {
        const email = this.registerEmail.value.trim();
        const errorDiv = document.getElementById('registerEmailError');
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        
        if (email.length === 0) {
            if (errorDiv) {
                errorDiv.textContent = '';
                errorDiv.classList.remove('active');
            }
            this.registerEmail.classList.remove('invalid');
            return false;
        }
        
        if (!emailRegex.test(email)) {
            if (errorDiv) {
                errorDiv.textContent = 'Введите корректный email';
                errorDiv.classList.add('active');
            }
            this.registerEmail.classList.add('invalid');
            return false;
        } else {
            if (errorDiv) {
                errorDiv.textContent = '';
                errorDiv.classList.remove('active');
            }
            this.registerEmail.classList.remove('invalid');
            return true;
        }
    }

    validateRegisterPassword() {
        const password = this.registerPassword.value;
        const errorDiv = document.getElementById('registerPasswordError');
        
        if (password.length === 0) {
            if (errorDiv) {
                errorDiv.textContent = '';
                errorDiv.classList.remove('active');
            }
            this.registerPassword.classList.remove('invalid');
            return false;
        }
        
        if (password.length < 6) {
            if (errorDiv) {
                errorDiv.textContent = 'Пароль должен содержать минимум 6 символов';
                errorDiv.classList.add('active');
            }
            this.registerPassword.classList.add('invalid');
            return false;
        } else {
            if (errorDiv) {
                errorDiv.textContent = '';
                errorDiv.classList.remove('active');
            }
            this.registerPassword.classList.remove('invalid');
            return true;
        }
    }

    validatePasswordMatch() {
        if (!this.registerPassword || !this.registerPasswordConfirm) return;
        
        const password = this.registerPassword.value;
        const confirm = this.registerPasswordConfirm.value;
        const matchDiv = document.getElementById('passwordMatch');
        
        if (confirm.length === 0) {
            if (matchDiv) {
                matchDiv.className = 'password-match';
                matchDiv.textContent = '';
            }
            return false;
        }
        
        if (password === confirm && password.length > 0) {
            if (matchDiv) {
                matchDiv.className = 'password-match valid';
            }
            this.registerPasswordConfirm.classList.remove('invalid');
            return true;
        } else if (confirm.length > 0) {
            if (matchDiv) {
                matchDiv.className = 'password-match invalid';
            }
            this.registerPasswordConfirm.classList.add('invalid');
            return false;
        } else {
            if (matchDiv) {
                matchDiv.className = 'password-match';
                matchDiv.textContent = '';
            }
            this.registerPasswordConfirm.classList.remove('invalid');
            return false;
        }
    }

    async handleLogin(e) {
        e.preventDefault();
        if (!supabase) {
            this.showError('loginError', 'Supabase не подключен');
            return;
        }

        const email = this.loginEmail.value.trim();
        const password = this.loginPassword.value;

        const submitBtn = document.getElementById('loginSubmitBtn');
        submitBtn.disabled = true;
        submitBtn.innerHTML = `
            <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
            </svg>
            Вход...
        `;

        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email: email,
                password: password
            });

            if (error) throw error;

            if (data.user && data.session) {
                this.currentUser = data.user;
                this.updateUserInfo();
                console.log('✅ Вход выполнен:', data.user.email);
                console.log('✅ Сессия активна:', data.session.expires_at);
                
                // Проверяем, что сессия сохранена
                const { data: sessionCheck } = await supabase.auth.getSession();
                if (sessionCheck.session) {
                    console.log('✅ Сессия подтверждена и сохранена');
                }
                
                // Сессия сохраняется автоматически в localStorage
                // Переходим к верификации
                setTimeout(() => {
                    this.goToStep(1);
                }, 500);
            } else {
                throw new Error('Сессия не создана');
            }
        } catch (error) {
            console.error('Ошибка входа:', error);
            this.showError('loginError', error.message || 'Ошибка входа. Проверьте email и пароль.');
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>
                </svg>
                Войти
            `;
        }
    }

    async handleRegister(e) {
        e.preventDefault();
        
        // Очищаем предыдущие ошибки
        this.clearRegisterErrors();
        
        if (!supabase) {
            this.showError('registerError', 'Supabase не подключен. Пожалуйста, обновите страницу.');
            return;
        }

        const email = this.registerEmail.value.trim();
        const password = this.registerPassword.value;
        const passwordConfirm = this.registerPasswordConfirm.value;

        // Валидация всех полей
        let hasErrors = false;

        // Валидация email
        if (!email) {
            this.showFieldError('registerEmailError', 'Введите email');
            this.registerEmail.classList.add('invalid');
            hasErrors = true;
        } else if (!this.validateRegisterEmail()) {
            hasErrors = true;
        }

        // Валидация пароля
        if (!password) {
            this.showFieldError('registerPasswordError', 'Введите пароль');
            this.registerPassword.classList.add('invalid');
            hasErrors = true;
        } else if (!this.validateRegisterPassword()) {
            hasErrors = true;
        }

        // Валидация подтверждения пароля
        if (!passwordConfirm) {
            this.showFieldError('passwordMatch', 'Подтвердите пароль');
            this.registerPasswordConfirm.classList.add('invalid');
            hasErrors = true;
        } else if (!this.validatePasswordMatch()) {
            hasErrors = true;
        }

        // Если есть ошибки валидации, не отправляем форму
        if (hasErrors) {
            // Показываем общее сообщение об ошибке
            const firstError = this.getFirstRegisterError();
            if (firstError) {
                this.showError('registerError', firstError);
            }
            return;
        }

        // Все валидации пройдены, отправляем форму
        const submitBtn = document.getElementById('registerSubmitBtn');
        if (!submitBtn) return;

        submitBtn.disabled = true;
        submitBtn.innerHTML = `
            <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10" stroke-dasharray="60" stroke-dashoffset="0">
                    <animate attributeName="stroke-dashoffset" from="0" to="60" dur="1s" repeatCount="indefinite"/>
                </circle>
            </svg>
            Регистрация...
        `;

        try {
            const { data, error } = await supabase.auth.signUp({
                email: email,
                password: password,
                options: {
                    emailRedirectTo: window.location.origin
                }
            });

            if (error) {
                // Обрабатываем различные типы ошибок
                let errorMessage = 'Ошибка регистрации. Попробуйте снова.';
                
                if (error.message.includes('already registered') || error.message.includes('already exists')) {
                    errorMessage = 'Этот email уже зарегистрирован. Используйте форму входа.';
                } else if (error.message.includes('password')) {
                    errorMessage = 'Пароль не соответствует требованиям.';
                } else if (error.message.includes('email')) {
                    errorMessage = 'Некорректный email адрес.';
                } else {
                    errorMessage = error.message || errorMessage;
                }
                
                throw new Error(errorMessage);
            }

            // Регистрация успешна
            if (data.user) {
                console.log('✅ Регистрация выполнена:', data.user.email);
                
                // Если сессия создана сразу (подтверждение email отключено)
                if (data.session) {
                    // Автоматически входим в систему
                    this.currentUser = data.user;
                    this.updateUserInfo();
                    
                    // Сохраняем сессию
                    const { data: sessionData } = await supabase.auth.getSession();
                    if (sessionData.session) {
                        console.log('✅ Сессия сохранена:', sessionData.session.user.email);
                    }
                    
                    this.showError('registerError', '✅ Регистрация успешна! Вы будете перенаправлены...', 'success');
                    
                    // Переходим к верификации через 1.5 секунды
                    setTimeout(() => {
                        this.goToStep(1);
                    }, 1500);
                } else {
                    // Требуется подтверждение email - пытаемся войти автоматически
                    // Иногда Supabase создаёт сессию даже без подтверждения
                    try {
                        // Пробуем войти сразу после регистрации
                        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
                            email: email,
                            password: password
                        });
                        
                        if (!signInError && signInData.user) {
                            // Вход успешен
                            this.currentUser = signInData.user;
                            this.updateUserInfo();
                            this.showError('registerError', '✅ Регистрация и вход выполнены! Вы будете перенаправлены...', 'success');
                            
                            setTimeout(() => {
                                this.goToStep(1);
                            }, 1500);
                        } else {
                            // Требуется подтверждение email
                            this.showError('registerError', '✅ Регистрация успешна! Проверьте email для подтверждения аккаунта.', 'success');
                            
                            setTimeout(() => {
                                this.showError('registerError', 'После подтверждения email войдите в систему, используя форму входа.', 'info');
                            }, 3000);
                        }
                    } catch (signInErr) {
                        // Если не удалось войти, показываем сообщение о подтверждении
                        this.showError('registerError', '✅ Регистрация успешна! Проверьте email для подтверждения аккаунта.', 'success');
                    }
                }
            } else {
                throw new Error('Не удалось создать пользователя');
            }
        } catch (error) {
            console.error('Ошибка регистрации:', error);
            let errorMessage = error.message || 'Ошибка регистрации. Попробуйте снова.';
            
            // Улучшаем сообщения об ошибках
            if (errorMessage.includes('already registered') || errorMessage.includes('already exists') || errorMessage.includes('User already registered')) {
                errorMessage = 'Этот email уже зарегистрирован. <a href="#" id="switchToLoginLink" style="color: var(--accent-primary); text-decoration: underline; cursor: pointer;">Войти</a>';
                this.registerEmail.classList.add('invalid');
            } else if (errorMessage.includes('Invalid email') || errorMessage.includes('email')) {
                this.registerEmail.classList.add('invalid');
                errorMessage = 'Введите корректный email';
            } else if (errorMessage.includes('password') || errorMessage.includes('Password')) {
                this.registerPassword.classList.add('invalid');
                errorMessage = 'Пароль не соответствует требованиям';
            }
            
            this.showError('registerError', errorMessage);
        } finally {
            submitBtn.disabled = false;
            submitBtn.innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                    <circle cx="8.5" cy="7" r="4"/>
                    <path d="M20 8v6M23 11h-6"/>
                </svg>
                Зарегистрироваться
            `;
            
            // Добавляем обработчик для ссылки "Войти" в сообщении об ошибке
            const switchToLoginLink = document.getElementById('switchToLoginLink');
            if (switchToLoginLink) {
                switchToLoginLink.addEventListener('click', (e) => {
                    e.preventDefault();
                    this.switchAuthMode('login');
                });
            }
        }
    }

    clearRegisterErrors() {
        // Очищаем все ошибки регистрации
        const errorDivs = [
            'registerError',
            'registerEmailError',
            'registerPasswordError',
            'passwordMatch'
        ];
        
        errorDivs.forEach(id => {
            const div = document.getElementById(id);
            if (div) {
                div.textContent = '';
                div.innerHTML = '';
                div.classList.remove('active');
            }
        });
        
        // Убираем классы invalid с полей
        if (this.registerEmail) {
            this.registerEmail.classList.remove('invalid');
            this.registerEmail.classList.add('valid');
            setTimeout(() => {
                if (this.registerEmail) this.registerEmail.classList.remove('valid');
            }, 2000);
        }
        if (this.registerPassword) {
            this.registerPassword.classList.remove('invalid');
        }
        if (this.registerPasswordConfirm) {
            this.registerPasswordConfirm.classList.remove('invalid');
        }
    }

    showFieldError(fieldId, message) {
        const errorDiv = document.getElementById(fieldId);
        if (errorDiv) {
            errorDiv.textContent = message;
            errorDiv.classList.add('active');
        }
    }

    getFirstRegisterError() {
        // Возвращает первую найденную ошибку валидации
        const email = this.registerEmail.value.trim();
        const password = this.registerPassword.value;
        const passwordConfirm = this.registerPasswordConfirm.value;
        
        if (!email) {
            return 'Введите email';
        }
        if (!this.validateRegisterEmail()) {
            return 'Введите корректный email';
        }
        if (!password) {
            return 'Введите пароль';
        }
        if (!this.validateRegisterPassword()) {
            return 'Пароль должен содержать минимум 6 символов';
        }
        if (!passwordConfirm) {
            return 'Подтвердите пароль';
        }
        if (!this.validatePasswordMatch()) {
            return 'Пароли не совпадают';
        }
        return null;
    }

    clearFieldError(fieldId) {
        const errorDiv = document.getElementById(fieldId);
        if (errorDiv) {
            errorDiv.textContent = '';
            errorDiv.classList.remove('active');
        }
    }

    showError(errorId, message, type = 'error') {
        const errorDiv = document.getElementById(errorId);
        if (errorDiv) {
            // Поддерживаем HTML в сообщениях (для ссылок)
            errorDiv.innerHTML = message;
            errorDiv.className = 'form-error active';
            if (type === 'success') {
                errorDiv.style.background = 'rgba(16, 185, 129, 0.1)';
                errorDiv.style.borderColor = 'var(--success)';
                errorDiv.style.color = 'var(--success)';
            } else if (type === 'info') {
                errorDiv.style.background = 'rgba(59, 130, 246, 0.1)';
                errorDiv.style.borderColor = 'var(--info)';
                errorDiv.style.color = 'var(--info)';
            } else {
                errorDiv.style.background = 'rgba(239, 68, 68, 0.1)';
                errorDiv.style.borderColor = 'var(--error)';
                errorDiv.style.color = 'var(--error)';
            }
        }
    }

    // ==========================================
    // НАВИГАЦИЯ
    // ==========================================

    goToStep(step) {
        // Скрываем все шаги
        this.stepContents.forEach(content => content.classList.remove('active'));
        
        // Показываем нужный шаг
        const targetStep = document.getElementById(`step${step}`);
        if (targetStep) {
            targetStep.classList.add('active');
        }
        
        this.currentStep = step;
        this.updateProgress();
    }

    goToFinalStep() {
        // Скрываем все шаги
        this.stepContents.forEach(content => content.classList.remove('active'));
        
        // Показываем финальный шаг
        document.getElementById('stepFinal').classList.add('active');
        
        // Обновляем превью
        if (this.photos.selfie) this.summarySelfi.src = this.photos.selfie;
        if (this.photos.passportFront) this.summaryFront.src = this.photos.passportFront;
        if (this.photos.passportBack) this.summaryBack.src = this.photos.passportBack;
        
        // Обновляем прогресс
        this.currentStep = 4;
        this.updateProgress();
    }

    updateProgress() {
        // Обновляем прогресс-бар
        let progress = 0;
        if (this.currentStep === 0) {
            progress = 0; // Авторизация
        } else if (this.currentStep <= this.totalSteps) {
            progress = (this.currentStep / this.totalSteps) * 100;
        } else {
            progress = 100; // Финальный шаг
        }
        this.progressFill.style.width = `${Math.min(progress, 100)}%`;
        
        // Обновляем индикаторы шагов
        this.stepItems.forEach((item, index) => {
            const stepNum = index; // Теперь индексы: 0, 1, 2, 3
            item.classList.remove('active', 'completed');
            
            if (stepNum < this.currentStep) {
                item.classList.add('completed');
            } else if (stepNum === this.currentStep) {
                item.classList.add('active');
            }
        });
        
        // Если финальный шаг - все завершены
        if (this.currentStep > this.totalSteps) {
            this.stepItems.forEach(item => {
                item.classList.remove('active');
                item.classList.add('completed');
            });
            this.progressFill.style.width = '100%';
        }
    }

    // ==========================================
    // СОГЛАСИЯ И ОТПРАВКА
    // ==========================================

    checkConsents() {
        const allChecked = Array.from(this.consentCheckboxes).every(cb => cb.checked);
        const emailValid = this.validateEmail();
        this.submitBtn.disabled = !(allChecked && emailValid);
    }

    validateEmail() {
        if (!this.userEmailInput) return false;
        
        const email = this.userEmailInput.value.trim();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const isValid = emailRegex.test(email) && email.length > 0;
        
        if (this.emailValidation) {
            if (email.length === 0) {
                this.emailValidation.textContent = '';
                this.emailValidation.className = 'input-validation';
                this.userEmailInput.classList.remove('invalid', 'valid');
            } else if (isValid) {
                this.emailValidation.textContent = '✓ Email корректен';
                this.emailValidation.className = 'input-validation valid';
                this.userEmailInput.classList.remove('invalid');
                this.userEmailInput.classList.add('valid');
            } else {
                this.emailValidation.textContent = '✗ Введите корректный email';
                this.emailValidation.className = 'input-validation invalid';
                this.userEmailInput.classList.remove('valid');
                this.userEmailInput.classList.add('invalid');
            }
        }
        
        return isValid;
    }

    // ==========================================
    // SUPABASE ИНТЕГРАЦИЯ
    // ==========================================

    /**
     * Конвертирует base64 в Blob для загрузки
     */
    base64ToBlob(base64, mimeType = 'image/jpeg') {
        const byteString = atob(base64.split(',')[1]);
        const ab = new ArrayBuffer(byteString.length);
        const ia = new Uint8Array(ab);
        
        for (let i = 0; i < byteString.length; i++) {
            ia[i] = byteString.charCodeAt(i);
        }
        
        return new Blob([ab], { type: mimeType });
    }

    /**
     * Загружает фото в Supabase Storage
     */
    async uploadPhoto(base64Data, fileName) {
        if (!supabase) {
            console.warn('Supabase не подключен, фото сохранено локально');
            return null;
        }

        try {
            const blob = this.base64ToBlob(base64Data);
            const filePath = `${Date.now()}_${fileName}`;
            
            const { data, error } = await supabase.storage
                .from('verification-photos')
                .upload(filePath, blob, {
                    contentType: 'image/jpeg',
                    cacheControl: '3600'
                });

            if (error) {
                console.error('Ошибка загрузки фото:', error);
                return null;
            }

            // Получаем публичный URL
            const { data: urlData } = supabase.storage
                .from('verification-photos')
                .getPublicUrl(filePath);

            console.log('✅ Фото загружено:', urlData.publicUrl);
            return urlData.publicUrl;
        } catch (error) {
            console.error('Ошибка при загрузке:', error);
            return null;
        }
    }

    /**
     * Сохраняет данные верификации в базу данных
     */
    async saveVerification(photoUrls) {
        if (!supabase) {
            console.warn('Supabase не подключен, данные сохранены локально');
            return { id: 'local-' + Date.now() };
        }

        try {
            const email = this.userEmailInput ? this.userEmailInput.value.trim() : null;
            const userId = this.currentUser ? this.currentUser.id : null;
            
            const { data, error } = await supabase
                .from('verifications')
                .insert({
                    user_id: userId,
                    email: email || (this.currentUser ? this.currentUser.email : null),
                    selfie_url: photoUrls.selfie,
                    passport_front_url: photoUrls.passportFront,
                    passport_back_url: photoUrls.passportBack,
                    consent_personal: document.getElementById('consentPersonal').checked,
                    consent_biometric: document.getElementById('consentBiometric').checked,
                    consent_privacy: document.getElementById('consentPrivacy').checked,
                    consent_storage: document.getElementById('consentStorage').checked,
                    user_agent: navigator.userAgent,
                    status: 'pending'
                })
                .select()
                .single();

            if (error) {
                console.error('Ошибка сохранения в БД:', error);
                return null;
            }

            console.log('✅ Данные сохранены в БД:', data.id);
            return data;
        } catch (error) {
            console.error('Ошибка при сохранении:', error);
            return null;
        }
    }

    /**
     * Получает все записи верификации из базы данных
     */
    async getAllVerifications() {
        if (!supabase) {
            console.warn('Supabase не подключен');
            return null;
        }

        try {
            const { data, error } = await supabase
                .from('verifications')
                .select('*')
                .order('created_at', { ascending: false });

            if (error) {
                console.error('Ошибка получения данных:', error);
                return null;
            }

            console.log('✅ Получено записей:', data.length);
            return data;
        } catch (error) {
            console.error('Ошибка при получении данных:', error);
            return null;
        }
    }

    /**
     * Получает одну запись верификации по ID
     */
    async getVerificationById(id) {
        if (!supabase) {
            console.warn('Supabase не подключен');
            return null;
        }

        try {
            const { data, error } = await supabase
                .from('verifications')
                .select('*')
                .eq('id', id)
                .single();

            if (error) {
                console.error('Ошибка получения данных:', error);
                return null;
            }

            console.log('✅ Получена запись:', data);
            return data;
        } catch (error) {
            console.error('Ошибка при получении данных:', error);
            return null;
        }
    }

    /**
     * Получает верификации по статусу
     */
    async getVerificationsByStatus(status) {
        if (!supabase) {
            console.warn('Supabase не подключен');
            return null;
        }

        try {
            const { data, error } = await supabase
                .from('verifications')
                .select('*')
                .eq('status', status)
                .order('created_at', { ascending: false });

            if (error) {
                console.error('Ошибка получения данных:', error);
                return null;
            }

            console.log(`✅ Получено записей со статусом "${status}":`, data.length);
            return data;
        } catch (error) {
            console.error('Ошибка при получении данных:', error);
            return null;
        }
    }

    /**
     * Получает верификации с фильтрацией и пагинацией
     */
    async getVerificationsWithFilter(options = {}) {
        if (!supabase) {
            console.warn('Supabase не подключен');
            return null;
        }

        try {
            let query = supabase
                .from('verifications')
                .select('*');

            // Фильтр по статусу
            if (options.status) {
                query = query.eq('status', options.status);
            }

            // Сортировка
            if (options.orderBy) {
                query = query.order(options.orderBy, { 
                    ascending: options.ascending !== false 
                });
            } else {
                query = query.order('created_at', { ascending: false });
            }

            // Лимит записей
            if (options.limit) {
                query = query.limit(options.limit);
            }

            // Смещение (для пагинации)
            if (options.offset) {
                query = query.range(options.offset, options.offset + (options.limit || 10) - 1);
            }

            const { data, error } = await query;

            if (error) {
                console.error('Ошибка получения данных:', error);
                return null;
            }

            console.log('✅ Получено записей:', data.length);
            return data;
        } catch (error) {
            console.error('Ошибка при получении данных:', error);
            return null;
        }
    }

    /**
     * Обновляет статус верификации
     */
    async updateVerificationStatus(id, newStatus) {
        if (!supabase) {
            console.warn('Supabase не подключен');
            return null;
        }

        try {
            const { data, error } = await supabase
                .from('verifications')
                .update({ status: newStatus })
                .eq('id', id)
                .select()
                .single();

            if (error) {
                console.error('Ошибка обновления:', error);
                return null;
            }

            console.log('✅ Статус обновлён:', data);
            return data;
        } catch (error) {
            console.error('Ошибка при обновлении:', error);
            return null;
        }
    }

    async submitVerification() {
        // Показываем состояние загрузки
        this.submitBtn.disabled = true;
        this.submitBtn.innerHTML = `
            <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10" stroke-dasharray="60" stroke-dashoffset="0">
                    <animate attributeName="stroke-dashoffset" from="0" to="60" dur="1s" repeatCount="indefinite"/>
                </circle>
            </svg>
            Загрузка фотографий...
        `;

        try {
            const photoUrls = {
                selfie: null,
                passportFront: null,
                passportBack: null
            };

            // Загружаем фотографии в Supabase Storage
            if (supabase) {
                if (this.photos.selfie) {
                    this.submitBtn.querySelector('svg + span, svg ~ text')?.remove();
                    this.submitBtn.innerHTML = `
                        <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"/>
                        </svg>
                        Загрузка селфи...
                    `;
                    photoUrls.selfie = await this.uploadPhoto(this.photos.selfie, 'selfie.jpg');
                }

                if (this.photos.passportFront) {
                    this.submitBtn.innerHTML = `
                        <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"/>
                        </svg>
                        Загрузка паспорта (лицевая)...
                    `;
                    photoUrls.passportFront = await this.uploadPhoto(this.photos.passportFront, 'passport_front.jpg');
                }

                if (this.photos.passportBack) {
                    this.submitBtn.innerHTML = `
                        <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="10"/>
                        </svg>
                        Загрузка паспорта (обратная)...
                    `;
                    photoUrls.passportBack = await this.uploadPhoto(this.photos.passportBack, 'passport_back.jpg');
                }

                this.submitBtn.innerHTML = `
                    <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"/>
                    </svg>
                    Сохранение данных...
                `;

                // Сохраняем в базу данных
                const verification = await this.saveVerification(photoUrls);
                
                if (verification) {
                    this.verificationId = verification.id;
                    console.log('🎉 Верификация сохранена с ID:', verification.id);
                }
            } else {
                // Симуляция без Supabase
                await new Promise(resolve => setTimeout(resolve, 2000));
            }

            // Показываем экран успеха
            this.stepContents.forEach(content => content.classList.remove('active'));
            document.getElementById('stepSuccess').classList.add('active');
            
            // Обновляем текст с email
            const emailText = document.getElementById('emailNotificationText');
            if (emailText && this.userEmailInput) {
                const email = this.userEmailInput.value.trim();
                if (email) {
                    emailText.textContent = `Уведомление придёт на ${email}`;
                }
            }
            
            // Очищаем все потоки камеры
            Object.keys(this.streams).forEach(key => this.stopCamera(key));
            
            console.log('🎉 Верификация завершена!', {
                id: this.verificationId,
                selfie: photoUrls.selfie ? '✅ В Supabase' : '❌ Локально',
                passportFront: photoUrls.passportFront ? '✅ В Supabase' : '❌ Локально',
                passportBack: photoUrls.passportBack ? '✅ В Supabase' : '❌ Локально'
            });

        } catch (error) {
            console.error('Ошибка верификации:', error);
            this.submitBtn.disabled = false;
            this.submitBtn.innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
                </svg>
                Попробовать снова
            `;
            alert('Произошла ошибка при отправке. Попробуйте ещё раз.');
        }
    }
}

// Инициализация приложения при загрузке страницы
document.addEventListener('DOMContentLoaded', () => {
    // Сначала инициализируем Supabase, затем приложение
    if (initSupabase()) {
        window.verificationApp = new VerificationApp();
    } else {
        // Если Supabase ещё не загружен, ждём и пробуем снова
        const waitForSupabase = setInterval(() => {
            if (initSupabase() || supabase) {
                clearInterval(waitForSupabase);
                window.verificationApp = new VerificationApp();
            }
        }, 100);
        
        // Останавливаем попытки через 10 секунд
        setTimeout(() => {
            clearInterval(waitForSupabase);
            if (!supabase) {
                console.warn('⚠️ Приложение запущено без Supabase. Функции сохранения будут недоступны.');
                window.verificationApp = new VerificationApp();
            }
        }, 10000);
    }
});

// ==========================================
// ГЛОБАЛЬНЫЕ ФУНКЦИИ ДЛЯ ТЕСТИРОВАНИЯ
// ==========================================

/**
 * Глобальная функция для тестирования соединения с Supabase
 * Можно вызвать из консоли браузера: testConnection()
 */
window.testConnection = async function() {
    console.log('🔍 Начинаю тестирование соединения с Supabase...');
    console.log('📍 URL:', SUPABASE_URL);
    console.log('🔑 Ключ:', SUPABASE_ANON_KEY.substring(0, 20) + '...');
    
    if (!supabase) {
        console.error('❌ Supabase клиент не инициализирован');
        console.log('🔄 Попытка инициализации...');
        if (initSupabase()) {
            console.log('✅ Инициализация успешна');
        } else {
            console.error('❌ Не удалось инициализировать Supabase');
            return false;
        }
    }
    
    return await testSupabaseConnection();
};

/**
 * Глобальная функция для получения информации о подключении
 */
window.getSupabaseInfo = function() {
    return {
        connected: supabase !== null,
        url: SUPABASE_URL,
        key: SUPABASE_ANON_KEY.substring(0, 20) + '...',
        client: supabase
    };
};

/**
 * Глобальная функция для проверки таблицы
 */
window.checkTable = async function(tableName = 'verifications') {
    if (!supabase) {
        console.error('❌ Supabase не подключен');
        return null;
    }
    
    try {
        console.log(`🔍 Проверка таблицы "${tableName}"...`);
        const { data, error, count } = await supabase
            .from(tableName)
            .select('*', { count: 'exact', head: false })
            .limit(5);
        
        if (error) {
            console.error('❌ Ошибка:', error);
            return { error: error.message, exists: false };
        }
        
        console.log(`✅ Таблица "${tableName}" существует`);
        console.log(`📊 Всего записей: ${count || data?.length || 0}`);
        if (data && data.length > 0) {
            console.log('📋 Первые записи:', data);
        }
        
        return { 
            exists: true, 
            count: count || data?.length || 0,
            sample: data 
        };
    } catch (error) {
        console.error('❌ Ошибка при проверке таблицы:', error);
        return { error: error.message, exists: false };
    }
};

// Добавляем CSS для спиннера
const spinnerStyle = document.createElement('style');
spinnerStyle.textContent = `
    .spinner {
        animation: spin 1s linear infinite;
    }
    @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
    }
`;
document.head.appendChild(spinnerStyle);

// ==========================================
// ПРИМЕРЫ ИСПОЛЬЗОВАНИЯ ФУНКЦИЙ ПОЛУЧЕНИЯ ДАННЫХ
// ==========================================

/**
 * Примеры использования функций для получения данных из Supabase:
 * 
 * 1. Получить все верификации:
 *    const allVerifications = await window.verificationApp.getAllVerifications();
 *    console.log(allVerifications);
 * 
 * 2. Получить верификацию по ID:
 *    const verification = await window.verificationApp.getVerificationById('123');
 *    console.log(verification);
 * 
 * 3. Получить верификации по статусу:
 *    const pending = await window.verificationApp.getVerificationsByStatus('pending');
 *    const approved = await window.verificationApp.getVerificationsByStatus('approved');
 *    const rejected = await window.verificationApp.getVerificationsByStatus('rejected');
 * 
 * 4. Получить верификации с фильтрацией и пагинацией:
 *    const filtered = await window.verificationApp.getVerificationsWithFilter({
 *        status: 'pending',
 *        limit: 10,
 *        offset: 0,
 *        orderBy: 'created_at',
 *        ascending: false
 *    });
 * 
 * 5. Обновить статус верификации:
 *    const updated = await window.verificationApp.updateVerificationStatus('123', 'approved');
 * 
 * 6. Прямое использование Supabase клиента (для более сложных запросов):
 *    // Получить данные с условием
 *    const { data, error } = await supabase
 *        .from('verifications')
 *        .select('*')
 *        .eq('status', 'pending')
 *        .gte('created_at', '2024-01-01')
 *        .limit(10);
 * 
 *    // Получить данные с подсчётом
 *    const { count } = await supabase
 *        .from('verifications')
 *        .select('*', { count: 'exact', head: true })
 *        .eq('status', 'pending');
 * 
 *    // Получить данные с join (если есть связанные таблицы)
 *    const { data } = await supabase
 *        .from('verifications')
 *        .select('*, users(*)')
 *        .eq('status', 'pending');
 */
