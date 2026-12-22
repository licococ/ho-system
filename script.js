'use strict';

/* ============================================================================
 *  ★★★  Gemini API 設定區（請在這裡填寫）★★★
 * ----------------------------------------------------------------------------
 *  ★ 現在可以直接在網頁右上角點狀態按鈕，於彈窗中輸入 Gemini API Key，
 *    金鑰只會存在使用者自己瀏覽器的 localStorage，不必寫進程式碼。
 *
 *  1) GEMINI_API_KEY：選填。若想在程式碼內預設一組 Key 可填這裡（公開網站請勿填）。
 *     例：const GEMINI_API_KEY = 'AIza...';
 *     留空 = 示範模式（使用內建分診建議，不會呼叫 Gemini）。
 *
 *  2) BACKEND_API_URL：【建議上傳 GitHub 前改用這個】
 *     把 API Key 放在自己的後端（Python Flask / FastAPI 等），前端只呼叫後端網址，
 *     例：const BACKEND_API_URL = 'https://your-server.example.com/api/chat';
 *     後端需接受 POST JSON：{ message, profile: { age, gender, temp, severity, symptoms } }
 *     並回傳 JSON：{ reply: "..." }（或直接回傳 Gemini 原始格式）。
 *     ⚠ 注意：API Key 寫在前端會被任何人看到，公開網站請勿直接放 Key。
 *
 *  3) GEMINI_MODEL：預設使用 gemini-2.5-flash；若該模型回傳 404（找不到模型），
 *     會自動依序改試 GEMINI_MODEL_FALLBACKS 裡的模型。
 * ========================================================================== */
const BACKEND_API_URL = '';            // ★ 後端代理網址（選填，建議正式上線使用）
const GEMINI_API_KEY = '';             // ★ 在這裡貼上你的 Gemini API Key（僅本機測試用）
const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_MODEL_FALLBACKS = ['gemini-2.0-flash'];

document.addEventListener('DOMContentLoaded', () => {
    const $ = id => document.getElementById(id);
    const pad = n => String(n).padStart(2, '0');
    const escapeHtml = value => String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');

    // ---------- 頁面內提示（Toast），取代瀏覽器原生 alert ----------
    function showToast(message, type = 'success', ms = 3200) {
        const box = $('toast-container');
        if (!box) return;
        const t = document.createElement('div');
        t.className = `toast toast-${type}`;
        const icon = type === 'error' ? '⚠️' : type === 'info' ? 'ℹ️' : '✅';
        t.innerHTML = `<span aria-hidden="true">${icon}</span><span>${escapeHtml(message)}</span>`;
        while (box.children.length >= 2) box.firstElementChild.remove();
        box.appendChild(t);
        requestAnimationFrame(() => t.classList.add('show'));
        setTimeout(() => {
            t.classList.remove('show');
            setTimeout(() => t.remove(), 300);
        }, ms);
    }

    // ---------- 時間格式 ----------
    function toLocalInputValue(d) {
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
    // 例：今天 21:10、昨天 18:30、12/20 09:00、2025/12/20 09:00
    function formatFriendlyTime(d, withYear = false) {
        if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '時間未提供';
        const now = new Date();
        const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
        const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        if (diffDays === 0) return `今天 ${hm}`;
        if (diffDays === 1) return `昨天 ${hm}`;
        if (withYear || d.getFullYear() !== now.getFullYear()) return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${hm}`;
        return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${hm}`;
    }

    const backendUrl = String(BACKEND_API_URL || '').trim();
    const API_KEY_STORE = 'gemini_api_key';
    const API_MODEL_STORE = 'gemini_api_model';
    const readStore = k => { try { return (localStorage.getItem(k) || '').trim(); } catch { return ''; } };
    // 金鑰優先順序：後端網址 > 前端彈窗儲存的金鑰 > script.js 內的 GEMINI_API_KEY
    function getActiveApiKey() {
        return readStore(API_KEY_STORE) || String(GEMINI_API_KEY || '').trim();
    }
    function getSelectedModel() {
        const m = readStore(API_MODEL_STORE);
        return m || GEMINI_MODEL;
    }
    const apiStatusBadge = $('api-status-badge');
    function setApiBadge(text, state) {
        if (!apiStatusBadge) return;
        apiStatusBadge.textContent = text;
        apiStatusBadge.className = 'status-badge api-key-pill ' + state;
        apiStatusBadge.title = backendUrl ? text : `${text}（點擊設定 Gemini API Key）`;
    }
    function refreshApiBadge() {
        if (backendUrl) setApiBadge('✓ 已連結後端 AI', 'connected');
        else if (getActiveApiKey()) setApiBadge('✓ 已連結 Gemini AI · 管理金鑰', 'connected');
        else setApiBadge('🔑 設定 API Key（目前示範模式）', 'disconnected');
    }
    refreshApiBadge();

    function loadArray(key) {
        try {
            const parsed = JSON.parse(localStorage.getItem(key));
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            localStorage.removeItem(key);
            return [];
        }
    }

    // ---------- 1. 分頁切換 ----------
    const tabBtns = Array.from(document.querySelectorAll('.tab-btn'));
    const tabContents = document.querySelectorAll('.tab-content');

    function switchTab(targetId) {
        tabBtns.forEach(btn => {
            const on = btn.dataset.target === targetId;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
            btn.tabIndex = on ? 0 : -1;
        });
        tabContents.forEach(sec => sec.classList.toggle('active', sec.id === targetId));
        if (targetId === 'dashboard-tab') window.healthChartObj?.resize();
        window.scrollTo({ top: 0 });
    }

    tabBtns.forEach((btn, i) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.target));
        btn.addEventListener('keydown', e => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            const next = tabBtns[(i + (e.key === 'ArrowRight' ? 1 : tabBtns.length - 1)) % tabBtns.length];
            next.focus();
            switchTab(next.dataset.target);
        });
    });
    document.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.goto)));
    $('open-emergency-tab-btn')?.addEventListener('click', () => switchTab('emergency-tab'));
    $('jump-clinic-btn')?.addEventListener('click', () => switchTab('history-clinic-tab'));
    $('guide-toggle-btn')?.addEventListener('click', () => {
        const banner = $('usage-guide-banner');
        if (!banner) return;
        banner.classList.toggle('hidden');
        $('guide-toggle-btn').setAttribute('aria-expanded', banner.classList.contains('hidden') ? 'false' : 'true');
    });

    // ---------- 2. 量測時間（顯示「今天 21:10」，點擊開啟原生日期時間選擇器） ----------
    const recordTimeInput = $('record-time');
    const recordTimeBtn = $('record-time-btn');
    const recordTimeText = $('record-time-text');
    function refreshTimeDisplay() {
        if (!recordTimeInput || !recordTimeText) return;
        const d = recordTimeInput.value ? new Date(recordTimeInput.value) : new Date();
        recordTimeText.textContent = formatFriendlyTime(d, true);
        recordTimeBtn?.setAttribute('aria-label', `量測時間：${formatFriendlyTime(d, true)}，點擊修改`);
    }
    function initTime() {
        if (!recordTimeInput) return;
        recordTimeInput.value = toLocalInputValue(new Date());
        refreshTimeDisplay();
    }
    initTime();
    recordTimeBtn?.addEventListener('click', () => {
        if (!recordTimeInput) return;
        try {
            if (typeof recordTimeInput.showPicker === 'function') recordTimeInput.showPicker();
            else { recordTimeInput.focus(); recordTimeInput.click(); }
        } catch {
            recordTimeInput.classList.add('time-native-visible');
            recordTimeInput.focus();
        }
    });
    recordTimeInput?.addEventListener('change', refreshTimeDisplay);
    recordTimeInput?.addEventListener('input', refreshTimeDisplay);

    // ---------- 3. 性別切換 ----------
    const genderSelect = $('gender');
    document.querySelectorAll('.gender-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.gender-pill').forEach(b => {
                const on = b === btn;
                b.classList.toggle('active', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
            if (genderSelect) genderSelect.value = btn.dataset.gender || '男';
        });
    });

    // ---------- 4. 體溫與嚴重度 ----------
    const tempInput = $('temp');
    const tempStatus = $('temp-status-text');
    const tempPill = $('temp-pill');

    // 體溫分級：< 35.5 偏低｜35.5–37.4 正常｜37.5–37.9 微微發熱｜38.0–38.9 發燒｜>= 39.0 高燒
    function classifyTemp(val) {
        if (!Number.isFinite(val)) return { key: 'empty', label: '（請輸入體溫）' };
        if (val < 35.5) return { key: 'low', label: '（體溫偏低）' };
        if (val < 37.5) return { key: 'normal', label: '（體溫正常）' };
        if (val < 38.0) return { key: 'warm', label: '（微微發熱）' };
        if (val < 39.0) return { key: 'fever', label: '（發燒中，建議多休息）' };
        return { key: 'high', label: '（高燒，建議儘速就醫）' };
    }

    function updateTempNote() {
        const val = Number.parseFloat(tempInput?.value);
        const c = classifyTemp(val);
        if (tempStatus) {
            tempStatus.textContent = c.label;
            tempStatus.className = `temp-note ${c.key}`;
        }
        if (tempPill) tempPill.className = `temp-readout tone-${c.key}`;
        return c;
    }
    function clampTemp(v) { return Math.min(43, Math.max(34, Math.round(v * 10) / 10)); }
    function stepTemp(delta) {
        if (!tempInput) return;
        const cur = Number.parseFloat(tempInput.value);
        tempInput.value = clampTemp((Number.isFinite(cur) ? cur : 36.5) + delta).toFixed(1);
        tempInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    $('temp-minus')?.addEventListener('click', () => stepTemp(-0.1));
    $('temp-plus')?.addEventListener('click', () => stepTemp(0.1));
    tempInput?.addEventListener('input', () => { updateTempNote(); refreshAdvice(); });
    tempInput?.addEventListener('change', () => {
        const v = Number.parseFloat(tempInput.value);
        if (Number.isFinite(v) && (v < 34 || v > 43)) {
            tempInput.value = clampTemp(v).toFixed(1);
            showToast('體溫請輸入 34.0 ~ 43.0°C 之間，已自動調整。', 'info');
        }
        updateTempNote();
        refreshAdvice();
    });
    updateTempNote();

    const severityInput = $('severity');
    const severityVal = $('severity-val');
    severityInput?.addEventListener('input', e => {
        if (severityVal) severityVal.textContent = `${e.target.value} 分`;
    });
    severityInput?.addEventListener('change', () => refreshAdvice());

    // ---------- 5. 健康紀錄（新增 / 編輯 / 刪除 / 匯出 / 圖表） ----------
    let historyData = loadArray('medical_history_data');
    let userRecordLogs = loadArray('medical_record_logs');
    const historyList = $('history-list');

    // 舊資料只有 time 字串（YYYY/M/D HH:MM），補上 ts 方便排序
    function parseLegacyTime(str) {
        const m = String(str || '').match(/(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
        const d = new Date(str);
        return Number.isNaN(d.getTime()) ? Date.now() : d.getTime();
    }
    // 血壓分類（依台灣常見標準簡化）
    function classifyBp(sys, dia) {
        if (sys >= 140 || dia >= 90) return { key: 'high', label: '高血壓' };
        if (sys >= 120 || dia >= 80) return { key: 'elevated', label: '偏高' };
        if (sys < 90 || dia < 60) return { key: 'low', label: '偏低' };
        return { key: 'normal', label: '正常' };
    }
    // 明細表用精簡時間：今天 21:10、昨天 18:30、12/20 21:00
    function formatTableTime(d) {
        const now = new Date();
        const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
        const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        if (diffDays === 0) return `今天 ${hm}`;
        if (diffDays === 1) return `昨天 ${hm}`;
        return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${hm}`;
    }
    function hasBp(r) { return Number.isFinite(r.systolic) && Number.isFinite(r.diastolic); }

    function normalizeRecords() {
        let changed = false;
        userRecordLogs = userRecordLogs.filter(l => l && Number.isFinite(Number(l.temp))).map((l, i) => {
            if (!l.id) { l.id = `r${Date.now()}${i}`; changed = true; }
            if (!Number.isFinite(Number(l.ts))) { l.ts = parseLegacyTime(l.time); changed = true; }
            l.temp = Number(l.temp);
            l.severity = Number.isFinite(Number(l.severity)) ? Number(l.severity) : 1;
            const sys = Number(l.systolic), dia = Number(l.diastolic);
            if (Number.isFinite(sys) && Number.isFinite(dia) && sys > 0 && dia > 0) { l.systolic = sys; l.diastolic = dia; }
            else { delete l.systolic; delete l.diastolic; }
            return l;
        });
        if (changed) saveRecords();
    }
    function saveRecords() { localStorage.setItem('medical_record_logs', JSON.stringify(userRecordLogs)); }
    function sortedRecords() { return [...userRecordLogs].sort((a, b) => a.ts - b.ts); }

    // ===== 諮詢紀錄（Consultation Cases）：一次生病 = 一筆諮詢，保存完整對話 =====
    const CONSULT_STORE = 'medical_consultations';
    let consultations = loadArray(CONSULT_STORE);
    // 舊版只有一行摘要的歷史紀錄，轉成沒有對話內容的諮詢紀錄
    if (!consultations.length && historyData.length) {
        consultations = historyData.map((h, i) => ({
            id: `legacy${h.ts || Date.now()}${i}`, title: h.desc || '歷史查詢', createdAt: h.ts || Date.now(), updatedAt: h.ts || Date.now(),
            status: 'closed', department: h.dept || '', deptKey: null, vitals: null, symptoms: [], messages: [], legacy: true
        }));
    }
    let currentCaseId = null;
    try { currentCaseId = localStorage.getItem('medical_current_case') || null; } catch { currentCaseId = null; }

    function saveConsultations() {
        try { localStorage.setItem(CONSULT_STORE, JSON.stringify(consultations.slice(0, 100))); } catch { /* ignore */ }
        try {
            if (currentCaseId) localStorage.setItem('medical_current_case', currentCaseId);
            else localStorage.removeItem('medical_current_case');
        } catch { /* ignore */ }
    }
    function getCurrentCase() { return consultations.find(c => c.id === currentCaseId) || null; }

    function consultTitle(text, selected) {
        const parts = [...selected];
        if (!parts.length && text) parts.push(text.replace(/\s+/g, ' ').slice(0, 16));
        return parts.slice(0, 3).join('、') || '症狀諮詢';
    }
    function currentVitals() {
        const bp = { sys: Number($('bp-sys')?.value) || null, dia: Number($('bp-dia')?.value) || null };
        return {
            age: $('age')?.value || '', gender: genderSelect?.value || '',
            temp: tempInput?.value || '', severity: severityInput?.value || '',
            systolic: bp && bp.sys ? bp.sys : null, diastolic: bp && bp.dia ? bp.dia : null
        };
    }

    function consultItemHtml(c, compact = false) {
        const count = Array.isArray(c.messages) ? c.messages.filter(m => !m.welcome).length : 0;
        const closed = c.status === 'closed';
        return `<div class="history-item consult-item${c.id === currentCaseId ? ' current' : ''}" data-case="${escapeHtml(c.id)}">
                <div class="consult-item-main">
                    <div class="history-title">${escapeHtml(c.title || '症狀諮詢')} <span class="consult-status ${closed ? 'closed' : 'active'}">${closed ? '已結束' : '進行中'}</span>${c.id === currentCaseId ? ' <span class="consult-status current">目前諮詢</span>' : ''}</div>
                    <div class="history-meta">${escapeHtml(formatFriendlyTime(new Date(c.updatedAt || c.createdAt), true))}｜科別：${escapeHtml(c.department || '尚未分析')}｜${count} 則對話</div>
                </div>
                <div class="consult-item-actions">
                    <button type="button" class="consult-btn consult-resume" data-resume="${escapeHtml(c.id)}">💬 繼續追問</button>
                    <button type="button" class="icon-btn danger" data-del-case="${escapeHtml(c.id)}" aria-label="刪除這筆諮詢" title="刪除">🗑️</button>
                </div>
            </div>`;
    }

    function renderHistory() {
        const sorted = [...consultations].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        const empty = '<div class="empty-note">目前尚無諮詢紀錄。完成一次 AI 分析後會自動存檔，之後可以從這裡「繼續追問」。</div>';
        if (historyList) historyList.innerHTML = sorted.length ? sorted.slice(0, 50).map(c => consultItemHtml(c)).join('') : empty;
        const modalList = $('consult-history-list');
        if (modalList) modalList.innerHTML = sorted.length ? sorted.slice(0, 50).map(c => consultItemHtml(c, true)).join('') : empty;
    }

    function deleteConsultation(id) {
        const idx = consultations.findIndex(c => c.id === id);
        if (idx < 0) return;
        const wasCurrent = id === currentCaseId;
        consultations.splice(idx, 1);
        if (wasCurrent) { currentCaseId = null; startNewConsultation(false); }
        saveConsultations();
        renderHistory();
        showToast('已刪除這筆諮詢紀錄。', 'info');
    }

    [historyList, $('consult-history-list')].forEach(list => list?.addEventListener('click', e => {
        const resume = e.target.closest('[data-resume]');
        const del = e.target.closest('[data-del-case]');
        if (resume) resumeConsultation(resume.dataset.resume);
        else if (del) deleteConsultation(del.dataset.delCase);
    }));

    $('clear-history-btn')?.addEventListener('click', () => {
        if (!consultations.length) return showToast('目前沒有諮詢紀錄可清空。', 'info');
        consultations = [];
        historyData = [];
        localStorage.removeItem('medical_history_data');
        currentCaseId = null;
        saveConsultations();
        startNewConsultation(false);
        renderHistory();
        showToast('已清空諮詢紀錄。', 'info');
    });

    // ===== 個人過敏與用藥安全檔案 =====
    const ALLERGY_STORE = 'medical_allergy_profile';
    const DRUG_ALLERGY_PRESETS = ['盤尼西林／抗生素', '止痛退燒藥 (NSAIDs)', '阿斯匹靈', '磺胺類藥物', '顯影劑'];
    const OTHER_ALLERGY_PRESETS = ['海鮮／甲殼類', '花生／堅果', '牛奶／蛋類', '塵蟎', '花粉', '寵物毛屑'];
    let allergyProfile = (() => {
        try {
            const p = JSON.parse(localStorage.getItem(ALLERGY_STORE) || '{}') || {};
            return { drugs: Array.isArray(p.drugs) ? p.drugs : [], others: Array.isArray(p.others) ? p.others : [], note: typeof p.note === 'string' ? p.note : '', none: !!p.none };
        } catch { return { drugs: [], others: [], note: '', none: false }; }
    })();
    function saveAllergyProfile() { try { localStorage.setItem(ALLERGY_STORE, JSON.stringify(allergyProfile)); } catch { /* ignore */ } }
    function allergyCount() { return allergyProfile.none ? 0 : allergyProfile.drugs.length + allergyProfile.others.length; }
    function allergySummaryText() {
        if (allergyProfile.none) return '無已知過敏' + (allergyProfile.note ? `；備註：${allergyProfile.note}` : '');
        const parts = [];
        if (allergyProfile.drugs.length) parts.push(`藥物過敏：${allergyProfile.drugs.join('、')}`);
        if (allergyProfile.others.length) parts.push(`食物／環境過敏原：${allergyProfile.others.join('、')}`);
        if (allergyProfile.note) parts.push(`備註／慢性病史：${allergyProfile.note}`);
        return parts.join('；');
    }
    function hasAllergyInfo() { return !!(allergySummaryText()); }

    function renderAllergyEditors() {
        document.querySelectorAll('.allergy-group').forEach(group => {
            const key = group.dataset.group;
            const presets = key === 'drugs' ? DRUG_ALLERGY_PRESETS : OTHER_ALLERGY_PRESETS;
            const chosen = allergyProfile[key];
            const all = [...presets, ...chosen.filter(x => !presets.includes(x))];
            const chips = group.querySelector('.allergy-chips');
            if (chips) chips.innerHTML = all.map(name => {
                const on = chosen.includes(name);
                const custom = !presets.includes(name);
                return `<button type="button" class="allergy-chip${on ? ' active' : ''}" data-allergy="${escapeHtml(name)}" aria-pressed="${on}">${on ? '✓ ' : ''}${escapeHtml(name)}${custom ? ' <span class="allergy-remove" aria-hidden="true">×</span>' : ''}</button>`;
            }).join('');
        });
        document.querySelectorAll('.allergy-grid, .allergy-card').forEach(el => el.classList.toggle('is-none', allergyProfile.none));
        document.querySelectorAll('#allergy-none, [data-allergy-none]').forEach(cb => { cb.checked = allergyProfile.none; });
        document.querySelectorAll('#allergy-note, [data-allergy-note]').forEach(inp => { if (inp.value !== allergyProfile.note) inp.value = allergyProfile.note; });
        const n = allergyCount();
        const badge = $('allergy-mini-badge');
        if (badge) { badge.textContent = `🛡️ ${n}`; badge.classList.toggle('hidden', !n); badge.title = `過敏檔案（已設 ${n} 項）`; }
        const strip = $('allergy-strip');
        if (strip) {
            const summary = allergySummaryText();
            strip.classList.toggle('hidden', !summary);
            const t = $('allergy-strip-text');
            if (t) t.textContent = summary ? `🛡️ 已自動帶入過敏紀錄：${summary.replace(/藥物過敏：|食物／環境過敏原：/g, '')}` : '';
        }
        updateEducation(lastEducationResult || triage(''));
    }

    function toggleAllergy(group, name) {
        const arr = allergyProfile[group];
        const i = arr.indexOf(name);
        if (i >= 0) arr.splice(i, 1); else arr.push(name);
        if (arr.length) allergyProfile.none = false;
        saveAllergyProfile();
        renderAllergyEditors();
    }
    function addCustomAllergy(groupEl) {
        const input = groupEl.querySelector('.allergy-custom input');
        const val = (input?.value || '').trim();
        if (!val) return;
        const key = groupEl.dataset.group;
        if (!allergyProfile[key].includes(val)) allergyProfile[key].push(val);
        allergyProfile.none = false;
        if (input) input.value = '';
        saveAllergyProfile();
        renderAllergyEditors();
        showToast(`已加入：${val}`);
    }
    document.querySelectorAll('.allergy-group').forEach(group => {
        group.addEventListener('click', e => {
            const chip = e.target.closest('[data-allergy]');
            if (chip) { toggleAllergy(group.dataset.group, chip.dataset.allergy); return; }
            if (e.target.closest('.allergy-custom button')) addCustomAllergy(group);
        });
        group.querySelector('.allergy-custom input')?.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); addCustomAllergy(group); }
        });
    });
    document.addEventListener('change', e => {
        if (e.target.matches('#allergy-none, [data-allergy-none]')) {
            allergyProfile.none = e.target.checked;
            if (allergyProfile.none) { allergyProfile.drugs = []; allergyProfile.others = []; }
            saveAllergyProfile();
            renderAllergyEditors();
            showToast(allergyProfile.none ? '已標記為「無已知過敏」。' : '已取消「無已知過敏」。', 'info');
        }
    });
    document.addEventListener('input', e => {
        if (e.target.matches('#allergy-note, [data-allergy-note]')) {
            allergyProfile.note = e.target.value.slice(0, 80);
            saveAllergyProfile();
            document.querySelectorAll('#allergy-note, [data-allergy-note]').forEach(inp => { if (inp !== e.target) inp.value = allergyProfile.note; });
            renderAllergyEditors();
        }
    });

    // 過敏檔案彈窗：把卡片內容搬進彈窗 / 搬回原位，確保只有一份編輯介面
    const allergyModal = $('allergy-modal');
    const allergyCard = $('allergy-card');
    let allergyCardAnchor = null;
    function openAllergyModal() {
        if (!allergyModal || !allergyCard) return;
        if (!allergyCardAnchor) {
            allergyCardAnchor = document.createElement('div');
            allergyCardAnchor.hidden = true;
            allergyCard.parentNode.insertBefore(allergyCardAnchor, allergyCard);
        }
        $('allergy-modal-body')?.appendChild(allergyCard);
        allergyCard.classList.add('in-modal');
        allergyModal.classList.remove('hidden');
    }
    function closeAllergyModal() {
        if (!allergyModal || allergyModal.classList.contains('hidden')) return;
        allergyModal.classList.add('hidden');
        if (allergyCardAnchor && allergyCard) {
            allergyCardAnchor.parentNode.insertBefore(allergyCard, allergyCardAnchor.nextSibling);
            allergyCard.classList.remove('in-modal');
        }
    }
    $('allergy-quick-btn')?.addEventListener('click', openAllergyModal);
    document.addEventListener('click', e => { if (e.target.closest('[data-open-allergy]')) openAllergyModal(); });
    $('allergy-modal-close')?.addEventListener('click', closeAllergyModal);
    allergyModal?.addEventListener('click', e => { if (e.target === allergyModal) closeAllergyModal(); });

    // 歷史諮詢快速清單
    const consultHistoryModal = $('consult-history-modal');
    function openConsultHistory() { renderHistory(); consultHistoryModal?.classList.remove('hidden'); }
    function closeConsultHistory() { consultHistoryModal?.classList.add('hidden'); }
    $('history-consult-btn')?.addEventListener('click', openConsultHistory);
    $('consult-history-close')?.addEventListener('click', closeConsultHistory);
    consultHistoryModal?.addEventListener('click', e => { if (e.target === consultHistoryModal) closeConsultHistory(); });

    renderHistory();

    // 圖表：一張雙軸組合圖（長條＝不舒服程度，折線＝體溫），並標示 37.5°C / 38°C 參考線
    // 軸標題改為水平正字：畫在左右 Y 軸頂端上方（不再旋轉 90 度）
    const horizontalAxisTitles = {
        id: 'horizontalAxisTitles',
        afterDraw(chart) {
            const { ctx, chartArea } = chart;
            const left = chart.scales.yTemp || chart.scales.yBp;
            const right = chart.scales.ySev;
            ctx.save();
            ctx.font = '600 11.5px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
            ctx.fillStyle = '#475569';
            ctx.textBaseline = 'bottom';
            const y = chartArea.top - 6;
            if (left) { ctx.textAlign = 'left'; ctx.fillText(left.id === 'yBp' ? '血壓 (mmHg)' : '體溫 (°C)', Math.max(2, chartArea.left - 30), y); }
            if (right) { ctx.textAlign = 'right'; ctx.fillText('不舒服程度', Math.min(chart.width - 2, chartArea.right + 22), y); }
            ctx.restore();
        }
    };

    const referenceLines = {
        id: 'referenceLines',
        afterDatasetsDraw(chart) {
            const y = chart.scales.yTemp;
            if (!y || chart.$mode === 'bp') return;
            const { ctx, chartArea } = chart;
            const placed = [];
            [[38.0, '#ef4444', '38.0°C 發燒'], [37.5, '#d97706', '37.5°C 微燒']].forEach(([v, color, text]) => {
                const py = y.getPixelForValue(v);
                if (py < chartArea.top || py > chartArea.bottom) return;
                let ty = py - 4;
                while (placed.some(prev => Math.abs(prev - ty) < 12)) ty += 12;
                placed.push(ty);
                ctx.save();
                ctx.setLineDash([5, 4]);
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(chartArea.left, py);
                ctx.lineTo(chartArea.right, py);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = color;
                ctx.font = '11px "Noto Sans TC", sans-serif';
                ctx.textAlign = 'right';
                ctx.fillText(text, chartArea.right - 4, ty);
                ctx.restore();
            });
        }
    };

    function tempColor(t) {
        const k = classifyTemp(t).key;
        return k === 'high' ? '#b91c1c' : k === 'fever' ? '#ef4444' : k === 'warm' ? '#f59e0b' : k === 'low' ? '#3b82f6' : '#10b981';
    }

    let chartMode = 'vitals';
    const bpReferenceLines = {
        id: 'bpReferenceLines',
        afterDatasetsDraw(chart) {
            const y = chart.scales.yBp;
            if (!y || chart.$mode !== 'bp') return;
            const { ctx, chartArea } = chart;
            [[140, '#ef4444', '收縮壓 140', chartArea.right - 4, 'right'], [120, '#d97706', '收縮壓 120', chartArea.right - 4, 'right'],
             [90, '#ef4444', '舒張壓 90', chartArea.left + 4, 'left'], [80, '#d97706', '舒張壓 80', chartArea.left + 4, 'left']].forEach(([v, color, text, tx, align]) => {
                const py = y.getPixelForValue(v);
                if (py < chartArea.top || py > chartArea.bottom) return;
                ctx.save();
                ctx.setLineDash([5, 4]);
                ctx.strokeStyle = color;
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.moveTo(chartArea.left, py);
                ctx.lineTo(chartArea.right, py);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = color;
                ctx.font = '10.5px "Noto Sans TC", sans-serif';
                ctx.textAlign = align;
                ctx.fillText(text, tx, py - 3);
                ctx.restore();
            });
        }
    };

    function ensureChart() {
        const canvas = $('healthChart');
        if (!canvas || typeof Chart === 'undefined' || window.healthChartObj) return;
        window.healthChartObj = new Chart(canvas.getContext('2d'), {
            data: { labels: [], datasets: [] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: { padding: { top: 18 } },
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 10 } } }
            },
            plugins: [referenceLines, bpReferenceLines, horizontalAxisTitles]
        });
    }

    function applyChartMode(chart, shown) {
        const title = $('chart-title');
        chart.$mode = chartMode;
        if (chartMode === 'bp') {
            const sys = shown.map(r => Number.isFinite(r.systolic) ? r.systolic : null);
            const dia = shown.map(r => Number.isFinite(r.diastolic) ? r.diastolic : null);
            const vals = [...sys, ...dia].filter(v => v !== null);
            chart.data.datasets = [
                { type: 'line', label: '收縮壓 (mmHg)', data: sys, yAxisID: 'yBp', borderColor: '#e11d48', backgroundColor: '#e11d48', borderWidth: 2.5, pointRadius: 5, pointHoverRadius: 7, tension: 0.25, spanGaps: true, pointBackgroundColor: '#e11d48', pointBorderColor: '#fff', pointBorderWidth: 2 },
                { type: 'line', label: '舒張壓 (mmHg)', data: dia, yAxisID: 'yBp', borderColor: '#2563eb', backgroundColor: '#2563eb', borderWidth: 2.5, pointRadius: 5, pointHoverRadius: 7, tension: 0.25, spanGaps: true, pointBackgroundColor: '#2563eb', pointBorderColor: '#fff', pointBorderWidth: 2 }
            ];
            chart.options.plugins.legend.labels.generateLabels = undefined;
            chart.options.plugins.tooltip = { callbacks: { label: ctx => `${ctx.dataset.label.replace(' (mmHg)', '')}：${ctx.parsed.y} mmHg` } };
            chart.options.scales = {
                x: { grid: { display: false }, ticks: { autoSkip: true, maxRotation: 0 } },
                yBp: { type: 'linear', position: 'left', min: Math.min(50, ...(vals.length ? [Math.floor(Math.min(...vals) / 10) * 10] : [])), max: Math.max(160, ...(vals.length ? [Math.ceil(Math.max(...vals) / 10) * 10] : [])), ticks: { stepSize: 20 } }
            };
            if (title) title.innerHTML = '血壓趨勢 <small class="chart-sub">（收縮壓／舒張壓，最多顯示最近 14 筆）</small>';
            return vals.length;
        }
        chart.data.datasets = [
            {
                type: 'bar', label: '不舒服程度 (1–10)', data: shown.map(r => r.severity), yAxisID: 'ySev',
                backgroundColor: 'rgba(99, 132, 255, 0.28)', borderColor: 'rgba(99, 132, 255, 0.55)',
                borderWidth: 1, borderRadius: 6, order: 2, barPercentage: 0.55, categoryPercentage: 0.8
            },
            {
                type: 'line', label: '體溫 (°C)', data: shown.map(r => r.temp), yAxisID: 'yTemp',
                borderColor: '#ef4444', backgroundColor: '#ef4444', borderWidth: 2.5,
                pointRadius: 5, pointHoverRadius: 7, tension: 0.25, order: 1,
                pointBackgroundColor: shown.map(r => tempColor(r.temp)), pointBorderColor: '#fff', pointBorderWidth: 2
            }
        ];
        chart.options.plugins.legend.labels.generateLabels = chart => [
            { text: '體溫 (°C)・左軸', fillStyle: '#ef4444', strokeStyle: '#ef4444', pointStyle: 'circle', datasetIndex: 1 },
            { text: '不舒服程度 (1–10)・右軸', fillStyle: 'rgba(99, 132, 255, 0.35)', strokeStyle: 'rgba(99, 132, 255, 0.6)', pointStyle: 'rect', datasetIndex: 0 }
        ];
        chart.options.plugins.tooltip = {
            callbacks: {
                label: ctx => ctx.dataset.yAxisID === 'yTemp'
                    ? `體溫：${Number(ctx.parsed.y).toFixed(1)} °C（${classifyTemp(Number(ctx.parsed.y)).label.replace(/[（）]/g, '')}）`
                    : `不舒服程度：${ctx.parsed.y} / 10`
            }
        };
        const temps = shown.map(r => r.temp);
        chart.options.scales = {
            x: { grid: { display: false }, ticks: { autoSkip: true, maxRotation: 0 } },
            yTemp: { type: 'linear', position: 'left', min: Math.min(35, Math.floor(Math.min(...temps))), max: Math.max(41, Math.ceil(Math.max(...temps))), ticks: { stepSize: 1, callback: v => `${v}°` } },
            ySev: { type: 'linear', position: 'right', min: 0, max: 10, grid: { drawOnChartArea: false }, ticks: { stepSize: 2 } }
        };
        if (title) title.innerHTML = '體溫與不舒服程度變化 <small class="chart-sub">（依量測時間排序，最多顯示最近 14 筆）</small>';
        return shown.length;
    }

    document.querySelectorAll('.chart-switch-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            chartMode = btn.dataset.chart === 'bp' ? 'bp' : 'vitals';
            document.querySelectorAll('.chart-switch-btn').forEach(b => {
                const on = b === btn;
                b.classList.toggle('active', on);
                b.setAttribute('aria-pressed', String(on));
            });
            updateDashboard();
        });
    });

    function updateDashboard() {
        const records = sortedRecords();
        const body = $('records-body');
        const empty = $('records-empty');
        const has = records.length > 0;
        body?.classList.toggle('hidden', !has);
        empty?.classList.toggle('hidden', has);
        ['export-csv-btn', 'export-json-btn'].forEach(id => { const b = $(id); if (b) b.disabled = !has; });

        const setText = (id, t) => { const el = $(id); if (el) el.textContent = t; };
        if (!has) {
            setText('latest-temp', '尚無紀錄'); setText('avg-temp', '尚無紀錄');
            setText('latest-severity', '尚無紀錄'); setText('record-count', '0 筆');
            setText('latest-temp-note', '請先到「症狀諮詢與分診」記錄體溫');
            setText('avg-temp-trend', '—'); setText('latest-severity-note', '—'); setText('record-range', '—');
            return;
        }
        const latest = records.at(-1);
        const weekAgo = Date.now() - 7 * 86400000;
        const week = records.filter(r => r.ts >= weekAgo);
        const avgBase = week.length ? week : records;
        const avg = avgBase.reduce((a, r) => a + r.temp, 0) / avgBase.length;
        const feverCount = week.filter(r => r.temp >= 38).length;

        setText('latest-temp', `${latest.temp.toFixed(1)} °C`);
        setText('latest-temp-note', `${formatFriendlyTime(new Date(latest.ts), true)}｜${classifyTemp(latest.temp).label.replace(/[（）]/g, '')}`);
        setText('avg-temp', `${avg.toFixed(1)} °C`);
        setText('avg-temp-trend', week.length ? `共 ${week.length} 筆，其中 ${feverCount} 筆 ≥ 38°C` : '近 7 天無紀錄，改以全部紀錄計算');
        setText('latest-severity', `${latest.severity} / 10`);
        setText('latest-severity-note', latest.severity >= 7 ? '⚠️ 不舒服程度偏高' : latest.severity >= 4 ? '中等程度' : '✓ 程度輕微');
        setText('record-count', `${records.length} 筆`);
        setText('record-range', `${formatFriendlyTime(new Date(records[0].ts), true)} ～ ${formatFriendlyTime(new Date(latest.ts), true)}`);

        // 明細表（最新在上）
        const tbody = $('record-table-body');
        if (tbody) {
            tbody.innerHTML = [...records].reverse().map(r => {
                const c = classifyTemp(r.temp);
                const bp = hasBp(r) ? classifyBp(r.systolic, r.diastolic) : null;
                return `<tr data-id="${escapeHtml(r.id)}">
                    <td class="cell-time">${escapeHtml(formatTableTime(new Date(r.ts)))}${r.sample ? ' <span class="sample-tag">範例</span>' : ''}</td>
                    <td><span class="temp-badge tone-${c.key}">${r.temp.toFixed(1)}°C</span></td>
                    <td>${bp ? `<span class="bp-badge bp-${bp.key}" title="${escapeHtml(bp.label)}">${r.systolic}/${r.diastolic}</span>` : '<span class="bp-none">—</span>'}</td>
                    <td>${r.severity} / 10</td>
                    <td class="row-actions">
                        <button type="button" class="icon-btn" data-edit="${escapeHtml(r.id)}" aria-label="編輯這筆紀錄" title="編輯">✏️</button>
                        <button type="button" class="icon-btn danger" data-del="${escapeHtml(r.id)}" aria-label="刪除這筆紀錄" title="刪除">🗑️</button>
                    </td>
                </tr>`;
            }).join('');
        }

        ensureChart();
        const chart = window.healthChartObj;
        if (chart) {
            const shown = records.slice(-14);
            chart.data.labels = shown.map(r => formatFriendlyTime(new Date(r.ts)));
            applyChartMode(chart, shown);
            chart.update();
        }
    }

    $('add-record-btn')?.addEventListener('click', () => {
        const temp = Number.parseFloat(tempInput?.value);
        const severity = Number.parseInt(severityInput?.value, 10);
        if (!Number.isFinite(temp) || temp < 34 || temp > 43) {
            showToast('請輸入有效體溫（34.0 ~ 43.0°C）。', 'error');
            tempInput?.focus();
            return;
        }
        const bp = readBpInputs();
        if (bp.error) { showToast(bp.error, 'error'); return; }
        const dateObj = recordTimeInput?.value ? new Date(recordTimeInput.value) : new Date();
        const ts = Number.isNaN(dateObj.getTime()) ? Date.now() : dateObj.getTime();
        const rec = { id: `r${Date.now()}${Math.floor(Math.random() * 1000)}`, temp: Math.round(temp * 10) / 10, severity, ts };
        if (bp.sys !== null) { rec.systolic = bp.sys; rec.diastolic = bp.dia; }
        userRecordLogs.push(rec);
        saveRecords();
        updateDashboard();
        showToast(`已記錄：${formatFriendlyTime(new Date(ts), true)}｜${temp.toFixed(1)}°C｜不舒服程度 ${severity} 分${bp.sys !== null ? `｜血壓 ${bp.sys}/${bp.dia}` : ''}`);
        if (bp.sys !== null) {
            if ($('bp-sys')) $('bp-sys').value = '';
            if ($('bp-dia')) $('bp-dia').value = '';
            updateBpStatus();
        }
    });

    // ---------- 血壓（選填） ----------
    function updateBpStatus() {
        const el = $('bp-status');
        if (!el) return;
        const sv = $('bp-sys')?.value.trim() || '', dv = $('bp-dia')?.value.trim() || '';
        if (!sv && !dv) { el.textContent = ''; el.className = 'bp-status'; return; }
        const sys = Number(sv), dia = Number(dv);
        if (!sv || !dv || !Number.isFinite(sys) || !Number.isFinite(dia)) { el.textContent = '請填寫兩項'; el.className = 'bp-status bp-muted'; return; }
        if (sys < 60 || sys > 250 || dia < 30 || dia > 160) { el.textContent = '數值超出範圍'; el.className = 'bp-status bp-high'; return; }
        const c = classifyBp(sys, dia);
        el.textContent = c.label;
        el.className = `bp-status bp-${c.key}`;
    }
    function readBpInputs() {
        const fields = $('bp-fields');
        const sv = $('bp-sys')?.value.trim() || '', dv = $('bp-dia')?.value.trim() || '';
        if (!fields || fields.classList.contains('hidden') || (!sv && !dv)) return { sys: null, dia: null };
        const sys = Number(sv), dia = Number(dv);
        if (!sv || !dv) return { error: '血壓請同時填寫收縮壓與舒張壓，或清空兩欄不記錄血壓。' };
        if (!Number.isInteger(sys) || sys < 60 || sys > 250) { $('bp-sys')?.focus(); return { error: '收縮壓請輸入 60 ~ 250 mmHg 的整數。' }; }
        if (!Number.isInteger(dia) || dia < 30 || dia > 160) { $('bp-dia')?.focus(); return { error: '舒張壓請輸入 30 ~ 160 mmHg 的整數。' }; }
        if (dia >= sys) return { error: '舒張壓應小於收縮壓，請再確認血壓數值。' };
        return { sys, dia };
    }
    $('bp-toggle-btn')?.addEventListener('click', () => {
        const fields = $('bp-fields');
        const btn = $('bp-toggle-btn');
        if (!fields) return;
        const open = fields.classList.contains('hidden');
        fields.classList.toggle('hidden', !open);
        btn?.setAttribute('aria-expanded', String(open));
        if (btn) btn.textContent = open ? '－ 收合血壓（選填）' : '＋ 同時記錄血壓（選填）';
        if (open) $('bp-sys')?.focus();
        else {
            if ($('bp-sys')) $('bp-sys').value = '';
            if ($('bp-dia')) $('bp-dia').value = '';
            updateBpStatus();
        }
    });
    ['bp-sys', 'bp-dia'].forEach(id => $(id)?.addEventListener('input', updateBpStatus));

    // 刪除
    $('record-table-body')?.addEventListener('click', e => {
        const del = e.target.closest('[data-del]');
        const edit = e.target.closest('[data-edit]');
        if (del) {
            const idx = userRecordLogs.findIndex(r => r.id === del.dataset.del);
            if (idx < 0) return;
            const removed = userRecordLogs[idx];
            userRecordLogs.splice(idx, 1);
            saveRecords();
            updateDashboard();
            showToast(`已刪除 ${formatFriendlyTime(new Date(removed.ts), true)} 的紀錄。`, 'info');
        } else if (edit) {
            openEditModal(edit.dataset.edit);
        }
    });

    // 編輯彈窗
    const editModal = $('edit-record-modal');
    let editingId = null;
    function openEditModal(id) {
        const r = userRecordLogs.find(x => x.id === id);
        if (!r || !editModal) return;
        editingId = id;
        $('edit-time').value = toLocalInputValue(new Date(r.ts));
        $('edit-temp').value = r.temp.toFixed(1);
        $('edit-severity').value = r.severity;
        $('edit-sys').value = hasBp(r) ? r.systolic : '';
        $('edit-dia').value = hasBp(r) ? r.diastolic : '';
        $('edit-error').classList.add('hidden');
        editModal.classList.remove('hidden');
        $('edit-temp').focus();
    }
    function closeEditModal() { editModal?.classList.add('hidden'); editingId = null; }
    $('edit-cancel-btn')?.addEventListener('click', closeEditModal);
    $('edit-record-form')?.addEventListener('submit', e => {
        e.preventDefault();
        const r = userRecordLogs.find(x => x.id === editingId);
        const err = $('edit-error');
        const t = Number.parseFloat($('edit-time').value ? new Date($('edit-time').value).getTime() : NaN);
        const temp = Number.parseFloat($('edit-temp').value);
        const sev = Number.parseInt($('edit-severity').value, 10);
        let msg = '';
        if (!r) msg = '找不到這筆紀錄。';
        else if (!Number.isFinite(t)) msg = '請選擇量測時間。';
        else if (!Number.isFinite(temp) || temp < 34 || temp > 43) msg = '體溫請輸入 34.0 ~ 43.0°C。';
        else if (!Number.isFinite(sev) || sev < 1 || sev > 10) msg = '不舒服程度請輸入 1 ~ 10。';
        const sv = $('edit-sys').value.trim(), dv = $('edit-dia').value.trim();
        const sys = Number(sv), dia = Number(dv);
        if (!msg && (sv || dv)) {
            if (!sv || !dv) msg = '血壓請同時填寫收縮壓與舒張壓，或兩欄都留空。';
            else if (!Number.isInteger(sys) || sys < 60 || sys > 250) msg = '收縮壓請輸入 60 ~ 250 mmHg 的整數。';
            else if (!Number.isInteger(dia) || dia < 30 || dia > 160) msg = '舒張壓請輸入 30 ~ 160 mmHg 的整數。';
            else if (dia >= sys) msg = '舒張壓應小於收縮壓，請再確認血壓數值。';
        }
        if (msg) { err.textContent = msg; err.classList.remove('hidden'); return; }
        r.ts = t; r.temp = Math.round(temp * 10) / 10; r.severity = sev;
        if (sv && dv) { r.systolic = sys; r.diastolic = dia; } else { delete r.systolic; delete r.diastolic; }
        saveRecords();
        closeEditModal();
        updateDashboard();
        showToast('已儲存修改。');
    });

    // 匯出
    function download(filename, content, mime) {
        const blob = new Blob([content], { type: mime });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
    function stamp() { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; }
    $('export-csv-btn')?.addEventListener('click', () => {
        const rows = sortedRecords();
        if (!rows.length) return showToast('目前沒有紀錄可匯出。', 'info');
        const csv = '\uFEFF' + ['量測時間,體溫(°C),收縮壓(mmHg),舒張壓(mmHg),不舒服程度(1-10),體溫狀態'].concat(rows.map(r => {
            const d = new Date(r.ts);
            return [`${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`, r.temp.toFixed(1), hasBp(r) ? r.systolic : '', hasBp(r) ? r.diastolic : '', r.severity, classifyTemp(r.temp).label.replace(/[（）]/g, '')].join(',');
        })).join('\r\n');
        download(`健康紀錄_${stamp()}.csv`, `個人過敏與用藥檔案,"${allergySummaryText().replace(/"/g, '""') || '未填寫'}"\r\n${csv}`, 'text/csv;charset=utf-8');
        showToast(`已匯出 ${rows.length} 筆紀錄（CSV）。`);
    });
    $('export-json-btn')?.addEventListener('click', () => {
        const rows = sortedRecords();
        if (!rows.length) return showToast('目前沒有紀錄可匯出。', 'info');
        download(`健康紀錄_${stamp()}.json`, JSON.stringify({ allergyProfile: { summary: allergySummaryText() || '未填寫', ...allergyProfile }, records: rows.map(r => ({ measuredAt: toLocalInputValue(new Date(r.ts)), temp: r.temp, systolic: hasBp(r) ? r.systolic : null, diastolic: hasBp(r) ? r.diastolic : null, severity: r.severity })) }, null, 2), 'application/json');
        showToast(`已匯出 ${rows.length} 筆紀錄（JSON）。`);
    });

    // 範例紀錄
    function loadSampleRecords() {
        const now = new Date();
        const mk = (daysAgo, h, m, temp, severity, systolic, diastolic) => {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, m);
            return { id: `s${Date.now()}${daysAgo}${h}`, temp, severity, ts: d.getTime(), sample: true, systolic, diastolic };
        };
        userRecordLogs = userRecordLogs.filter(r => !r.sample).concat([
            mk(4, 8, 10, 36.6, 2, 112, 72), mk(3, 21, 30, 37.4, 3, 118, 76), mk(2, 9, 0, 38.1, 5, 124, 82),
            mk(2, 21, 0, 38.6, 7, 131, 86), mk(1, 8, 30, 37.9, 5, 126, 80), mk(1, 20, 15, 37.3, 3, 119, 77), mk(0, 9, 5, 36.8, 2, 115, 74)
        ]);
        saveRecords();
        updateDashboard();
        showToast('已載入 7 筆範例紀錄（標示「範例」），可隨時刪除。', 'info');
    }
    $('load-sample-records-btn')?.addEventListener('click', loadSampleRecords);
    $('load-sample-records-btn-2')?.addEventListener('click', loadSampleRecords);

    normalizeRecords();

    // ---------- 6. 症狀多選、加權分診與建議卡 ----------
    const emergencyModal = $('emergency-modal');
    let currentDept = '一般內科 / 家醫科';

    const DEPTS = {
        ent: { name: '耳鼻喉科 / 一般家醫科', summary: '可能有上呼吸道感染（感冒／流感），建議多喝水、多休息。', guide: '若持續高燒超過 38.5°C、呼吸急促或極度虛弱，請盡快就醫。' },
        gi: { name: '腸胃肝膽科', summary: '可能與胃酸逆流或腸胃不適有關，建議清淡飲食、避免刺激性食物。', guide: '若出現劇烈腹痛、吐血、黑便或持續嘔吐，請盡快就醫。' },
        ortho: { name: '骨科 / 復健科', summary: '可能為軟組織扭傷或關節發炎，建議適度休息，受傷初期可冰敷。', guide: '若關節變形、無法承重、明顯腫脹或麻木，請盡快就醫。' },
        general: { name: '一般內科 / 家醫科', summary: '目前症狀較不明確，建議先由家醫科或一般內科整體評估。', guide: '若症狀持續加重、發燒不退或出現新的不舒服，請就醫評估。' },
        emergency: { name: '急診科', summary: '偵測到可能的危險徵兆，需優先排除急重症。', guide: '請勿自行開車，立即撥打 119 或由家人陪同前往急診室。' }
    };
    // 症狀按鈕 -> 各科別權重
    const CHIP_WEIGHTS = {
        '發燒': { ent: 2 }, '咳嗽': { ent: 3 }, '流鼻水': { ent: 3 }, '喉嚨痛': { ent: 3 },
        '頭痛': { ent: 1, general: 1 }, '肌肉痠痛': { ent: 1, general: 1 },
        '胃痛胃酸逆流': { gi: 4 }, '關節扭傷腫脹': { ortho: 4 }
    };
    // 文字描述關鍵字 -> 權重
    const TEXT_WEIGHTS = [
        [/咳嗽|咳痰|有痰/, 'ent', 2], [/流鼻水|鼻塞|打噴嚏/, 'ent', 2], [/喉嚨痛|喉嚨癢|喉嚨不舒服|喉嚨卡|喉嚨腫|喉嚨/, 'ent', 1.5],
        [/感冒|流感|發燒|發熱/, 'ent', 1], [/頭痛|頭暈|肌肉痠痛|全身痠痛/, 'ent', 0.5],
        [/胃痛|胃酸|逆流|腹痛|肚子痛|腹瀉|拉肚子|噁心|嘔吐|想吐/, 'gi', 3],
        [/扭傷|拉傷|關節|腫脹|骨折|跌倒|撞到|腰痠|膝蓋/, 'ortho', 3]
    ];
    // 危險徵兆（優先級 1）
    const RED_FLAGS = [
        [/胸痛|胸口痛|胸悶痛/, '胸痛'], [/呼吸困難|喘不過氣|呼吸急促|無法呼吸/, '呼吸困難'],
        [/昏厥|昏倒|昏過去|暈倒|失去意識/, '昏厥'], [/單側無力|半邊無力|一邊無力|手腳無力|臉歪|嘴歪|口齒不清|說話不清/, '單側無力或疑似中風徵兆'],
        [/大量出血|血流不止|止不住血/, '大量出血'], [/意識不清|意識模糊|叫不醒|昏迷/, '意識不清']
    ];

    function getSelectedSymptoms() {
        return Array.from(document.querySelectorAll('#symptom-tags .chip-btn.active')).map(b => b.dataset.symptom);
    }

    function triage(text = '') {
        const selected = getSelectedSymptoms();
        const temp = Number.parseFloat(tempInput?.value);
        const severity = Number.parseInt(severityInput?.value, 10) || 1;
        const combined = `${selected.join(' ')} ${text}`;
        const flags = RED_FLAGS.filter(([re]) => re.test(combined)).map(([, name]) => name);
        if (selected.includes('胸痛呼吸困難') && !flags.includes('胸痛') && !flags.includes('呼吸困難')) flags.push('胸痛／呼吸困難');
        if (Number.isFinite(temp) && temp >= 40) flags.push(`高燒 ${temp}°C`);
        if (flags.length) {
            return { emergency: true, deptKey: 'emergency', dept: DEPTS.emergency.name, flags, selected, temp, severity, scores: {} };
        }
        const scores = { ent: 0, gi: 0, ortho: 0, general: 0.5 };
        selected.forEach(s => Object.entries(CHIP_WEIGHTS[s] || {}).forEach(([k, w]) => { scores[k] += w; }));
        TEXT_WEIGHTS.forEach(([re, k, w]) => { if (re.test(text)) scores[k] += w; });
        if (Number.isFinite(temp) && temp >= 37.5) scores.ent += 1;
        const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
        const top = ranked[0][0];
        let dept = DEPTS[top].name;
        // 第二名分數接近時，一併列出
        if (top !== 'general' && ranked[1][1] >= ranked[0][1] * 0.6 && ranked[1][0] !== 'general') dept += `（次選：${DEPTS[ranked[1][0]].name}）`;
        return { emergency: false, deptKey: top, dept, flags, selected, temp, severity, scores };
    }

    function updateTipCard(result, symptomsText) {
        const ul = $('advice-bullet-list');
        if (!ul) return;
        const info = DEPTS[result.deptKey];
        let guide = info.guide;
        if (!result.emergency && Number.isFinite(result.temp) && result.temp >= 38.5) guide = `目前體溫 ${result.temp}°C 偏高，請多補充水分、多休息並密切觀察；${guide}`;
        if (!result.emergency && result.severity >= 8) guide += ' 不舒服程度偏高，建議今天就安排就醫。';
        const summary = result.emergency
            ? `偵測到危險徵兆（${result.flags.join('、')}），需優先排除急重症。`
            : info.summary;
        const selectedText = symptomsText || (result.selected.length ? result.selected.join('、') : '尚未選取');
        ul.innerHTML = `
            <li><strong>症狀初步評估：</strong>${escapeHtml(summary)}（已選：${escapeHtml(selectedText)}）</li>
            <li><strong>建議看診科別：</strong>${escapeHtml(result.dept)}</li>
            <li><strong>就醫指引：</strong>${escapeHtml(guide)}</li>
        `;
        ul.closest('.tip-card')?.classList.toggle('tip-emergency', result.emergency);
    }

    let lastEducationResult = null;
    function updateEducation(result) {
        lastEducationResult = result;
        if ($('preset-dept')) $('preset-dept').textContent = result.dept;
        if ($('preset-level')) $('preset-level').textContent = result.emergency ? '⚠️ 建議立即至【急診室】或撥打 119' : '建議先至【基層診所】評估';
        const tempText = Number.isFinite(result.temp) ? `${result.temp}°C` : '未提供';
        if ($('preset-checklist')) {
            $('preset-checklist').innerHTML = `
                <li>✓ 攜帶健保卡與身分證件</li>
                <li>✓ 記錄體溫變化（目前 ${escapeHtml(tempText)}）</li>
                <li>✓ 整理目前服用的藥物清單</li>
                ${hasAllergyInfo() ? `<li>✓ 主動告知醫師過敏紀錄：${escapeHtml(allergySummaryText())}</li>` : ''}
            `;
        }
        if ($('preset-script')) {
            const what = result.selected.join('、') || '身體不適';
            $('preset-script').textContent = `「醫師您好，我目前有${what}，體溫約 ${tempText}，想請醫師協助評估。${hasAllergyInfo() ? `${allergyProfile.none ? '我' : '另外，我的過敏與病史：'}${allergySummaryText()}。` : ''}」`;
        }
    }

    function refreshAdvice(text = '') {
        const result = triage(text);
        currentDept = result.dept;
        updateTipCard(result);
        updateEducation(result);
        renderClinics(result);
        return result;
    }

    document.querySelectorAll('#symptom-tags .chip-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const on = btn.classList.toggle('active');
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            refreshAdvice();
            if (btn.dataset.symptom === '胸痛呼吸困難' && on) openEmergency(btn);
        });
    });

    // ---------- 範例資料 ----------
    const chatInput = $('chat-input');
    function updateCharCount() {
        const c = $('char-count');
        if (c && chatInput) c.textContent = String(chatInput.value.length);
        c?.parentElement?.classList.toggle('near-limit', (chatInput?.value.length || 0) >= 450);
    }

    // ---------- 7. AI 對話與分析 ----------
    const chatMessages = $('chat-messages');
    const sendBtn = $('send-btn');
    const SEND_LABEL = sendBtn ? sendBtn.innerHTML : '';

    chatInput?.addEventListener('input', updateCharCount);
    updateCharCount();

    function appendAiMessage(title, text) {
        if (!chatMessages) return null;
        const row = document.createElement('div');
        row.className = 'msg-row ai';
        const lines = String(text ?? '').split('\n').filter(Boolean);
        row.innerHTML = `
            <div class="bot-badge" aria-hidden="true">🤖</div>
            <div class="bot-bubble">
                <div class="bot-title">${escapeHtml(title)}</div>
                ${lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')}
            </div>`;
        chatMessages.appendChild(row);
        chatMessages.scrollTop = chatMessages.scrollHeight;
        if (recordingCase && !row.classList.contains('loading-msg') && title !== '智慧醫療小幫手（已連線）') recordCaseMessage('ai', text, title);
        return row;
    }

    let recordingCase = false;
    function appendUserMessage(text) {
        if (!chatMessages) return;
        const row = document.createElement('div');
        row.className = 'msg-row user';
        row.textContent = text;
        chatMessages.appendChild(row);
        chatMessages.scrollTop = chatMessages.scrollHeight;
        if (recordingCase) recordCaseMessage('user', text);
    }

    $('clear-chat-btn')?.addEventListener('click', () => {
        if (!chatMessages) return;
        startNewConsultation(false);
        showToast('已清除對話並開始新的諮詢（先前的諮詢仍保留在歷史諮詢中）。', 'info');
    });

    function allergyNoteLine() {
        if (!hasAllergyInfo()) return '';
        const drug = allergyProfile.drugs.length ? `您紀錄的藥物過敏（${allergyProfile.drugs.join('、')}）相關藥物請勿自行服用，領藥時請主動告知藥師。` : '';
        const other = allergyProfile.others.length ? `若症狀包含打噴嚏、流鼻水、起疹或搔癢，也可能與過敏原（${allergyProfile.others.join('、')}）有關。` : '';
        return `\n🛡️ 已參考您的過敏檔案：${allergySummaryText()}。${drug}${other}`;
    }

    function fallbackReply(text, result) {
        const temp = Number.isFinite(result.temp) ? `${result.temp}°C` : '未提供';
        const what = text || result.selected.join('、') || '身體不適';
        return `【建議就診科別】：${result.dept}\n【建議醫療層級】：${result.emergency ? '請立即前往急診或撥打 119' : '建議先至基層診所評估'}\n【看診前準備 CheckList】：\n• 攜帶健保卡與身分證\n• 記錄體溫變化（目前 ${temp}）${hasAllergyInfo() ? `\n• 告知醫師過敏紀錄：${allergySummaryText()}` : ''}\n【看診溝通小抄】：\n「醫師您好，我目前有${what}，體溫約 ${temp}，想請醫師協助評估。」${allergyNoteLine()}\n※ 本回覆僅供衛教參考，不能取代醫師診斷。`;
    }

    function buildPrompt(text, selected) {
        return `病人資料：${$('age')?.value || '未提供'}歲、${genderSelect?.value || '未提供'}、體溫 ${tempInput?.value || '未提供'}°C、嚴重度 ${severityInput?.value || '未提供'}/10、勾選症狀：${selected.join('、') || '無'}。\n病人過敏與病史檔案：${allergySummaryText() || '未填寫'}\n病人描述：${text}`;
    }

    function describeApiError(status, message) {
        const m = String(message || '');
        if (status === 400 && /api key not valid|API_KEY_INVALID/i.test(m)) return 'API Key 無效，請確認右上角「設定 API Key」中貼上的金鑰是否完整（不要有多餘空白）。';
        if (status === 400) return `請求格式錯誤：${m}`;
        if (status === 401 || status === 403) return 'API Key 沒有權限：可能是 Key 限制了網站來源（HTTP referrer）、未啟用 Generative Language API，或所在地區不支援。請到 Google AI Studio 檢查 Key 設定。';
        if (status === 404) return '找不到指定的 Gemini 模型，請確認 script.js 最上方的 GEMINI_MODEL 名稱。';
        if (status === 429) return '已超過 Gemini API 的使用額度或頻率限制，請稍後再試。';
        if (status >= 500) return 'Gemini 伺服器暫時發生問題，請稍後再試。';
        if (status === 0) return '無法連線到 Gemini：可能是網路不通、瀏覽器擴充功能阻擋，或直接以 file:// 開啟頁面。建議用本機伺服器（例如 python -m http.server）開啟，或改用後端代理 BACKEND_API_URL。';
        return m || `HTTP ${status}`;
    }

    function extractGeminiText(data) {
        if (typeof data?.reply === 'string') return data.reply.trim();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        return parts.map(p => p.text || '').join('').trim();
    }

    async function postJson(url, body, headers = {}) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        let res;
        try {
            res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: controller.signal });
        } catch (e) {
            const err = new Error(e.name === 'AbortError' ? '連線逾時（超過 30 秒）' : '網路連線失敗');
            err.status = 0;
            err.hint = e.name === 'AbortError' ? 'Gemini 回應逾時，請稍後再試。' : describeApiError(0);
            throw err;
        } finally {
            clearTimeout(timer);
        }
        let data = {};
        try { data = await res.json(); } catch { data = {}; }
        if (!res.ok) {
            const msg = data?.error?.message || data?.detail || `HTTP ${res.status}`;
            console.error('[智慧就醫小幫手] API 錯誤', { url: url.replace(/key=[^&]+/, 'key=***'), status: res.status, message: msg, detail: data });
            const err = new Error(`HTTP ${res.status}：${msg}`);
            err.status = res.status;
            err.hint = describeApiError(res.status, msg);
            throw err;
        }
        return data;
    }

    // 將已保存的對話轉成 Gemini 多輪格式（合併連續同角色，確保以 user 開頭、交替出現）
    function buildContents(messages, finalPrompt) {
        const turns = [];
        (messages || []).filter(m => !m.welcome).forEach(m => {
            const role = m.role === 'user' ? 'user' : 'model';
            if (turns.length && turns[turns.length - 1].role === role) turns[turns.length - 1].parts[0].text += `\n${m.text}`;
            else turns.push({ role, parts: [{ text: String(m.text || '') }] });
        });
        while (turns.length && turns[0].role !== 'user') turns.shift();
        if (turns.length && turns[turns.length - 1].role === 'user') turns[turns.length - 1].parts[0].text += `\n${finalPrompt}`;
        else turns.push({ role: 'user', parts: [{ text: finalPrompt }] });
        return turns;
    }

    async function fetchGemini(text, selected, priorMessages = null) {
        const followUp = Array.isArray(priorMessages) && priorMessages.filter(m => !m.welcome).length > 0;
        const systemInstruction = '你是親切、易懂的台灣醫療衛教與分診助手。請用正體中文回答，嚴禁使用星號（如 **），並依【建議就診科別】、【建議醫療層級】、【看診前準備 CheckList】、【看診溝通小抄】四段輸出。不得宣稱完成診斷。';
        const allergyRule = ' 若病人提供過敏或病史檔案：1) 明確避免建議病人過敏的藥物類別（例如對止痛退燒藥 NSAIDs 或阿斯匹靈過敏者，不要建議該類藥物，改提醒依醫師指示選擇其他退燒止痛方式）；2) 評估症狀時一併考慮過敏相關可能（例如打噴嚏、流鼻水、起疹、搔癢可能與過敏原有關）；3) 提醒病人看診或領藥時主動告知醫師與藥師這些過敏紀錄。';
        const followUpRule = ' 這是同一筆諮詢的延續追問：請根據前面的完整對話記得這次生病的經過，直接回答病人的追問，不需要每次都重複完整四段格式，但仍用正體中文、親切易懂，必要時指出何時應就醫。';
        const allergyText = allergySummaryText();
        const fullSystem = systemInstruction + (allergyText ? ` 病人過敏與病史檔案：${allergyText}。${allergyRule}` : '') + (followUp ? followUpRule : '');
        const prompt = buildPrompt(text, selected);
        const profile = { age: $('age')?.value || '', gender: genderSelect?.value || '', temp: tempInput?.value || '', severity: severityInput?.value || '', symptoms: selected };

        if (backendUrl) {
            const data = await postJson(backendUrl, { message: prompt, text, profile, systemInstruction: fullSystem, history: followUp ? priorMessages.filter(m => !m.welcome).map(m => ({ role: m.role, text: m.text })) : [], allergies: allergyProfile, followUp });
            const answer = extractGeminiText(data);
            if (!answer) throw Object.assign(new Error('後端未回傳內容'), { hint: '後端有回應，但找不到 reply 欄位或 Gemini 回答內容。' });
            return answer;
        }

        const payload = {
            systemInstruction: { parts: [{ text: fullSystem }] },
            contents: followUp ? buildContents(priorMessages, prompt) : [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 2048 }
        };
        const models = [getSelectedModel(), GEMINI_MODEL, ...GEMINI_MODEL_FALLBACKS].filter((m, i, arr) => m && arr.indexOf(m) === i);
        const requestKey = getActiveApiKey();
        let lastErr;
        for (const model of models) {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(requestKey)}`;
            try {
                const data = await postJson(url, payload);
                const answer = extractGeminiText(data);
                if (!answer) {
                    const reason = data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || '未知原因';
                    throw Object.assign(new Error(`API 未產生回答（${reason}）`), { hint: `Gemini 沒有回傳文字（${reason}），可能是內容被安全設定過濾或輸出長度不足。` });
                }
                return answer;
            } catch (err) {
                lastErr = err;
                if (err.status !== 404) throw err;
                console.warn(`[智慧就醫小幫手] 模型 ${model} 無法使用（404），改試下一個模型`);
            }
        }
        throw lastErr;
    }


    // ===== 諮詢流程：建立 / 存檔 / 結束 / 新諮詢 / 繼續追問 =====
    const WELCOME_TEXT = '您好！我是您的健康小助手。請先在左側填寫體溫、點選不舒服的地方，再用平常說話的方式告訴我症狀與持續時間。';

    function recordCaseMessage(role, text, title) {
        const c = getCurrentCase();
        if (!c) return;
        c.messages.push({ role, text: String(text ?? ''), title: title || undefined, time: Date.now() });
        c.updatedAt = Date.now();
    }

    function ensureCurrentCase(text, selected) {
        let c = getCurrentCase();
        if (c) return c;
        const now = Date.now();
        c = { id: `c${now}${Math.random().toString(36).slice(2, 6)}`, title: consultTitle(text, selected), createdAt: now, updatedAt: now,
              status: 'active', department: '', deptKey: null, vitals: currentVitals(), symptoms: [...selected], messages: [] };
        consultations.unshift(c);
        consultations = consultations.slice(0, 100);
        currentCaseId = c.id;
        return c;
    }

    function finishCaseTurn(result, selected, text, isFollowUp) {
        const c = getCurrentCase();
        if (!c) return;
        if (!isFollowUp || !c.department) { c.department = result.dept; c.deptKey = result.deptKey; }
        if (!isFollowUp) {
            c.vitals = currentVitals();
            c.symptoms = [...selected];
            if (!c.title || c.title === '症狀諮詢') c.title = consultTitle(text, selected);
        }
        c.status = 'active';
        c.updatedAt = Date.now();
        saveConsultations();
        renderHistory();
        updateConsultUI();
        if (!isFollowUp) showToast('本次分析已自動存入「歷史諮詢」。分析完成後可按「✓ 結束本次諮詢」；想追問可直接繼續輸入。', 'info', 4500);
    }

    function setComposerLocked(locked) {
        if (chatInput) {
            chatInput.disabled = locked;
            chatInput.placeholder = locked ? '本次諮詢已結束。請開始新諮詢，或從「歷史諮詢」繼續追問。' : '前天晚上開始發燒到 38.2 度，有咳嗽和流鼻水，頭有點脹痛，感覺很累...';
        }
        if (sendBtn && !analyzing) {
            sendBtn.disabled = locked;
            sendBtn.classList.toggle('is-locked', locked);
        }
    }

    function updateConsultUI() {
        const c = getCurrentCase();
        const closed = !!c && c.status === 'closed';
        const hasAiReply = !!c && c.messages.some(m => m.role === 'ai');
        const contextHasEnd = !!(c && c.resumed && !closed);
        $('end-consult-btn')?.classList.toggle('hidden', !(c && !closed && hasAiReply) || contextHasEnd);
        $('consult-ended-banner')?.classList.toggle('hidden', !closed);
        const bar = $('consult-context-bar');
        if (bar) {
            if (c && c.resumed && !closed) {
                bar.innerHTML = `<span>正在延續諮詢：<strong>${escapeHtml(c.title)}</strong>（${escapeHtml(formatFriendlyTime(new Date(c.createdAt), true))}）</span><button type="button" class="consult-btn consult-end" data-end-consult>✓ 結束本次諮詢</button>`;
                bar.classList.remove('hidden');
            } else if (c && !closed && c.messages.length) {
                bar.innerHTML = `<span>目前諮詢：<strong>${escapeHtml(c.title)}</strong>（進行中，內容會自動存檔）</span>`;
                bar.classList.remove('hidden');
            } else {
                bar.classList.add('hidden');
            }
        }
        setComposerLocked(closed);
    }

    function endConsultation() {
        const c = getCurrentCase();
        if (!c) return;
        c.status = 'closed';
        c.updatedAt = Date.now();
        c.resumed = false;
        saveConsultations();
        renderHistory();
        updateConsultUI();
        showToast('本次諮詢已結束並存檔至歷史紀錄。');
    }

    function showWelcome() {
        if (!chatMessages) return;
        chatMessages.innerHTML = '';
        appendAiMessage('智慧醫療小幫手（已連線）', WELCOME_TEXT);
    }

    function startNewConsultation(notify = true) {
        const prev = getCurrentCase();
        if (prev && prev.status === 'active' && prev.messages.some(m => m.role === 'ai')) {
            prev.status = 'closed'; // 開始新諮詢時，上一筆進行中的諮詢自動存檔為已結束
        }
        currentCaseId = null;
        saveConsultations();
        showWelcome();
        updateConsultUI();
        renderHistory();
        if (notify) showToast('已開始新的諮詢。請在左側填寫這次的症狀。', 'info');
    }

    function renderCaseMessages(c) {
        if (!chatMessages) return;
        chatMessages.innerHTML = '';
        if (!c.messages.length) appendAiMessage('智慧醫療小幫手（已連線）', '這筆舊紀錄沒有保存對話內容，您可以直接輸入想追問的問題。');
        c.messages.forEach(m => {
            if (m.role === 'user') appendUserMessage(m.text);
            else appendAiMessage(m.title || '智慧醫療小幫手（分析結果）', m.text);
        });
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function resumeConsultation(id) {
        const c = consultations.find(x => x.id === id);
        if (!c) return;
        const prev = getCurrentCase();
        if (prev && prev.id !== id && prev.status === 'active' && prev.messages.some(m => m.role === 'ai')) prev.status = 'closed';
        currentCaseId = c.id;
        c.status = 'active';
        c.resumed = true;
        renderCaseMessages(c);
        // 還原症狀與就醫建議卡
        document.querySelectorAll('#symptom-tags .chip-btn').forEach(tag => tag.classList.remove('active')); document.querySelectorAll('#symptom-tags .chip-btn').forEach(tag => tag.setAttribute('aria-pressed', 'false'));
        (c.symptoms || []).forEach(name => {
            document.querySelectorAll('#symptom-tags .chip-btn').forEach(tag => { if (tag.dataset.symptom === name) { tag.classList.add('active'); tag.setAttribute('aria-pressed', 'true'); } });
        });
        if (c.vitals) {
            if (c.vitals.temp && tempInput) tempInput.value = c.vitals.temp;
            if (c.vitals.severity && severityInput) severityInput.value = c.vitals.severity;
        }
        const firstUser = c.messages.find(m => m.role === 'user');
        const result = triage(`${(c.symptoms || []).join(' ')} ${firstUser ? firstUser.text : c.title}`);
        if (c.department) { result.dept = c.department; if (c.deptKey) result.deptKey = c.deptKey; }
        currentDept = result.dept;
        updateTipCard(result, (c.symptoms || []).join('、') || c.title);
        updateEducation(result);
        renderClinics(result);
        saveConsultations();
        renderHistory();
        updateConsultUI();
        closeConsultHistory();
        switchTab('symptom-tab');
        showToast(`已載回諮詢「${c.title}」的完整對話，可以直接繼續追問。`);
        chatInput?.focus();
    }

    function demoFollowUp(text, result, prior) {
        const c = getCurrentCase();
        const userTurns = (prior || []).filter(m => m.role === 'user').map(m => m.text).join(' ');
        const dept = c?.department || result.dept;
        return `【延續諮詢】${c ? c.title : '本次諮詢'}
我記得這次諮詢您先前描述的狀況：${userTurns.slice(0, 80) || '（先前症狀）'}。
針對您的追問「${text.slice(0, 60)}」：建議持續觀察症狀變化並記錄體溫；若症狀加重、持續高燒或出現呼吸困難等警訊，請儘快就醫（先前建議科別：${dept}）。若有服用藥物的疑問，請詢問醫師或藥師。${allergyNoteLine()}
※ 本回覆僅供衛教參考，不能取代醫師診斷。`;
    }

    $('end-consult-btn')?.addEventListener('click', endConsultation);
    document.addEventListener('click', e => {
        if (e.target.closest('[data-end-consult]')) endConsultation();
        if (e.target.closest('[data-new-consult]')) startNewConsultation();
    });

    let analyzing = false;
    async function handleAnalyze() {
        if (analyzing || sendBtn?.disabled) return;
        const existing = getCurrentCase();
        if (existing && existing.status === 'closed') {
            showToast('本次諮詢已結束。請點「＋ 開始新諮詢」，或從「歷史諮詢」繼續追問。', 'info');
            return;
        }
        const selected = getSelectedSymptoms();
        const raw = (chatInput?.value.trim() || '').slice(0, 500);
        if (!raw && !selected.length) {
            showToast('請先點選症狀，或在右下方輸入您的不舒服。', 'error');
            chatInput?.focus();
            return;
        }
        const text = raw || `已勾選症狀：${selected.join('、')}`;
        const result = triage(raw);

        const prior = existing ? existing.messages.slice() : null;
        const isFollowUp = !!(prior && prior.filter(m => !m.welcome).length);
        ensureCurrentCase(text, selected);
        recordingCase = true;
        appendUserMessage(text);
        recordingCase = false;
        if (chatInput) chatInput.value = '';
        updateCharCount();
        if (result.emergency) openEmergency(sendBtn);

        const loading = appendAiMessage('智慧醫療小幫手', '正在為您整理症狀與就醫建議...');
        loading?.classList.add('loading-msg');
        analyzing = true;
        if (sendBtn) {
            sendBtn.disabled = true;
            sendBtn.classList.add('is-loading');
            sendBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> AI 分析中，請稍候…';
            sendBtn.setAttribute('aria-busy', 'true');
        }
        try {
            let reply;
            if (getActiveApiKey() || backendUrl) reply = await fetchGemini(text, selected, isFollowUp ? prior : null);
            else {
                await new Promise(r => setTimeout(r, 700)); // 示範模式也呈現分析中的狀態
                reply = `${isFollowUp ? demoFollowUp(raw, result, prior) : fallbackReply(raw, result)}\n💡 目前是示範模式。點右上角「🔑 設定 API Key」輸入 Gemini API Key，即可取得 Gemini 的即時回覆。`;
            }
            loading?.remove();
            recordingCase = true;
            appendAiMessage(isFollowUp ? '智慧醫療小幫手（追問回覆）' : '智慧醫療小幫手（分析結果）', reply);
            recordingCase = false;
            currentDept = result.dept;
            updateTipCard(result, selected.join('、') || raw);
            updateEducation(result);
            finishCaseTurn(result, selected, text, isFollowUp);
            renderClinics(result);
        } catch (err) {
            loading?.remove();
            console.error('[智慧就醫小幫手] AI 連線失敗：', err);
            const hint = err.hint || err.message;
            appendAiMessage('智慧醫療小幫手（備用建議）', `AI 連線失敗：${hint}\n（詳細錯誤：${err.message}）\n以下先提供內建參考建議：\n${fallbackReply(raw, result)}`);
            showToast(`AI 連線失敗：${hint}`, 'error', 6000);
            setApiBadge(backendUrl ? '後端 AI 連線失敗' : 'Gemini 連線失敗', 'disconnected');
        } finally {
            recordingCase = false;
            analyzing = false;
            if (sendBtn) {
                sendBtn.disabled = false;
                sendBtn.classList.remove('is-loading');
                sendBtn.innerHTML = SEND_LABEL;
                sendBtn.removeAttribute('aria-busy');
            }
        }
    }

    sendBtn?.addEventListener('click', handleAnalyze);
    chatInput?.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleAnalyze();
        }
    });

    // ---------- 8. 附近診所（定位 + OpenStreetMap 真實院所，顯示最近 5 間） ----------
    // 內建範例院所（尚未定位或無法取得真實資料時顯示）
    const clinics = [
        { name: '市立安康診所', dept: '耳鼻喉科 / 一般家醫科', specs: ['ent', 'general'], phone: '(02) 2345-6789', lat: 25.0631, lng: 121.4870, addr: '新北市三重區重新路段' },
        { name: '宏仁耳鼻喉科診所', dept: '耳鼻喉科', specs: ['ent'], phone: '(02) 2987-6543', lat: 25.0685, lng: 121.4965, addr: '新北市三重區正義北路' },
        { name: '健安腸胃科診所', dept: '腸胃肝膽科', specs: ['gi'], phone: '(02) 2288-1234', lat: 25.0602, lng: 121.4940, addr: '新北市三重區三和路' },
        { name: '新北市立聯合醫院 (三重院區)', dept: '急診科 / 綜合醫院', specs: ['emergency', 'general', 'ent', 'gi', 'ortho', 'peds'], phone: '(02) 2982-9111', lat: 25.0553, lng: 121.4842, addr: '新北市三重區新北大道一段' },
        { name: '善美骨科專科診所', dept: '骨科 / 復健科', specs: ['ortho'], phone: '(02) 8981-1122', lat: 25.0640, lng: 121.4990, addr: '新北市三重區中正北路' },
        { name: '三重兒科診所', dept: '小兒科', specs: ['peds'], phone: '(02) 2971-5566', lat: 25.0618, lng: 121.4905, addr: '新北市三重區重新路四段' },
        { name: '仁心家庭醫學科診所', dept: '一般內科 / 家醫科', specs: ['general'], phone: '(02) 2976-3322', lat: 25.0590, lng: 121.4862, addr: '新北市三重區自強路' }
    ];
    let userPos = null;
    let lastResult = null;
    let realClinics = null;          // 定位後從 OpenStreetMap 取得的真實院所
    let realRadius = 0;
    let nearbyCache = null;          // { key, time, list, radius }
    let locating = false;

    const SPEC_LABELS = {
        ent: '耳鼻喉科', general: '一般內科 / 家醫科', gi: '腸胃肝膽科', ortho: '骨科 / 復健科',
        emergency: '急診科 / 綜合醫院', peds: '小兒科', derm: '皮膚科', eye: '眼科', dental: '牙科',
        tcm: '中醫', obgyn: '婦產科', psych: '身心科', other: '其他診所'
    };
    const SPEC_SEARCH = {
        ent: '耳鼻喉科', general: '家醫科 內科', gi: '腸胃科', ortho: '骨科 復健科', emergency: '醫院 急診',
        peds: '小兒科', derm: '皮膚科', eye: '眼科', other: ''
    };

    function haversine(a, b) {
        const R = 6371, toRad = x => x * Math.PI / 180;
        const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(h));
    }
    function fmtDist(km) { return km < 1 ? `${Math.round(km * 1000)} 公尺` : `${km.toFixed(1)} 公里`; }

    // 依 OSM 標籤 + 名稱關鍵字判斷科別
    function inferSpecs(name, tags) {
        const specs = new Set();
        const sp = `${tags['healthcare:speciality'] || ''} ${tags['healthcare'] || ''}`.toLowerCase();
        const n = name || '';
        const add = (cond, key) => { if (cond) specs.add(key); };
        add(/otolaryngology|ear_nose_throat|ent\b/.test(sp) || /耳鼻喉/.test(n), 'ent');
        add(/general|internal|family/.test(sp) || /家醫|家庭醫學|內科|聯合診所|綜合診所|衛生所|健康服務中心/.test(n), 'general');
        add(/gastro|hepato|digest/.test(sp) || /腸胃|胃腸|肝膽|消化|好心肝/.test(n), 'gi');
        add(/orthop|physio|rehab/.test(sp) || /骨科|復健|運動醫學|傷科|骨外科/.test(n), 'ortho');
        add(tags.amenity === 'hospital' || /醫院|醫療中心|急診|醫學中心/.test(n), 'emergency');
        add(/paediatr|pediatr/.test(sp) || /小兒|兒科|兒童/.test(n), 'peds');
        add(/dermat/.test(sp) || /皮膚|戰痘/.test(n), 'derm');
        add(/ophthalm/.test(sp) || /眼科/.test(n), 'eye');
        add(/dent/.test(sp) || /牙醫|齒科/.test(n), 'dental');
        add(/traditional_chinese|acupuncture/.test(sp) || /中醫|國術|青草/.test(n), 'tcm');
        add(/gynaec|gynec|obstet|fertility/.test(sp) || /婦產|婦幼|產科/.test(n), 'obgyn');
        add(/psych|psychotherap/.test(sp) || /身心|精神|心理/.test(n), 'psych');
        if (!specs.size) specs.add('general_like');
        return [...specs];
    }
    function specText(specs) {
        const known = specs.filter(k => SPEC_LABELS[k]).map(k => SPEC_LABELS[k]);
        return known.length ? known.join(' / ') : '一般科 / 綜合診所';
    }

    function isExcludedPlace(name, tags) {
        if (/動物|獸醫/.test(name) || tags.amenity === 'veterinary' || /veterinary/.test(tags.healthcare || '')) return true;
        if (/心理諮商|心理治療|諮商/.test(name)) return true;
        if (/衛生保健組|護理之家$/.test(name)) return true;
        if (/藥行|蔘藥|放射所|檢驗所/.test(name)) return true;
        if (/中醫|國術|蔘/.test(name) || /traditional_chinese|acupuncture/.test(`${tags['healthcare:speciality'] || ''} ${tags.healthcare || ''}`)) return true;
        if (/牙醫|齒科/.test(name) || /dent/.test(`${tags['healthcare:speciality'] || ''} ${tags.healthcare || ''}`)) return true;
        return false;
    }

    function osmAddress(t) {
        if (t['addr:full']) return t['addr:full'];
        const parts = [t['addr:city'], t['addr:district'], t['addr:street'], t['addr:housenumber'] ? `${t['addr:housenumber']}號` : ''].filter(Boolean);
        return parts.join('');
    }

    const OVERPASS_ENDPOINTS = [
        'https://overpass-api.de/api/interpreter',
        'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
        'https://overpass.kumi.systems/api/interpreter',
        'https://overpass.private.coffee/api/interpreter'
    ];

    function overpassQuery(lat, lng, radius) {
        const f = `(around:${radius},${lat},${lng})`;
        return `[out:json][timeout:25];(nwr["amenity"~"^(clinic|hospital|doctors)$"]${f};nwr["healthcare"~"^(clinic|hospital|doctor|centre)$"]${f};);out center tags;`;
    }

    async function fetchOverpass(lat, lng, radius) {
        let lastErr = null;
        for (const ep of OVERPASS_ENDPOINTS) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 30000);
            try {
                // 用 POST 送出查詢：部分鏡像站對 GET 會回 504
                const res = await fetch(ep, { method: 'POST', body: new URLSearchParams({ data: overpassQuery(lat, lng, radius) }), signal: ctrl.signal });
                const txt = await res.text();
                if (!res.ok || !txt.trim().startsWith('{')) throw new Error(`HTTP ${res.status}`);
                const data = JSON.parse(txt);
                if (!Array.isArray(data.elements)) throw new Error('格式不符');
                return data.elements;
            } catch (e) {
                lastErr = e;
                console.warn(`[智慧就醫小幫手] 地圖資料來源 ${ep} 無法使用：`, e.message);
            } finally {
                clearTimeout(timer);
            }
        }
        throw lastErr || new Error('無法取得地圖資料');
    }

    function elementsToClinics(elements, pos) {
        const list = [];
        elements.forEach(e => {
            const t = e.tags || {};
            const name = (t['name:zh'] || t.name || '').trim();
            if (!name || isExcludedPlace(name, t)) return;
            const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
            const specs = inferSpecs(name, t);
            list.push({
                name, lat, lng, specs, dept: specText(specs),
                phone: t.phone || t['contact:phone'] || '',
                addr: osmAddress(t),
                hours: t.opening_hours || '',
                km: haversine(pos, { lat, lng }),
                real: true
            });
        });
        list.sort((a, b) => a.km - b.km);
        // 去重：同名，或名稱相近且距離 80 公尺內
        const out = [];
        list.forEach(c => {
            const dup = out.some(o => o.name === c.name || (haversine(o, c) < 0.08 && (o.name.includes(c.name) || c.name.includes(o.name))));
            if (!dup) out.push(c);
        });
        return out;
    }

    async function loadNearbyReal(pos) {
        const key = `${pos.lat.toFixed(4)},${pos.lng.toFixed(4)}`;
        if (nearbyCache && nearbyCache.key === key && Date.now() - nearbyCache.time < 5 * 60000) return nearbyCache;
        let radius = 2500;
        let list = elementsToClinics(await fetchOverpass(pos.lat, pos.lng, radius), pos);
        if (list.length < 5) {
            radius = 6000;
            list = elementsToClinics(await fetchOverpass(pos.lat, pos.lng, radius), pos);
        }
        nearbyCache = { key, time: Date.now(), list, radius };
        return nearbyCache;
    }

    function initClinicFilters() {
        const sSel = $('clinic-specialty-filter');
        if (sSel) [
            ['recommended', '★ 僅顯示推薦科別'], ['general', '一般內科 / 家醫科'], ['ent', '耳鼻喉科'],
            ['gi', '腸胃肝膽科'], ['ortho', '骨科 / 復健科'], ['emergency', '急診科 / 綜合醫院'],
            ['peds', '小兒科'], ['other', '其他診所']
        ].forEach(([v, t]) => sSel.add(new Option(t, v)));
        sSel?.addEventListener('change', () => renderClinics(lastResult));
    }

    // 是否符合第一頁建議科別
    function matchesRecommendation(c, r) {
        if (!r) return false;
        const k = r.deptKey;
        if (k === 'emergency') return c.specs.includes('emergency');
        if (k === 'ent') return c.specs.includes('ent') || c.specs.includes('general') || c.specs.includes('general_like');
        if (k === 'general') return c.specs.includes('general') || c.specs.includes('general_like') || c.specs.includes('emergency');
        return c.specs.includes(k);
    }
    function matchesFilter(c, f, r) {
        if (f === 'all') return true;
        if (f === 'recommended') return r ? matchesRecommendation(c, r) : true;
        if (f === 'general') return c.specs.includes('general') || c.specs.includes('general_like');
        if (f === 'other') return !c.specs.some(k => ['ent', 'general', 'general_like', 'gi', 'ortho', 'emergency', 'peds'].includes(k));
        return c.specs.includes(f);
    }
    function filterLabel(f, r) {
        if (f === 'all') return '';
        if (f === 'recommended') return r ? `推薦科別（${r.dept.replace(/（.*$/, '')}）` : '推薦科別';
        return SPEC_LABELS[f] || f;
    }
    function gmapsSearchUrl(f, r) {
        let term = '附近診所';
        if (f === 'recommended') term = r ? `附近 ${SPEC_SEARCH[r.deptKey] || '診所'}` : '附近診所';
        else if (f !== 'all') term = f === 'emergency' ? '附近 醫院 急診' : f === 'other' ? '附近 診所' : `附近 ${SPEC_SEARCH[f] || SPEC_LABELS[f] || ''} 診所`;
        return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(term)}`;
    }
    function updateGmapsButton(f, r) {
        const a = $('gmaps-nearby-clinic');
        if (!a) return;
        a.href = gmapsSearchUrl(f, r);
        const label = filterLabel(f, r);
        a.textContent = label ? `🗺️ 在 Google 地圖搜尋附近${label.replace(/（.*$/, '')}` : '🗺️ 在 Google 地圖搜尋附近診所';
    }

    function renderClinics(result) {
        const el = $('clinic-list');
        if (!el) return;
        if (result) lastResult = result;
        const r = lastResult;
        const sFilter = $('clinic-specialty-filter')?.value || 'all';
        updateGmapsButton(sFilter, r);
        const banner = $('clinic-summary');
        const usingReal = Array.isArray(realClinics);
        const source = usingReal ? realClinics : clinics;

        let pool = source.filter(c => matchesFilter(c, sFilter, r));
        pool = pool.map(c => ({ ...c, km: userPos ? haversine(userPos, c) : (c.km ?? null), match: matchesRecommendation(c, r) }));
        if (userPos) pool.sort((a, b) => a.km - b.km);
        else pool.sort((a, b) => (a.match === b.match ? 0 : a.match ? -1 : 1));
        const total = pool.length;
        const list = pool.slice(0, 5);

        // 推薦標註：最近的一間符合建議科別者為「最推薦」
        let bestIdx = -1;
        if (r) {
            if (r.deptKey === 'ent') bestIdx = list.findIndex(c => c.specs.includes('ent'));
            if (bestIdx < 0) bestIdx = list.findIndex(c => c.match);
        }

        if (banner) {
            if (!usingReal && !r) { banner.classList.add('hidden'); }
            else {
                const matchCount = list.filter(c => c.match).length;
                let msg = '';
                if (usingReal) {
                    msg = `已定位：為您找到附近最近的 ${list.length} 間醫療院所`;
                    if (sFilter !== 'all') msg += `（科別：${filterLabel(sFilter, r)}，共符合 ${total} 間）`;
                    else msg += `（搜尋範圍 ${realRadius / 1000} 公里內共 ${source.length} 間）`;
                } else {
                    msg = `目前顯示範例院所 ${list.length} 間`;
                }
                if (r) msg += matchCount ? `，其中 ${matchCount} 間符合建議科別（${r.dept}）並已標註推薦。` : `，但其中沒有符合建議科別（${r.dept}）的院所，可改選「★ 僅顯示推薦科別」或用 Google 地圖搜尋。`;
                else msg += '。先在第一頁完成症狀分析，就會依建議科別標註推薦。';
                if (!list.length) msg = `${usingReal ? `附近 ${realRadius / 1000} 公里內` : '範例院所中'}沒有符合「${filterLabel(sFilter, r) || '診所'}」的院所，可改選其他科別或用 Google 地圖搜尋。`;
                banner.textContent = msg;
                banner.classList.remove('hidden');
            }
        }

        if (!list.length) {
            const label = filterLabel(sFilter, r) || '診所';
            const extra = sFilter === 'recommended' && !r ? '' : '';
            el.innerHTML = `<div class="empty-note">${usingReal ? `附近 ${realRadius / 1000} 公里內` : '範例院所中'}沒有「${escapeHtml(label)}」的院所${extra}。<br><a class="tool-btn tool-btn-map map-link" style="margin-top:8px" target="_blank" rel="noopener" href="${gmapsSearchUrl(sFilter, r)}">🗺️ 在 Google 地圖搜尋附近 ${escapeHtml(label.replace(/（.*$/, ''))}</a></div>`;
            return;
        }

        const countNote = `<div class="clinic-count-note">顯示最近 ${list.length} 間${total > list.length ? `（共找到 ${total} 間）` : `（共 ${total} 間）`}</div>`;
        el.innerHTML = countNote + list.map((c, i) => {
            const dest = c.real ? `${c.lat},${c.lng}` : `${c.name} ${c.addr}`;
            const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
            const dist = c.km != null ? `距離約 ${fmtDist(c.km)}` : '範例院所（三重區）';
            let badge = '';
            if (c.match) {
                if (r?.deptKey === 'emergency') badge = i === bestIdx ? '★ 急診推薦' : '★ 急診推薦';
                else badge = i === bestIdx ? '★ 最推薦 · 符合建議科別' : '★ 推薦（符合建議科別）';
            }
            const meta = [c.dept, c.phone, dist, c.addr].filter(Boolean).map(escapeHtml).join('｜');
            return `
                <div class="clinic-item${c.match ? ' recommended' : ''}">
                    <div class="clinic-info">
                        <div class="clinic-name">${escapeHtml(c.name)}${badge ? ` <span class="rec-tag${i === bestIdx ? ' best' : ''}">${badge}</span>` : ''}</div>
                        <div class="clinic-meta">${meta}</div>
                    </div>
                    <a href="${url}" target="_blank" rel="noopener noreferrer" class="nav-link-btn">🗺️ 導航</a>
                </div>`;
        }).join('');
    }

    function geoFailMessage(err) {
        const isFile = location.protocol === 'file:';
        let why = '無法取得定位';
        if (err && err.code === 1) why = '您未允許位置權限';
        else if (err && err.code === 2) why = '目前無法判斷您的位置';
        else if (err && err.code === 3) why = '定位逾時';
        return `${why}，先顯示內建範例院所。${isFile ? '直接以 file:// 開啟本機檔案時，部分瀏覽器會限制定位；放到 GitHub Pages（https://）後即可正常定位。' : '請確認瀏覽器已允許這個網站使用位置。'}也可以直接按「在 Google 地圖搜尋附近診所」。`;
    }

    async function locateAndSearch(auto = false) {
        const status = $('location-status');
        const btn = $('get-location-btn');
        if (locating) return;
        if (!navigator.geolocation) {
            if (status) status.textContent = '此瀏覽器不支援定位，先顯示內建範例院所；可改用「在 Google 地圖搜尋附近診所」。';
            return;
        }
        locating = true;
        if (btn) btn.disabled = true;
        if (status) status.textContent = '正在取得您的位置…';
        navigator.geolocation.getCurrentPosition(async pos => {
            userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            if (status) status.textContent = '定位成功，正在搜尋附近的醫療院所…';
            try {
                const data = await loadNearbyReal(userPos);
                realClinics = data.list;
                realRadius = data.radius;
                if (status) status.textContent = realClinics.length
                    ? `定位成功：已從 OpenStreetMap 取得附近 ${realRadius / 1000} 公里內 ${realClinics.length} 間醫療院所，顯示其中最近的 5 間。資料來源：© OpenStreetMap 貢獻者。`
                    : '定位成功，但附近沒有找到地圖資料中的醫療院所，先顯示範例院所；可改用「在 Google 地圖搜尋附近診所」。';
                if (!realClinics.length) realClinics = null;
                renderClinics(lastResult);
                if (!auto) showToast(realClinics ? '已找出附近最近的醫療院所。' : '附近沒有找到院所資料。', 'info');
            } catch (e) {
                realClinics = null;
                if (status) status.textContent = '定位成功，但目前無法連線到地圖資料服務（OpenStreetMap），先顯示內建範例院所並依距離排序；稍後可再按一次，或改用「在 Google 地圖搜尋附近診所」。';
                renderClinics(lastResult);
                showToast('地圖資料服務暫時無法連線，先顯示範例院所。', 'error');
            } finally {
                locating = false;
                if (btn) btn.disabled = false;
            }
        }, err => {
            locating = false;
            if (btn) btn.disabled = false;
            if (status) status.textContent = geoFailMessage(err);
            if (!auto) showToast('無法取得定位，先顯示範例院所。', 'info');
            renderClinics(lastResult);
        }, { timeout: 10000, maximumAge: 60000, enableHighAccuracy: false });
    }

    $('get-location-btn')?.addEventListener('click', () => locateAndSearch(false));
    // 從第一頁「查看附近推薦診所」過來時，若先前已允許定位，就自動搜尋最近 5 間
    $('jump-clinic-btn')?.addEventListener('click', async () => {
        if (realClinics) return;
        try {
            const p = await navigator.permissions?.query({ name: 'geolocation' });
            if (p && p.state === 'granted') locateAndSearch(true);
        } catch { /* 瀏覽器不支援 permissions API 時略過 */ }
    });


    // ---------- 前端 Gemini API Key 設定彈窗 ----------
    const apiKeyModal = $('api-key-modal');
    let apiKeyOpener = null;
    function setApiFeedback(msg, kind = 'info') {
        const el = $('api-key-feedback');
        if (!el) return;
        el.textContent = msg || '';
        el.className = `api-key-feedback ${kind}`;
        el.classList.toggle('hidden', !msg);
    }
    function openApiKeyModal() {
        if (!apiKeyModal) return;
        apiKeyOpener = document.activeElement;
        const input = $('api-key-input');
        if (input) { input.value = readStore(API_KEY_STORE) || String(GEMINI_API_KEY || '').trim(); input.type = 'password'; }
        const tg = $('api-key-toggle-btn');
        if (tg) { tg.textContent = '顯示'; tg.setAttribute('aria-pressed', 'false'); }
        const sel = $('api-model-select');
        if (sel) sel.value = getSelectedModel();
        if (backendUrl) setApiFeedback('目前已設定後端網址（BACKEND_API_URL），分析時會優先使用後端，前端金鑰不會被使用。', 'info');
        else setApiFeedback('', 'info');
        apiKeyModal.classList.remove('hidden');
        input?.focus();
    }
    function closeApiKeyModal() {
        if (!apiKeyModal || apiKeyModal.classList.contains('hidden')) return;
        apiKeyModal.classList.add('hidden');
        const input = $('api-key-input');
        if (input) input.type = 'password';
        if (apiKeyOpener && typeof apiKeyOpener.focus === 'function') apiKeyOpener.focus();
    }
    apiStatusBadge?.addEventListener('click', openApiKeyModal);
    $('api-key-close-btn')?.addEventListener('click', closeApiKeyModal);
    apiKeyModal?.addEventListener('click', e => { if (e.target === apiKeyModal) closeApiKeyModal(); });
    $('api-key-toggle-btn')?.addEventListener('click', () => {
        const input = $('api-key-input');
        const tg = $('api-key-toggle-btn');
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        if (tg) { tg.textContent = show ? '隱藏' : '顯示'; tg.setAttribute('aria-pressed', String(show)); }
    });
    function saveModelChoice() {
        const sel = $('api-model-select');
        if (!sel) return;
        try { localStorage.setItem(API_MODEL_STORE, sel.value); } catch { /* 無法寫入時略過 */ }
    }
    $('api-model-select')?.addEventListener('change', saveModelChoice);
    $('api-key-save-btn')?.addEventListener('click', () => {
        const key = ($('api-key-input')?.value || '').trim();
        if (!key) { setApiFeedback('請先貼上 Gemini API Key，或按「清除金鑰」回到示範模式。', 'err'); return; }
        try { localStorage.setItem(API_KEY_STORE, key); } catch {
            setApiFeedback('瀏覽器不允許儲存資料（可能是無痕模式限制），無法保存金鑰。', 'err');
            return;
        }
        saveModelChoice();
        refreshApiBadge();
        closeApiKeyModal();
        showToast('已儲存 Gemini API Key，之後的分析會使用 Gemini AI。');
    });
    $('api-key-clear-btn')?.addEventListener('click', () => {
        try { localStorage.removeItem(API_KEY_STORE); } catch { /* ignore */ }
        if ($('api-key-input')) $('api-key-input').value = '';
        refreshApiBadge();
        setApiFeedback(String(GEMINI_API_KEY || '').trim() ? '已清除前端儲存的金鑰；但 script.js 內仍有預設 GEMINI_API_KEY，會繼續使用該金鑰。' : '已清除金鑰，目前為示範模式。', 'info');
        showToast('已清除 Gemini API Key。', 'info');
    });
    $('api-key-test-btn')?.addEventListener('click', async () => {
        const btn = $('api-key-test-btn');
        const key = ($('api-key-input')?.value || '').trim();
        if (backendUrl) {
            setApiFeedback('正在測試後端連線…', 'info');
        } else if (!key) {
            setApiFeedback('請先貼上 Gemini API Key 再測試連線。', 'err');
            return;
        }
        if (btn) btn.disabled = true;
        setApiFeedback('正在測試連線…', 'info');
        try {
            if (backendUrl) {
                const data = await postJson(backendUrl, { message: '連線測試', text: '連線測試', profile: {}, systemInstruction: '請只回覆 OK' });
                setApiFeedback(extractGeminiText(data) ? '✓ 後端連線成功！' : '後端有回應，但沒有回傳內容，請確認後端格式。', extractGeminiText(data) ? 'ok' : 'err');
            } else {
                const model = $('api-model-select')?.value || getSelectedModel();
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
                const data = await postJson(url, { contents: [{ role: 'user', parts: [{ text: '請只回覆 OK' }] }], generationConfig: { maxOutputTokens: 20 } });
                const txt = extractGeminiText(data);
                setApiFeedback(txt ? `✓ 連線成功！Gemini（${model}）已正常回應。按「儲存金鑰」即可開始使用。` : `Gemini 有回應，但沒有回傳文字（${data?.candidates?.[0]?.finishReason || '原因不明'}）。`, txt ? 'ok' : 'err');
            }
        } catch (err) {
            console.error('[智慧就醫小幫手] 測試連線失敗：', err);
            setApiFeedback(`✗ 連線失敗：${err.hint || err.message}`, 'err');
        } finally {
            if (btn) btn.disabled = false;
        }
    });
    $('api-key-input')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); $('api-key-save-btn')?.click(); }
    });

    // ---------- 9. 彈窗與 Esc 關閉 ----------
    let emergencyOpener = null;
    function openEmergency(opener) {
        if (!emergencyModal) return;
        emergencyOpener = opener || document.activeElement;
        emergencyModal.classList.remove('hidden');
        $('close-modal-btn')?.focus();
    }
    function closeEmergency() {
        emergencyModal?.classList.add('hidden');
        if (emergencyOpener && typeof emergencyOpener.focus === 'function') emergencyOpener.focus();
    }
    $('test-emergency-btn')?.addEventListener('click', e => openEmergency(e.currentTarget));
    $('close-modal-btn')?.addEventListener('click', closeEmergency);
    [emergencyModal, editModal].forEach(m => m?.addEventListener('click', e => {
        if (e.target !== m) return;
        if (m === emergencyModal) closeEmergency(); else closeEditModal();
    }));
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (allergyModal && !allergyModal.classList.contains('hidden')) return closeAllergyModal();
        if (consultHistoryModal && !consultHistoryModal.classList.contains('hidden')) return closeConsultHistory();
        if (apiKeyModal && !apiKeyModal.classList.contains('hidden')) return closeApiKeyModal();
        if (editModal && !editModal.classList.contains('hidden')) return closeEditModal();
        if (emergencyModal && !emergencyModal.classList.contains('hidden')) return closeEmergency();
        const banner = $('usage-guide-banner');
        if (banner && !banner.classList.contains('hidden')) {
            banner.classList.add('hidden');
            $('guide-toggle-btn')?.setAttribute('aria-expanded', 'false');
        }
    });

    initClinicFilters();
    refreshAdvice();
    updateDashboard();
    // 重新整理後還原目前諮詢
    (() => {
        const c = getCurrentCase();
        if (c && c.messages.length) renderCaseMessages(c);
        else if (currentCaseId && !c) currentCaseId = null;
        updateConsultUI();
        renderHistory();
        renderAllergyEditors();
    })();
});

// 版面輔助：讓嚴重度滑桿已選取的區段顯示漸層色（不影響原有功能）
(() => {
    const slider = document.getElementById('severity');
    if (!slider) return;
    const paint = () => {
        const min = Number(slider.min) || 1;
        const max = Number(slider.max) || 10;
        const pct = ((Number(slider.value) - min) / (max - min)) * 100;
        slider.style.background = `linear-gradient(90deg, #facc15 0%, #f97316 ${pct}%, #e3e8ef ${pct}%, #e3e8ef 100%)`;
    };
    slider.addEventListener('input', paint);
    paint();

})();
