
"use strict";
let hxSeq=0,hxLast=0;

/* =====================================================
   SAGAR TRACK
   APPLICATION JAVASCRIPT
   VERSION 1.25.0
   ===================================================== */

const CONFIG = Object.freeze({
    APP_NAME: "SAGAR TRACK",
    VERSION: "1.25.0",

    API_BASE:
        "https://track-api.jacksastrawansaragih.workers.dev",

    SESSION_KEY: "sagar_track_session",
    THEME_KEY: "sagar_track_theme",

    REFRESH_SECONDS: 15,
    REQUEST_TIMEOUT: 30000,

    TIMEZONE: "Asia/Jakarta",

    MAP_ZOOM: 16,

    MAP_CENTER: [-2.5, 118],

    MAP_DEFAULT_ZOOM: 5,

    TILE_URL:
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",

    TILE_ATTRIBUTION:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
});

/* =====================================================
   01. APPLICATION STATE
   ===================================================== */

const STATE = {
    token: null,
    user: null,

    vehicles: [],
    vehicleId: null,
    vehicleScope: "all",

    locations: new Map(),
    locationErrors: new Map(),

    vehicleSettings: null,
    appSettings: null,
    internet: null,

    notifications: [],
    securityEvents: [],

    currentPage: "dashboard",

    theme: "dark",

    refreshSeconds: CONFIG.REFRESH_SECONDS,

    refreshTimer: null,
    clockTimer: null,

    refreshing: false,
    initialized: false,

    sessionGeneration: 0,
    selectionGeneration: 0,

    autoFollow: true,

    maps: {
        dashboard: null,
        live: null,
        history: null
    },

    markers: {
        dashboard: new Map(),
        live: new Map()
    },

    history: {
        points: [],
        route: null,
        marker: null,
        timer: null,
        index: 0,
        speed: 1,
        playing: false
    }
};

/* =====================================================
   02. DOM HELPERS
   ===================================================== */

const $ = id =>
    document.getElementById(id);

const $$ = selector =>
    Array.from(document.querySelectorAll(selector));

function setText(id, value) {
    const element = $(id);

    if (element) {
        element.textContent =
            value === null || value === undefined
                ? "-"
                : String(value);
    }
}

function setHidden(id, hidden) {
    const element = $(id);

    if (element) {
        element.hidden = Boolean(hidden);
    }
}

function setDisabled(id, disabled) {
    const element = $(id);

    if (element) {
        element.disabled = Boolean(disabled);
    }
}

function bind(id, event, callback) {
    const element = $(id);

    if (element) {
        element.addEventListener(event, callback);
    }
}

function createElement(
    tag,
    className = "",
    text = null
) {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== null && text !== undefined) {
        element.textContent = String(text);
    }

    return element;
}

function firstDefined(...values) {
    return values.find(
        value =>
            value !== undefined &&
            value !== null
    ) ?? null;
}

function getArray(data, ...keys) {
    if (Array.isArray(data)) {
        return data;
    }

    for (const key of keys) {
        if (Array.isArray(data?.[key])) {
            return data[key];
        }
    }

    if (Array.isArray(data?.result)) {
        return data.result;
    }

    if (Array.isArray(data?.data)) {
        return data.data;
    }

    return [];
}

function unwrap(value) {
    if (
        value &&
        typeof value === "object" &&
        "value" in value
    ) {
        return value.value;
    }

    return value;
}

function numberOrNull(value) {
    value = unwrap(value);

    if (
        value === null ||
        value === undefined ||
        value === "" ||
        typeof value === "boolean"
    ) {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number)
        ? number
        : null;
}

function booleanOrNull(value) {
    value = unwrap(value);

    if (
        value === true ||
        value === 1 ||
        value === "1" ||
        value === "true"
    ) {
        return true;
    }

    if (
        value === false ||
        value === 0 ||
        value === "0" ||
        value === "false"
    ) {
        return false;
    }

    return null;
}

function nowSeconds() {
    return Math.floor(Date.now() / 1000);
}

function validCoordinates(lat, lng) {
    return (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
    );
}

/* =====================================================
   03. FORMATTERS
   ===================================================== */

function formatNumber(value, decimals = 0) {
    const number = numberOrNull(value);

    if (number === null) {
        return "-";
    }

    return new Intl.NumberFormat("id-ID", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    }).format(number);
}

function formatDateTime(value) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "-";
    }

    let date;

    if (
        typeof value === "number" ||
        /^\d+(\.\d+)?$/.test(String(value))
    ) {
        const number = Number(value);

        date = new Date(
            number < 1e12
                ? number * 1000
                : number
        );
    } else {
        const text = String(value);

        const normalized =
            /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)
                ? text.replace(" ", "T") + "Z"
                : text;

        date = new Date(normalized);
    }

    if (Number.isNaN(date.getTime())) {
        return "-";
    }

    return new Intl.DateTimeFormat("id-ID", {
        timeZone: CONFIG.TIMEZONE,

        day: "2-digit",
        month: "short",
        year: "numeric",

        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",

        hour12: false
    }).format(date);
}

function formatAge(timestamp) {
    const value = numberOrNull(timestamp);

    if (value === null) {
        return "-";
    }

    const seconds = Math.max(
        0,
        nowSeconds() - value
    );

    if (seconds < 60) {
        return `${Math.floor(seconds)} detik lalu`;
    }

    if (seconds < 3600) {
        return `${Math.floor(seconds / 60)} menit lalu`;
    }

    if (seconds < 86400) {
        return `${Math.floor(seconds / 3600)} jam lalu`;
    }

    return `${Math.floor(seconds / 86400)} hari lalu`;
}

function formatInterval(value) {
    const seconds = numberOrNull(value);

    if (seconds === null) {
        return "-";
    }

    if (seconds < 60) {
        return `${seconds} detik`;
    }

    if (seconds < 3600) {
        return `${formatNumber(seconds / 60, 1)} menit`;
    }

    return `${formatNumber(seconds / 3600, 1)} jam`;
}

function formatDuration(seconds) {
    seconds = Math.max(
        0,
        Math.floor(Number(seconds) || 0)
    );

    const hours = Math.floor(seconds / 3600);

    const minutes =
        Math.floor((seconds % 3600) / 60);

    const remaining = seconds % 60;

    return [
        hours ? `${hours} jam` : "",
        minutes ? `${minutes} menit` : "",
        !hours && !minutes
            ? `${remaining} detik`
            : ""
    ].filter(Boolean).join(" ");
}

function formatBytes(bytes) {
    const value = numberOrNull(bytes);

    if (value === null) {
        return "-";
    }

    if (value < 1000) {
        return `${formatNumber(value)} B`;
    }

    if (value < 1000000) {
        return `${formatNumber(value / 1000, 2)} KB`;
    }

    if (value < 1000000000) {
        return `${formatNumber(value / 1000000, 2)} MB`;
    }

    return `${formatNumber(value / 1000000000, 2)} GB`;
}

function formatMoney(value) {
    const number = numberOrNull(value);

    if (number === null) {
        return "-";
    }

    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(number);
}

function onOff(value) {
    if (value === true) {
        return "ON";
    }

    if (value === false) {
        return "OFF";
    }

    return "Tidak diketahui";
}

/* =====================================================
   04. SESSION MANAGEMENT
   ===================================================== */

const persistentKey = CONFIG.SESSION_KEY + "_remembered";
let isRemembered = false;
function saveSession(token, remember) {
    STATE.token = token;
    isRemembered = false;
    try { sessionStorage.removeItem(CONFIG.SESSION_KEY); } catch {}
    if (remember) {
        try {
            localStorage.setItem(persistentKey, token);
            isRemembered = true;
            return;
        } catch {
            toast("Penyimpanan diblokir", "Sesi hanya tersedia di tab ini.", "error");
        }
    }
    try { sessionStorage.setItem(CONFIG.SESSION_KEY,token); } catch {}
}
function getSession() {
    if (STATE.token) return STATE.token;
    let token;
    try { token = sessionStorage.getItem(CONFIG.SESSION_KEY); } catch {}
    if (token) { isRemembered = false; return token; }
    try {
        token = localStorage.getItem(persistentKey);
        isRemembered = !!token;
        return token;
    } catch { return null; }
}
function clearSession() {
    if(STATE.currentPage==='advanced')acClose();
    const old = STATE.token || getSession();
    STATE.token = null;
    isRemembered = false;
    try { sessionStorage.removeItem(CONFIG.SESSION_KEY); } catch {}
    try {
        if (localStorage.getItem(persistentKey) === old) localStorage.removeItem(persistentKey);
    } catch {}
}
function resetPrivateState() {
    hxSeq++; $("hxGrid").replaceChildren(); setText("hxStatus","");
    clearRelayReport();

    $('vehicleDialog').close();$('vehicleForm').reset();setText('readNote','');
    STATE.unreadTotal=null; STATE.readBusy=false;
    clearDistance();
    resetTelegram();
    sessionLoad++;
    $("securityDialog").close();
    $("securityForm").reset();
    $("sessionList").replaceChildren();
    switchSettingsTab(document.querySelector("[data-settings-tab]").dataset.settingsTab);
    STATE.sessionGeneration++;
    STATE.selectionGeneration++;
    zoneReset();dailyReset();nightReset();resetParking();resetRides();resetGuard();

    stopAutoRefresh();
    stopPlayback();

    STATE.user = null;
    STATE.vehicles = [];
    STATE.vehicleId = null;
    STATE.vehicleScope = "all";

    STATE.locations.clear();
    STATE.locationErrors.clear();

    STATE.vehicleSettings = null;
    resetEditors();
    STATE.appSettings = null;
    STATE.internet = null;
    clearQuota();

    STATE.notifications = [];
    STATE.securityEvents = [];

    STATE.history.points = [];
    STATE.history.index = 0;

    STATE.currentPage = "dashboard";
    STATE.refreshing = false;

    destroyMaps();

    [
        "vehicleList",
        "vehicleSelector",
        "notificationList",
        "securityEventList",
        "packageList",
        "vehicleManagementList"
    ].forEach(id => {
        $(id)?.replaceChildren();
    });
}

/* =====================================================
   05. API CLIENT
   ===================================================== */

async function api(
    path,
    options = {},
    authenticated = true
) {
    const headers = {
        Accept: "application/json"
    };

    if (options.body !== undefined) {
        headers["Content-Type"] =
            "application/json";
    }

    if (authenticated) {
        const token = getSession();

        if (!token) {
            const error = new Error(
                "Sesi login tidak tersedia."
            );

            error.status = 401;

            throw error;
        }

        headers.Authorization =
            `Bearer ${token}`;
    }

    const controller =
        new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        options.timeout || CONFIG.REQUEST_TIMEOUT
    );

    try {
        const response = await fetch(
            CONFIG.API_BASE + path,
            {
                method: options.method || "GET",

                headers,

                body:
                    options.body !== undefined
                        ? JSON.stringify(options.body)
                        : undefined,

                credentials: "omit",
                cache: "no-store",
                keepalive:options.keepalive===true,

                signal: controller.signal
            }
        );

        const data = await response.json()
            .catch(() => ({}));

        if (
            !response.ok ||
            data.success === false
        ) {
            const error = new Error(
                data.error ||
                "Permintaan API gagal."
            );

            error.status = response.status;

            throw error;
        }

        return data;

    } finally {
        clearTimeout(timeout);
    }
}

function vehiclePath(action = "") {
    if (!STATE.vehicleId) {
        throw new Error(
            "Pilih kendaraan terlebih dahulu."
        );
    }

    const id = encodeURIComponent(
        String(STATE.vehicleId)
    );

    return `/api/vehicles/${id}${
        action ? "/" + action : ""
    }`;
}

function friendlyError(error) {
    if (error.status === 401) {
        return "Sesi berakhir atau informasi login salah.";
    }

    if (error.status === 403) {
        return "Akses ditolak oleh server.";
    }

    if (
        error.status === 429 ||
        error.status === 423
    ) {
        return "Terlalu banyak percobaan. Silakan tunggu.";
    }

    if (error.status === 404) {
        return "Data atau layanan belum tersedia.";
    }

    if (error.name === "AbortError") {
        return "Server terlalu lama merespons.";
    }

    if (error instanceof TypeError) {
        return "Koneksi ke server gagal. Periksa internet.";
    }

    if (error.status >= 500) {
        return "Server sedang mengalami gangguan.";
    }

    return error.message ||
        "Terjadi kesalahan.";
}

function handleError(error) {
    if (error.status === 401) {
        clearSession();
        resetPrivateState();

        showLogin();

        showMessage(
            "loginMessage",
            "Sesi berakhir. Silakan login kembali."
        );

        return;
    }

    toast(
        "Terjadi kesalahan",
        friendlyError(error),
        "error"
    );
}

/* =====================================================
   06. MESSAGES AND TOASTS
   ===================================================== */

function showMessage(
    id,
    message,
    type = "error"
) {
    const element = $(id);

    if (!element) {
        return;
    }

    element.className =
        `message ${type}`;

    element.textContent = message;
    element.hidden = false;
}

function hideMessage(id) {
    const element = $(id);

    if (element) {
        element.hidden = true;
        element.textContent = "";
    }
}

function toast(
    title,
    message,
    type = "info"
) {
    const container =
        $("toastContainer");

    if (!container) {
        return;
    }

    const item = createElement(
        "div",
        `toast ${type}`
    );

    item.setAttribute(
        "role",
        type === "error" ? "alert" : "status"
    );

    const content =
        createElement("div", "flex-1");

    content.append(
        createElement(
            "div",
            "toast-title",
            title
        ),

        createElement(
            "div",
            "toast-message",
            message
        )
    );

    const close = createElement(
        "button",
        "btn btn-ghost btn-sm",
        "×"
    );

    close.type = "button";

    close.setAttribute(
        "aria-label",
        "Tutup notifikasi"
    );

    close.addEventListener(
        "click",
        () => item.remove()
    );

    item.append(content, close);

    container.appendChild(item);

    setTimeout(
        () => item.remove(),
        5000
    );
}

function showEmpty(
    id,
    title,
    description = ""
) {
    const container = $(id);

    if (!container) {
        return;
    }

    const item = createElement(
        "div",
        "empty-state"
    );

    item.append(
        createElement(
            "div",
            "empty-state-title",
            title
        ),

        createElement(
            "div",
            "empty-state-description",
            description
        )
    );

    container.replaceChildren(item);
}

function showLoading(id, text = "Memuat data...") {
    const container = $(id);

    if (!container) {
        return;
    }

    const item = createElement(
        "div",
        "loading-state"
    );

    item.append(
        createElement("span", "spinner"),
        createElement("span", "", text)
    );

    container.replaceChildren(item);
}

/* =====================================================
   07. THEME MANAGEMENT
   ===================================================== */

function loadTheme() {
    try {
        const stored = localStorage.getItem(
            CONFIG.THEME_KEY
        );

        if (
            ["light", "dark", "system"]
                .includes(stored)
        ) {
            STATE.theme = stored;
        }
    } catch {
        STATE.theme = "dark";
    }

    applyTheme(STATE.theme);
}

function applyTheme(theme) {
    if (
        !["light", "dark", "system"]
            .includes(theme)
    ) {
        theme = "system";
    }

    STATE.theme = theme;

    const resolved =
        theme === "system"
            ? (
                window.matchMedia(
                    "(prefers-color-scheme: dark)"
                ).matches
                    ? "dark"
                    : "light"
            )
            : theme;

    document.documentElement.dataset.theme =
        resolved;

    if ($("themeSelect")) {
        $("themeSelect").value = theme;
    }

    setText(
        "themeButton",
        resolved === "dark" ? "☀" : "☾"
    );
}

function saveTheme(theme) {
    applyTheme(theme);

    try {
        localStorage.setItem(
            CONFIG.THEME_KEY,
            STATE.theme
        );
    } catch {
        // Theme remains active for this page.
    }
}

function toggleTheme() {
    const current =
        document.documentElement.dataset.theme;

    saveTheme(
        current === "dark"
            ? "light"
            : "dark"
    );
}

/* =====================================================
   08. CLOCK
   ===================================================== */

function updateClock() {
    const date = new Date();

    const time = new Intl.DateTimeFormat(
        "id-ID",
        {
            timeZone: CONFIG.TIMEZONE,
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false
        }
    ).format(date);

    const day = new Intl.DateTimeFormat(
        "id-ID",
        {
            timeZone: CONFIG.TIMEZONE,
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    ).format(date);

    setText("headerClockTime", time);
    setText("headerClockDate", day);
}

function startClock() {
    clearInterval(STATE.clockTimer);

    updateClock();

    STATE.clockTimer = setInterval(
        updateClock,
        1000
    );
}

/* =====================================================
   09. AUTHENTICATION
   ===================================================== */

function showLogin() {
    setHidden("loginScreen", false);
    setHidden("appShell", true);

    if ($("password")) {
        $("password").value = "";
        $("password").type = "password";
    }

    $("togglePassword")?.setAttribute(
        "aria-pressed",
        "false"
    );

    closeSidebar();
}

async function login(event) {
    event.preventDefault();

    hideMessage("loginMessage");

    const username =
        $("username")?.value.trim() || "";

    const password =
        $("password")?.value || "";

    if (!username || !password) {
        showMessage(
            "loginMessage",
            "Username dan password wajib diisi."
        );

        return;
    }

    setDisabled("loginButton", true);
    setHidden("loginSpinner", false);

    setText(
        "loginButtonText",
        "Sedang masuk..."
    );

    try {
        const data = await api(
            "/api/auth/login",
            {
                method: "POST",

                body: {
                    username,
                    password,

                    device_name: deviceLabel(),
                    remember_me: $("rememberDevice").checked
                }
            },
            false
        );

        if (
            typeof data.token !== "string" ||
            !/^[a-f0-9]{64}$/.test(data.token)
        ) {
            throw new Error(
                "Token sesi tidak valid."
            );
        }

        resetPrivateState();

        saveSession(data.token, data.persistent===true && $("rememberDevice").checked);
        $("rememberDevice").checked=false;

        STATE.user = data.user || {};

        if ($("password")) {
            $("password").value = "";
        }

        await startApplication();

    } catch (error) {
        showLogin();

        showMessage(
            "loginMessage",
            friendlyError(error)
        );

    } finally {
        setDisabled("loginButton", false);
        setHidden("loginSpinner", true);

        setText("loginButtonText", "Masuk");
    }
}

async function logout() {
    if (
        !window.confirm(
            "Keluar dari SAGAR TRACK?"
        )
    ) {
        return;
    }

    setDisabled("logoutButton", true);

    try {
        await api(
            "/api/auth/logout",
            {
                method: "POST"
            }
        );

    } catch (error) {
        if (error.status !== 401) {
            toast(
                "Logout belum berhasil",
                friendlyError(error),
                "error"
            );

            setDisabled(
                "logoutButton",
                false
            );

            return;
        }
    }

    clearSession();
    resetPrivateState();

    showLogin();

    showMessage(
        "loginMessage",
        "Anda berhasil keluar.",
        "success"
    );

    setDisabled("logoutButton", false);
}

async function restoreSession() {
    const token = getSession();

    if (!token) {
        showLogin();
        return;
    }

    setDisabled("loginButton", true);

    try {
        const data = await api(
            "/api/auth/me"
        );

        STATE.token = token;
        STATE.user = data.user || {};

        await startApplication();

    } catch (error) {
        if (error.status === 401) {
            clearSession();
            resetPrivateState();
        }

        showLogin();

        showMessage(
            "loginMessage",
            friendlyError(error)
        );

    } finally {
        setDisabled("loginButton", false);
    }
}

function togglePassword() {
    const input = $("password");

    if (!input) {
        return;
    }

    const visible =
        input.type === "password";

    input.type =
        visible ? "text" : "password";

    $("togglePassword")?.setAttribute(
        "aria-pressed",
        String(visible)
    );

    $("togglePassword")?.setAttribute(
        "aria-label",

        visible
            ? "Sembunyikan password"
            : "Tampilkan password"
    );
}

/* =====================================================
   10. APPLICATION STARTUP
   ===================================================== */

async function startApplication() {
    const generation =
        STATE.sessionGeneration;

    setHidden("loginScreen", true);
    setHidden("appShell", false);

    setText(
        "sidebarUsername",
        STATE.user?.username || "-"
    );

    setText(
        "userAvatar",
        String(
            STATE.user?.username || "U"
        ).charAt(0).toUpperCase()
    );

    setText(
        "appVersion",
        `Version ${CONFIG.VERSION}`
    );

    await loadAppSettings();

    if (
        generation !== STATE.sessionGeneration
    ) {
        return;
    }

    await loadVehicles();

    if (
        generation !== STATE.sessionGeneration
    ) {
        return;
    }

    await navigate("dashboard");

    startAutoRefresh();

    loadNotifications().catch(handleError);
}

/* =====================================================
   11. APP SETTINGS
   ===================================================== */

async function loadAppSettings() {
    const generation =
        STATE.sessionGeneration;

    try {
        const data = await api(
            "/api/app/settings"
        );

        if (
            generation !== STATE.sessionGeneration
        ) {
            return;
        }

        STATE.appSettings =
            data.settings ||
            data.app_settings ||
            data.result?.[0] ||
            data.data ||
            data;

        const refresh = numberOrNull(
            STATE.appSettings
                ?.dashboard_refresh_seconds
        );

        STATE.refreshSeconds =
            refresh === null
                ? CONFIG.REFRESH_SECONDS
                : Math.min(
                    300,
                    Math.max(15, refresh)
                );

        STATE.autoFollow =
            booleanOrNull(
                STATE.appSettings?.auto_follow
            ) !== false;

        if ($("autoFollow")) {
            $("autoFollow").checked =
                STATE.autoFollow;
        }

        setText(
            "refreshIntervalLabel",
            `${STATE.refreshSeconds} detik`
        );

    } catch (error) {
        if (error.status === 401) {
            throw error;
        }

        STATE.appSettings = null;
    }
}

/* =====================================================
   12. VEHICLE MANAGEMENT
   ===================================================== */

function selectedVehicle() {
    return STATE.vehicles.find(
        vehicle =>
            String(vehicle.id) ===
            String(STATE.vehicleId)
    ) || null;
}

function vehicleName(vehicle) {
    return vehicle?.name ||
        vehicle?.vehicle_name ||
        "Kendaraan";
}

async function loadVehicles() {
    const generation =
        STATE.sessionGeneration;

    const data = await api(
        "/api/vehicles"
    );

    if (
        generation !== STATE.sessionGeneration
    ) {
        return;
    }

    STATE.vehicles = getArray(
        data,
        "vehicles",
        "items"
    ).filter(
        vehicle =>
            vehicle.id !== undefined &&
            vehicle.id !== null
    );

    const defaultId =
        STATE.appSettings
            ?.default_vehicle_id;

    const selected =
        STATE.vehicles.find(
            vehicle =>
                String(vehicle.id) ===
                String(STATE.vehicleId)
        ) ||

        STATE.vehicles.find(
            vehicle =>
                String(vehicle.id) ===
                String(defaultId)
        ) ||

        STATE.vehicles[0] ||
        null;

    STATE.vehicleId =
        selected?.id ?? null;

    STATE.vehicleScope =
        STATE.vehicles.length === 1
            ? String(STATE.vehicleId)
            : "all";

    renderVehicleSelector();
    renderVehicleList();
    renderVehicleManagement();
    renderSummary();
}

function renderVehicleSelector() {
    const selector =
        $("vehicleSelector");

    if (!selector) {
        return;
    }

    selector.replaceChildren();

    const allOption =
        document.createElement("option");

    allOption.value = "all";

    allOption.textContent =
        `Semua Kendaraan (${STATE.vehicles.length})`;

    selector.appendChild(allOption);

    for (const vehicle of STATE.vehicles) {
        const option =
            document.createElement("option");

        option.value = String(vehicle.id);

        option.textContent =
            vehicleName(vehicle);

        selector.appendChild(option);
    }

    selector.value =
        STATE.vehicleScope;

    selector.disabled =
        STATE.vehicles.length === 0;
}

async function selectVehicle(id) {
    if (String(id) === "all") {
        STATE.vehicleScope = "all";

        if ($("vehicleSelector")) {
            $("vehicleSelector").value =
                "all";
        }

        renderVehicleList();
        renderDashboardMap(true);

        return;
    }

    const vehicle =
        STATE.vehicles.find(
            item =>
                String(item.id) === String(id)
        );

    if (!vehicle) {
        return;
    }

    STATE.selectionGeneration++;
    zoneReset();dailyReset();nightReset();resetParking();resetRides();resetGuard();

    clearDistance();
    if(STATE.currentPage==='advanced')acClose();
    clearRelayReport();
    STATE.vehicleId = vehicle.id;
    STATE.vehicleScope = String(vehicle.id);

    STATE.vehicleSettings = null;
    resetEditors();
    STATE.internet = null;
    clearQuota();

    STATE.securityEvents = [];

    stopPlayback();
    clearHistory();

    if ($("vehicleSelector")) {
        $("vehicleSelector").value =
            STATE.vehicleScope;
    }

    renderVehicleList();
    renderVehicleDetails();
    renderDashboardMap(true);

    await refreshLocations();

    await loadCurrentPageData();
}

function renderVehicleList() {
    const container = $("vehicleList");

    if (!container) {
        return;
    }

    const search = (
        $("vehicleSearch")?.value || ""
    ).toLowerCase().trim();

    const vehicles = STATE.vehicles.filter(
        vehicle =>
            [
                vehicleName(vehicle),
                vehicle.plate_number,
                vehicle.brand,
                vehicle.model
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(search)
    );

    container.replaceChildren();

    if (!vehicles.length) {
        showEmpty(
            "vehicleList",
            "Tidak ada kendaraan",
            "Kendaraan belum tersedia atau tidak ditemukan."
        );

        return;
    }

    for (const vehicle of vehicles) {
        const id = String(vehicle.id);

        const location =
            STATE.locations.get(id);

        const selected =
            id === String(STATE.vehicleId);

        const item = createElement(
            "button",

            "vehicle-item" +
                (selected ? " active" : "")
        );

        item.type = "button";

        const thumbnail = createElement(
            "div",
            "vehicle-thumbnail",
            vehicle.vehicle_type === "motorcycle"
                ? "🏍"
                : "🚘"
        );

        const info = createElement(
            "div",
            "vehicle-item-info"
        );

        info.append(
            createElement(
                "div",
                "vehicle-name",
                vehicleName(vehicle)
            ),

            createElement(
                "div",
                "vehicle-plate",

                vehicle.plate_number ||
                [
                    vehicle.brand,
                    vehicle.model
                ].filter(Boolean).join(" ") ||
                "Plat belum diisi"
            )
        );

        const status = createElement(
            "div",
            "vehicle-item-status"
        );

        const online =
            location?.online ?? null;

        status.appendChild(
            makeBadge(
                online === true
                    ? "Online"
                    : online === false
                        ? "Offline"
                        : linkLabel(location),

                online === true
                    ? "online"
                    : "offline"
            )
        );

        info.appendChild(status);

        item.append(thumbnail, info);

        item.addEventListener(
            "click",
            () => {
                selectVehicle(vehicle.id)
                    .catch(handleError);
            }
        );

        container.appendChild(item);
    }
}

function renderVehicleManagement() {
    const container =
        $("vehicleManagementList");

    if (!container) {
        return;
    }

    container.replaceChildren();

    for (const vehicle of STATE.vehicles) {
        const item = createElement(
            "div",
            "package-item"
        );

        const info =
            createElement("div", "flex-1");

        info.append(
            createElement(
                "div",
                "package-name",
                vehicleName(vehicle)
            ),

            createElement(
                "div",
                "package-detail",
                [
                    vehicle.brand,
                    vehicle.model,
                    vehicle.vehicle_year, vehicle.color,
                    vehicle.plate_number
                ].filter(Boolean).join(" · ")
            )
        );

        const button = createElement(
            "button",
            "btn btn-secondary btn-sm",
            "Pilih"
        );

        button.type = "button";

        button.addEventListener(
            "click",
            () => {
                selectVehicle(vehicle.id)
                    .catch(handleError);
            }
        );

        const edit=createElement('button','btn btn-secondary btn-sm','Edit');
        edit.type='button';edit.onclick=()=>openVehicle(vehicle);
        item.append(info, button, edit);

        container.appendChild(item);
    }
}

/* =====================================================
   13. LOCATION NORMALIZATION
   ===================================================== */

function normalizeLocation(data) {
    const raw =
        data.location ||
        data.data ||
        data.result?.[0] ||
        data;

    const connection =
        raw.connection || {};

    const latitude = numberOrNull(
        firstDefined(
            raw.latitude,
            raw["position.latitude"]
        )
    );

    const longitude = numberOrNull(
        firstDefined(
            raw.longitude,
            raw["position.longitude"]
        )
    );

    const gpsValid = booleanOrNull(
        firstDefined(
            raw.gps_valid,
            raw["position.valid"]
        )
    );

    const online = booleanOrNull(
        firstDefined(
            raw.online,
            raw.connected,

            connection.online,
            connection.connected,
            connection.is_online,

            data.online,
            data.connected
        )
    );

    return {
        latitude,
        longitude,

        locationAvailable:
            validCoordinates(
                latitude,
                longitude
            ) &&
            raw.location_available !== false &&
            gpsValid !== false,

        online:raw.link_state ? (raw.link_state==='online'?true:raw.link_state==='offline'?false:null):online,
        linkState:raw.link_state,report:raw.last_report,incidents:raw.incidents,
        speed: numberOrNull(
            firstDefined(
                raw.speed,
                raw["position.speed"]
            )
        ),

        direction: numberOrNull(
            firstDefined(
                raw.direction,
                raw["position.direction"]
            )
        ),

        satellites: numberOrNull(
            firstDefined(
                raw.satellites,
                raw["position.satellites"]
            )
        ),

        gpsValid,fixTimes:raw.fix_times,

        gpsStatus: booleanOrNull(
            firstDefined(
                raw.gps_status,
                raw["gnss.status"]
            )
        ),

        ignition: booleanOrNull(
            firstDefined(
                raw.ignition,
                raw["engine.ignition.status"]
            )
        ),

        engineBlocked: booleanOrNull(
            firstDefined(
                raw.engine_blocked,
                raw["engine.blocked.status"]
            )
        ),

        defenseActive: booleanOrNull(
            firstDefined(
                raw.defense_active,
                raw["defense.active.status"]
            )
        ),

        externalVoltage: numberOrNull(
            firstDefined(
                raw.external_voltage,
                raw["external.powersource.voltage"]
            )
        ),

        batteryLevel: numberOrNull(
            firstDefined(
                raw.battery_level,
                raw["battery.level"]
            )
        ),

        batteryCharging: booleanOrNull(
            firstDefined(
                raw.battery_charging,
                raw["battery.charging.status"]
            )
        ),

        gsmSignal: numberOrNull(
            firstDefined(
                raw.gsm_signal,
                raw["gsm.signal.level"]
            )
        ),

        mileage: numberOrNull(
            firstDefined(
                raw.mileage,
                raw["vehicle.mileage"]
            )
        ),

        powerCutAlarm: booleanOrNull(
            firstDefined(
                raw.power_cut_alarm,
                raw["power.cut.alarm"]
            )
        ),

        timestamp: numberOrNull(
            firstDefined(
                raw.timestamp,
                raw.location_timestamp
            )
        ),

        lastSeen: numberOrNull(
            firstDefined(
                connection.last_seen,
                connection.last_active,
                raw.last_seen,
                raw.last_active
            )
        ),

        address:
            raw.address ||
            raw.location_address ||
            null,

        fetchedAt: nowSeconds()
    };
}

/* =====================================================
   14. LOAD GPS LOCATIONS
   ===================================================== */

async function refreshLocations() {
    if (STATE.refreshing) {
        return;
    }

    const generation =
        STATE.sessionGeneration;

    STATE.refreshing = true;

    setDisabled("refreshButton", true);

    setText(
        "apiStatus",
        "Memperbarui..."
    );

    try {
        const vehicles =
            [...STATE.vehicles];

        const results =
            await Promise.allSettled(
                vehicles.map(
                    async vehicle => {
                        const id =
                            String(vehicle.id);

                        const data = await api(
                            `/api/vehicles/${encodeURIComponent(id)}/location`
                        );

                        return {
                            id,

                            location:
                                normalizeLocation(data)
                        };
                    }
                )
            );

        if (
            generation !== STATE.sessionGeneration
        ) {
            return;
        }

        let successCount = 0;

        results.forEach((result, index) => {
            const id =
                String(vehicles[index].id);

            if (result.status === "fulfilled") {
                STATE.locations.set(
                    id,
                    result.value.location
                );

                STATE.locationErrors.delete(id);

                successCount++;

            } else {
                STATE.locationErrors.set(
                    id,
                    friendlyError(result.reason)
                );

                const previous =
                    STATE.locations.get(id);

                if (previous) {
                    STATE.locations.set(
                        id,
                        {
                            ...previous,linkState:"unknown",
                            online: null
                        }
                    );
                }
            }
        });

        const unauthorized =
            results.find(
                result =>
                    result.status === "rejected" &&
                    result.reason?.status === 401
            );

        if (unauthorized) {
            handleError(unauthorized.reason);
            return;
        }

        setText(
            "apiStatus",

            vehicles.length === 0
                ? "Belum ada kendaraan"
                : successCount === vehicles.length
                    ? "API terhubung"
                    : successCount > 0
                        ? "Sebagian data gagal"
                        : "Data GPS gagal dimuat"
        );

        if (successCount > 0) {
            setText(
                "lastRefresh",
                formatDateTime(nowSeconds())
            );
        }

        renderSummary();
        renderVehicleList();
        renderVehicleDetails();
        renderDashboardMap();
        renderLiveTracking();

    } finally {
        if (
            generation === STATE.sessionGeneration
        ) {
            STATE.refreshing = false;

            setDisabled(
                "refreshButton",
                false
            );
        }
    }
}

/* =====================================================
   15. DASHBOARD SUMMARY
   ===================================================== */

function renderSummary() {
    let online = 0;
    let offline = 0;
    let unknown = 0;

    for (const vehicle of STATE.vehicles) {
        const location =
            STATE.locations.get(
                String(vehicle.id)
            );

        if (location?.online === true) {
            online++;
        } else if (location?.online === false) {
            offline++;
        } else {
            unknown++;
        }
    }

    const alerts =
        STATE.notifications.filter(
            item =>
                !booleanOrNull(item.is_read) &&
                ["warning", "critical"]
                    .includes(item.severity)
        ).length;

    setText(
        "summaryTotal",
        STATE.vehicles.length
    );

    setText("summaryOnline", online);
    setText("summaryOffline", offline);
    setText("summaryAlerts", alerts);

    setText(
        "summaryUnknown",
        `${unknown} belum diketahui`
    );
}

function makeBadge(label, type) {
    const badge = createElement(
        "span",
        `status-badge status-${type}`
    );

    badge.append(
        createElement(
            "span",
            "status-dot"
        ),

        document.createTextNode(label)
    );

    return badge;
}

function renderBadge(id, label, type) {
    const container = $(id);

    if (container) {
        container.replaceChildren(
            makeBadge(label, type)
        );
    }
}

/* =====================================================
   16. VEHICLE DETAILS
   ===================================================== */

function linkLabel(x){
 return ({waiting:'Menunggu data',silent:'Komunikasi terhenti',offline:'Offline',unknown:'Status belum diketahui',online:'Online'})[x?.linkState]||'Belum diketahui';
}
function currentReadings(x){
 if(!x||x.online===true)return x;
 return {...x,speed:null,ignition:null,direction:null,externalVoltage:null,batteryLevel:null,batteryCharging:null,gsmSignal:null,satellites:null,gpsValid:null};
}
function linkPanel(x){
 const elapsed=x?.lastSeen?Math.max(0,Math.floor(Date.now()/1000-x.lastSeen)):null;
 const age=elapsed===null?'—':Math.floor(elapsed/3600)+' jam '+Math.floor(elapsed%3600/60)+' menit '+elapsed%60+' detik';
 setText('linkNotice',linkLabel(x)+' · Komunikasi terakhir '+formatDateTime(x?.lastSeen)+' · '+age+' sejak data terakhir');
 $('linkNotice').className=x?.online===true?'good':x?.online===false?'lost':'wait';
 if($('lastReport').textContent!==x?.report)setText('lastReport',x?.report||'Data belum tersedia');
 setText('linkHistory',(x?.incidents||[]).map(i=>formatDateTime(i.detected)+' · '+(i.confirmed?'Putus terkonfirmasi':'Komunikasi terhenti')+' · '+(i.recovered?'Pulih '+formatDateTime(i.recovered):'Belum pulih')+' · Jeda '+Math.max(0,Math.floor(((i.recovered||Date.now()/1000)-(i.last_seen||i.detected))/60))+' menit').join('\n')||'Belum ada kejadian');
}
function renderVehicleDetails() {
    const vehicle = selectedVehicle();

    const location = currentReadings(STATE.locations.get(String(STATE.vehicleId)));
    linkPanel(location);

    setText(
        "selectedVehicleName",
        vehicle
            ? vehicleName(vehicle)
            : "Belum ada kendaraan"
    );

    setText(
        "selectedVehiclePlate",
        vehicle?.plate_number ||
        "Plat belum diisi"
    );

    setText(
        "selectedVehicleModel",
        [
            vehicle?.brand,
            vehicle?.model,
            vehicle?.vehicle_year
        ].filter(Boolean).join(" ") || "-"
    );

    const online =
        location?.online ?? null;

    renderBadge(
        "gpsConnectionStatus",

        online === true
            ? "Online"
            : online === false
                ? "Offline"
                : linkLabel(location),

        online === true
            ? "online"
            : "offline"
    );

    const ignition =
        location?.ignition ?? null;

    renderBadge(
        "ignitionStatus",

        online === true
            ? `ACC ${onOff(ignition)}`
            : "ACC —",

        ignition === true && online === true
            ? "on"
            : "neutral"
    );

    const freshSpeed =
        online === true
            ? location?.speed
            : null;

    const moving =
        freshSpeed !== null &&
        freshSpeed !== undefined
            ? freshSpeed > 0
            : null;

    renderBadge(
        "movementStatus",

        moving === true
            ? "Bergerak"
            : moving === false
                ? "Berhenti"
                : "Tidak diketahui",

        moving === true
            ? "moving"
            : "neutral"
    );

    setText(
        "vehicleSpeed",
        formatNumber(location?.speed)
    );

    setText(
        "externalVoltage",
        formatNumber(
            location?.externalVoltage,
            1
        )
    );

    setText(
        "internalBattery",
        formatNumber(location?.batteryLevel)
    );

    setText(
        "gsmSignal",
        formatNumber(location?.gsmSignal)
    );

    setText(
        "satelliteCount",
        formatNumber(location?.satellites)
    );

    setText(
        "vehicleMileage",
        formatNumber(location?.mileage, 1)
    );

    setText(
        "batteryCharging",

        location?.batteryCharging === true
            ? "Mengisi daya"
            : location?.batteryCharging === false
                ? "Tidak mengisi"
                : "-"
    );

    setText(
        "gpsFixStatus",

        location?.gpsValid === true
            ? "Fix"
            : location?.gpsValid === false
                ? "Tidak valid"
                : "-"
    );

    setText(
        "relayStatus",

        location?.engineBlocked === true
            ? "Terkunci — status terakhir"
            : location?.engineBlocked === false
                ? "Terbuka — status terakhir"
                : "Belum diketahui"
    );

    setText(
        "locationAddress",

        location?.address ||

        (
            location?.locationAvailable
                ? `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`
                : "Lokasi belum tersedia"
        )
    );

    setText(
        "locationTimestamp",
        formatDateTime(location?.timestamp)
    );

    setText(
        "locationAge",
        formatAge(location?.timestamp)
    );

    setText(
        "telemetryFreshness",

        online === true
            ? "Data terakhir diterima"
            : "Data tersimpan, bukan kondisi real-time"
    );

    const error =
        STATE.locationErrors.get(
            String(STATE.vehicleId)
        );

    if (error) {
        showMessage(
            "dashboardDataMessage",
            error,
            "warning"
        );
    } else {
        hideMessage(
            "dashboardDataMessage"
        );
    }

    renderBattery(location?.batteryLevel);
    renderSignal(location?.gsmSignal);
}

function renderBattery(value) {
    const element =
        $("batteryFill");

    if (!element) {
        return;
    }

    const percent = numberOrNull(value);

    element.style.width =
        percent === null
            ? "0%"
            : `${Math.min(100, Math.max(0, percent))}%`;

    element.style.background =
        percent === null
            ? "var(--muted)"
            : percent <= 10
                ? "var(--danger)"
                : percent <= 20
                    ? "var(--warning)"
                    : "var(--success)";
}

function renderSignal(value) {
    const container =
        $("signalBars");

    if (!container) {
        return;
    }

    const percent = numberOrNull(value);

    const bars =
        percent === null
            ? 0
            : Math.min(
                4,
                Math.max(
                    0,
                    Math.ceil(percent / 25)
                )
            );

    Array.from(
        container.querySelectorAll("span")
    ).forEach(
        (element, index) => {
            element.classList.toggle(
                "active",
                index < bars
            );
        }
    );
}

/* =====================================================
   17. MAP INITIALIZATION
   ===================================================== */

function initMap(key, elementId) {
    if (STATE.maps[key]) {
        return STATE.maps[key];
    }

    const element = $(elementId);

    if (!element) {
        return null;
    }

    if (!window.L) {
        element.textContent =
            "Peta belum dapat dimuat.";

        return null;
    }

    const map = L.map(elementId, {
        zoomControl: true,
        attributionControl: true
    }).setView(
        CONFIG.MAP_CENTER,
        CONFIG.MAP_DEFAULT_ZOOM
    );

    L.tileLayer(
        CONFIG.TILE_URL,
        {
            attribution:
                CONFIG.TILE_ATTRIBUTION,

            maxZoom: 19,
            referrerPolicy: "strict-origin-when-cross-origin",
            className: "sagar-map-tiles"
        }
    ).addTo(map);

    STATE.maps[key] = map;

    return map;
}

function destroyMaps() {
    for (
        const key of Object.keys(STATE.maps)
    ) {
        if (STATE.maps[key]) {
            STATE.maps[key].remove();
            STATE.maps[key] = null;
        }
    }

    STATE.markers.dashboard.clear();
    STATE.markers.live.clear();

    STATE.history.route = null;
    STATE.history.marker = null;
}

function refreshMapSize(key) {
    requestAnimationFrame(() => {
        STATE.maps[key]?.invalidateSize();
    });
}

function markerIcon(location) {
    const status =
        location.online !== true
            ? "offline"
            : location.speed > 0
                ? "moving"
                : "";

    return L.divIcon({
        className: "",

        html:
            `<div class="vehicle-marker ${status}">` +
            "▲" +
            "</div>",

        iconSize: [36, 36],
        iconAnchor: [18, 18]
    });
}

function markerPopup(vehicle, location) {
    const content =
        document.createElement("div");

    content.append(
        createElement(
            "div",
            "map-popup-title",
            vehicleName(vehicle)
        ),

        createElement(
            "div",
            "map-popup-detail",

            location.online === true
                ? "GPS Online"
                : "Posisi terakhir"
        ),

        createElement(
            "div",
            "map-popup-detail",

            `Kecepatan terakhir: ${
                location.online===true?formatNumber(location.speed):"—"
            } km/jam`
        ),

        createElement(
            "div",
            "map-popup-detail",
            formatDateTime(location.timestamp)
        )
    );

    return content;
}

/* =====================================================
   18. DASHBOARD MAP
   ===================================================== */

function renderDashboardMap(
    forceCenter = false
) {
    if (
        STATE.currentPage !== "dashboard"
    ) {
        return;
    }

    const map = initMap(
        "dashboard",
        "dashboardMap"
    );

    if (!map) {
        return;
    }

    const vehicles =
        STATE.vehicleScope === "all"
            ? STATE.vehicles
            : STATE.vehicles.filter(
                vehicle =>
                    String(vehicle.id) ===
                    String(STATE.vehicleId)
            );

    const activeIds = new Set();
    const coordinates = [];

    for (const vehicle of vehicles) {
        const id = String(vehicle.id);

        const location =
            STATE.locations.get(id);

        if (!location?.locationAvailable) {
            continue;
        }

        activeIds.add(id);

        const position = [
            location.latitude,
            location.longitude
        ];

        coordinates.push(position);

        let marker =
            STATE.markers.dashboard.get(id);

        if (!marker) {
            marker = L.marker(
                position,
                {
                    icon: markerIcon(location)
                }
            ).addTo(map);

            marker.on(
                "click",
                () => {
                    selectVehicle(vehicle.id)
                        .catch(handleError);
                }
            );

            STATE.markers.dashboard.set(
                id,
                marker
            );

            forceCenter = true;

        } else {
            marker.setLatLng(position);

            marker.setIcon(
                markerIcon(location)
            );
        }

        marker.bindPopup(
            markerPopup(vehicle, location)
        );
    }

    for (
        const [id, marker]
        of STATE.markers.dashboard
    ) {
        if (!activeIds.has(id)) {
            marker.remove();

            STATE.markers.dashboard.delete(id);
        }
    }

    if (
        coordinates.length &&
        forceCenter
    ) {
        if (coordinates.length === 1) {
            map.setView(
                coordinates[0],
                CONFIG.MAP_ZOOM
            );

        } else {
            map.fitBounds(
                coordinates,
                {
                    padding: [30, 30],
                    maxZoom: CONFIG.MAP_ZOOM
                }
            );
        }
    }

    setText(
        "dashboardMapStatus",

        coordinates.length
            ? `${coordinates.length} lokasi tersedia`
            : "Belum ada lokasi valid"
    );

    refreshMapSize("dashboard");
}

/* =====================================================
   19. LIVE TRACKING
   ===================================================== */

function renderLiveTracking() {
    if (STATE.currentPage !== "live") {
        return;
    }

    const vehicle = selectedVehicle();

    const location = currentReadings(STATE.locations.get(String(STATE.vehicleId)));

    setText(
        "liveVehicleName",
        vehicle
            ? vehicleName(vehicle)
            : "-"
    );

    setText(
        "liveSpeed",
        formatNumber(location?.speed)
    );

    setText(
        "liveDirection",
        formatNumber(location?.direction)
    );

    setText(
        "liveSatellites",
        formatNumber(location?.satellites)
    );

    setText(
        "liveVoltage",
        formatNumber(
            location?.externalVoltage,
            1
        )
    );

    setText(
        "liveBattery",
        formatNumber(location?.batteryLevel)
    );

    setText(
        "liveLastUpdate",
        formatDateTime(location?.timestamp)
    );

    setText(
        "liveCoordinates",

        location?.locationAvailable
            ? `${location.latitude.toFixed(6)}, ${location.longitude.toFixed(6)}`
            : "Lokasi belum tersedia"
    );

    setText(
        "liveConnectionStatus",

        location?.online === true
            ? "GPS Online"
            : location?.online === false
                ? "Offline — lokasi terakhir"
                : linkLabel(location)
    );

    setDisabled(
        "googleMapsButton",
        !location?.locationAvailable
    );

    setDisabled(
        "shareLocationButton",
        !location?.locationAvailable
    );

    const map = initMap(
        "live",
        "liveMap"
    );

    if (!map) {
        return;
    }

    const id = String(STATE.vehicleId);

    for (
        const [markerId, marker]
        of STATE.markers.live
    ) {
        if (
            markerId !== id ||
            !location?.locationAvailable
        ) {
            marker.remove();

            STATE.markers.live.delete(markerId);
        }
    }

    if (!location?.locationAvailable) {
        refreshMapSize("live");
        return;
    }

    const position = [
        location.latitude,
        location.longitude
    ];

    let marker =
        STATE.markers.live.get(id);

    if (!marker) {
        marker = L.marker(
            position,
            {
                icon: markerIcon(location)
            }
        ).addTo(map);

        STATE.markers.live.set(
            id,
            marker
        );

        map.setView(
            position,
            CONFIG.MAP_ZOOM
        );

    } else {
        marker.setLatLng(position);

        marker.setIcon(
            markerIcon(location)
        );

        if (STATE.autoFollow) {
            map.panTo(position);
        }
    }

    marker.bindPopup(
        markerPopup(vehicle, location)
    );

    refreshMapSize("live");
}

function getGoogleMapsUrl() {
    const location =
        STATE.locations.get(
            String(STATE.vehicleId)
        );

    if (!location?.locationAvailable) {
        return null;
    }

    return (
        "https://www.google.com/maps/search/?api=1&query=" +
        encodeURIComponent(
            `${location.latitude},${location.longitude}`
        )
    );
}

function openGoogleMaps() {
    const url = getGoogleMapsUrl();

    if (!url) {
        return;
    }

    window.open(
        url,
        "_blank",
        "noopener,noreferrer"
    );
}

async function shareLocation() {
    const url = getGoogleMapsUrl();

    if (!url) {
        return;
    }

    const vehicle = selectedVehicle();

    const location =
        STATE.locations.get(
            String(STATE.vehicleId)
        );

    const text =
        `Lokasi terakhir ${vehicleName(vehicle)}\n` +
        `${formatDateTime(location.timestamp)} WIB\n` +
        url;

    try {
        if (navigator.share) {
            await navigator.share({
                title: "SAGAR TRACK",
                text
            });

        } else if (navigator.clipboard) {
            await navigator.clipboard.writeText(
                text
            );

            toast(
                "Lokasi disalin",
                "Tautan lokasi siap dibagikan.",
                "success"
            );

        } else {
            window.prompt(
                "Salin tautan lokasi:",
                text
            );
        }

    } catch (error) {
        if (error.name !== "AbortError") {
            toast(
                "Gagal membagikan",
                "Silakan gunakan Google Maps.",
                "warning"
            );
        }
    }
}

/* =====================================================
   20. DISTANCE CALCULATION
   ===================================================== */

function distanceKm(a, b) {
    const radians =
        degrees => degrees * Math.PI / 180;

    const lat1 = radians(a.latitude);
    const lat2 = radians(b.latitude);

    const dLat = lat2 - lat1;

    const dLng = radians(
        b.longitude - a.longitude
    );

    const value =
        Math.sin(dLat / 2) ** 2 +

        Math.cos(lat1) *
        Math.cos(lat2) *
        Math.sin(dLng / 2) ** 2;

    return (
        6371 * 2 *
        Math.asin(
            Math.sqrt(
                Math.min(1, value)
            )
        )
    );
}

let distanceRequest=0;
function clearDistance(){
    distanceRequest++;
    setText('phoneDistance','—');
    setText('dashboardDistance','Tekan Cek Jarak Saya untuk mengukur jarak garis lurus.');
    setText('distanceTime','');
}
function currentPoint(){
    const point=STATE.locations.get(String(STATE.vehicleId));
    return point?.locationAvailable?point:null;
}
async function copyPoint(){
    const p=currentPoint();
    if(!p)return toast('Koordinat belum tersedia','Tunggu posisi GPS yang valid.','warning');
    const text=p.latitude.toFixed(6)+', '+p.longitude.toFixed(6);
    try{
        await navigator.clipboard.writeText(text);
        toast('Koordinat disalin',text,'success');
    }catch{
        window.prompt('Salin koordinat terakhir',text);
    }
}
function locatePhone(){
    clearDistance();
    if(!currentPoint())return toast('Lokasi kendaraan belum tersedia','Tidak dapat menghitung jarak.','warning');
    if(!navigator.geolocation)return toast('Lokasi tidak didukung','Periksa browser perangkat.','warning');
    const request=distanceRequest;
    const id=STATE.vehicleId;
    const valid=()=>request===distanceRequest&&id===STATE.vehicleId;
    for(const key of ['phoneDistance','dashboardDistance'])setText(key,'Mencari lokasi…');
    function fail(err){
        if(!valid())return;
        clearDistance();
        toast('Lokasi belum tersedia',err?.code===1?'Izinkan akses lokasi di browser.':'Periksa GPS dan coba kembali.','warning');
    }
    try{
        navigator.geolocation.getCurrentPosition(pos=>{
            if(!valid())return;
            const point=currentPoint();
            if(!point){clearDistance();return;}
            const km=distanceKm(pos.coords,point);
            const label=km<1?formatNumber(km*1000)+' m':formatNumber(km,2)+' km';
            const note='Diukur '+formatDateTime(nowSeconds())+' · Posisi kendaraan '+formatDateTime(point.timestamp)+' · Akurasi perangkat ±'+formatNumber(pos.coords.accuracy)+' m';
            setText('dashboardDistance','Jarak garis lurus '+label+' · '+note);
            setText('phoneDistance',label);
            setText('distanceTime',note);
            toast('Jarak garis lurus',label+' ke posisi terakhir kendaraan.','success');
        },fail,{enableHighAccuracy:true,timeout:15000,maximumAge:0});
    }catch(e){fail(e)}
}

/* =====================================================
   21. HISTORY NORMALIZATION
   ===================================================== */

function normalizeHistory(data) {
    const messages = getArray(
        data,
        "messages",
        "history",
        "points"
    );

    return messages.map(message => {
        const latitude = numberOrNull(
            firstDefined(
                message["position.latitude"],
                message.latitude
            )
        );

        const longitude = numberOrNull(
            firstDefined(
                message["position.longitude"],
                message.longitude
            )
        );

        const timestamp = numberOrNull(
            message.timestamp
        );

        return {
            latitude,
            longitude,
            timestamp,

            valid: booleanOrNull(
                firstDefined(
                    message["position.valid"],
                    message.gps_valid
                )
            ),

            speed: numberOrNull(
                firstDefined(
                    message["position.speed"],
                    message.speed
                )
            ),

            ignition: booleanOrNull(
                firstDefined(
                    message["engine.ignition.status"],
                    message.ignition
                )
            )
        };

    }).filter(
        point =>
            point.valid !== false &&
            point.timestamp !== null &&

            validCoordinates(
                point.latitude,
                point.longitude
            )

    ).sort(
        (a, b) =>
            a.timestamp - b.timestamp
    );
}

/* =====================================================
   22. HISTORY FILTER
   ===================================================== */

function jakartaInputValue(date) {
    const parts =
        new Intl.DateTimeFormat(
            "en-CA",
            {
                timeZone: CONFIG.TIMEZONE,

                year: "numeric",
                month: "2-digit",
                day: "2-digit",

                hour: "2-digit",
                minute: "2-digit",

                hourCycle: "h23"
            }
        ).formatToParts(date);

    const values = {};

    for (const part of parts) {
        values[part.type] = part.value;
    }

    return (
        `${values.year}-${values.month}-${values.day}` +
        `T${values.hour}:${values.minute}`
    );
}

function initializeHistoryDates() {
    const end = new Date();

    const start = new Date(
        end.getTime() - 3600000
    );

    if (
        $("historyFrom") &&
        !$("historyFrom").value
    ) {
        $("historyFrom").value =
            jakartaInputValue(start);
    }

    if (
        $("historyTo") &&
        !$("historyTo").value
    ) {
        $("historyTo").value =
            jakartaInputValue(end);
    }
}

function parseJakartaDate(value) {
    if (!value) {
        return NaN;
    }

    return Math.floor(
        new Date(value + "+07:00").getTime()
        / 1000
    );
}

async function loadHistory(event) {
    event?.preventDefault();

    if (!STATE.vehicleId) {
        return;
    }

    const from = parseJakartaDate(
        $("historyFrom")?.value
    );

    const to = parseJakartaDate(
        $("historyTo")?.value
    );

    if (
        !Number.isFinite(from) ||
        !Number.isFinite(to) ||
        from >= to
    ) {
        showMessage(
            "historyMessage",
            "Rentang waktu tidak valid."
        );

        return;
    }

    if (to - from > 86400) {
        showMessage(
            "historyMessage",
            "Maksimal 24 jam per permintaan riwayat."
        );

        return;
    }

    const generation =
        STATE.sessionGeneration;

    const selection =
        STATE.selectionGeneration;

    stopPlayback();
    clearHistory();

    hideMessage("historyMessage");

    setDisabled(
        "historySearchButton",
        true
    );

    try {
        const query =
            new URLSearchParams({
                from: String(from),
                to: String(to),
                count: "1000"
            });

        const data = await api(
            vehiclePath("history") +
            "?" + query.toString()
        );

        if (
            generation !== STATE.sessionGeneration ||
            selection !== STATE.selectionGeneration
        ) {
            return;
        }

        STATE.history.points =
            normalizeHistory(data);

        STATE.history.index = 0;

        renderHistory();

        const rawCount = getArray(
            data,
            "messages",
            "history",
            "points"
        ).length;

        if (rawCount >= 1000) {
            showMessage(
                "historyMessage",
                "Batas 1.000 pesan tercapai. Persempit rentang waktu agar riwayat lebih lengkap.",
                "warning"
            );
        }

    } catch (error) {
        if (error.status === 401) {
            handleError(error);
        } else {
            showMessage(
                "historyMessage",
                friendlyError(error)
            );
        }

    } finally {
        setDisabled(
            "historySearchButton",
            false
        );
    }
}

/* =====================================================
   23. HISTORY ROUTE
   ===================================================== */

function clearHistory() {
    STATE.history.points = [];
    STATE.history.index = 0;

    STATE.history.route?.remove();
    STATE.history.marker?.remove();

    STATE.history.route = null;
    STATE.history.marker = null;

    [
        "historyDistance",
        "historyDuration",
        "historyMaxSpeed",
        "historyAvgSpeed",
        "historyPointCount",
        "playbackTime"
    ].forEach(
        id => setText(id, "-")
    );

    if ($("playbackSlider")) {
        $("playbackSlider").value = 0;
        $("playbackSlider").max = 0;
    }
}

function renderHistory() {
    const points =
        STATE.history.points;

    setText(
        "historyPointCount",
        points.length
    );

    if (!points.length) {
        showMessage(
            "historyMessage",
            "Tidak ada titik GPS valid pada periode tersebut.",
            "info"
        );

        return;
    }

    let distance = 0;

    for (
        let index = 1;
        index < points.length;
        index++
    ) {
        distance += distanceKm(
            points[index - 1],
            points[index]
        );
    }

    const duration =
        points[points.length - 1].timestamp -
        points[0].timestamp;

    const speeds = points
        .map(point => point.speed)
        .filter(
            speed =>
                speed !== null &&
                speed >= 0
        );

    const maximum =
        speeds.length
            ? Math.max(...speeds)
            : null;

    const average =
        speeds.length
            ? speeds.reduce(
                (sum, speed) => sum + speed,
                0
            ) / speeds.length
            : null;

    setText(
        "historyDistance",
        `${formatNumber(distance, 2)} km`
    );

    setText(
        "historyDuration",
        formatDuration(duration)
    );

    setText(
        "historyMaxSpeed",
        `${formatNumber(maximum)} km/jam`
    );

    setText(
        "historyAvgSpeed",
        `${formatNumber(average, 1)} km/jam`
    );

    const map = initMap(
        "history",
        "historyMap"
    );

    if (!map) {
        return;
    }

    STATE.history.route?.remove();
    STATE.history.marker?.remove();

    const coordinates = points.map(
        point => [
            point.latitude,
            point.longitude
        ]
    );

    STATE.history.route =
        L.polyline(
            coordinates,
            {
                color: "#2563eb",
                weight: 4,
                opacity: 0.9
            }
        ).addTo(map);

    STATE.history.marker =
        L.marker(
            coordinates[0]
        ).addTo(map);

    if (coordinates.length === 1) {
        map.setView(
            coordinates[0],
            CONFIG.MAP_ZOOM
        );

    } else {
        map.fitBounds(
            coordinates,
            {
                padding: [25, 25],
                maxZoom: 17
            }
        );
    }

    if ($("playbackSlider")) {
        $("playbackSlider").max =
            points.length - 1;

        $("playbackSlider").value = 0;
    }

    updatePlaybackPosition(0);

    refreshMapSize("history");
}

/* =====================================================
   24. HISTORY PLAYBACK
   ===================================================== */

function updatePlaybackPosition(index) {
    const points =
        STATE.history.points;

    if (!points.length) {
        return;
    }

    index = Math.max(
        0,
        Math.min(
            points.length - 1,
            Math.floor(Number(index) || 0)
        )
    );

    STATE.history.index = index;

    const point = points[index];

    STATE.history.marker?.setLatLng([
        point.latitude,
        point.longitude
    ]);

    if ($("playbackSlider")) {
        $("playbackSlider").value = index;
    }

    setText(
        "playbackTime",
        formatDateTime(point.timestamp)
    );

    setText(
        "playbackSpeedValue",
        `${formatNumber(point.speed)} km/jam`
    );

    setText(
        "playbackProgress",
        `${index + 1} / ${points.length}`
    );
}

function playHistory() {
    if (
        !STATE.history.points.length ||
        STATE.history.playing
    ) {
        return;
    }

    if (
        STATE.history.index >=
        STATE.history.points.length - 1
    ) {
        updatePlaybackPosition(0);
    }

    STATE.history.playing = true;

    setText(
        "playbackStatus",
        "Memutar"
    );

    function next() {
        if (!STATE.history.playing) {
            return;
        }

        const index =
            STATE.history.index + 1;

        if (
            index >=
            STATE.history.points.length
        ) {
            stopPlayback();
            return;
        }

        updatePlaybackPosition(index);

        STATE.history.timer = setTimeout(
            next,

            700 / STATE.history.speed
        );
    }

    next();
}

function pausePlayback() {
    clearTimeout(STATE.history.timer);

    STATE.history.timer = null;
    STATE.history.playing = false;

    setText(
        "playbackStatus",
        "Dijeda"
    );
}

function stopPlayback(reset = false) {
    clearTimeout(STATE.history.timer);

    STATE.history.timer = null;
    STATE.history.playing = false;

    if (reset) {
        updatePlaybackPosition(0);
    }

    setText(
        "playbackStatus",
        "Berhenti"
    );
}

/* =====================================================
   25. VEHICLE SETTINGS
   ===================================================== */

async function loadVehicleSettings() {
    resetEditors();
    const revision=settingsRevision;
    if (!STATE.vehicleId) {
        return;
    }

    const generation =
        STATE.sessionGeneration;

    const selection =
        STATE.selectionGeneration;

    const data = await api(
        vehiclePath("settings")
    );

    if (
        generation !== STATE.sessionGeneration ||
        selection !== STATE.selectionGeneration
    ) {
        return;
    }

    if(revision!==settingsRevision) return;
    STATE.vehicleSettings =
        data.settings ||
        data.data ||
        data;

    renderTrackingModes();
    renderEditors();
    pollTimer();
}

function renderTrackingModes() {
    const tracking =
        STATE.vehicleSettings?.tracking_modes ||
        {};

    document.querySelectorAll("[data-tracking-mode] small").forEach(el=>{
        const mode=el.parentElement.dataset.trackingMode;
        if(mode!=="auto" && mode!=="custom") el.textContent=formatInterval(tracking[mode+"_interval"]);
    });
    const active =
        tracking.active_mode || null;

    $$("[data-tracking-mode]").forEach(
        button => {
            button.classList.toggle(
                "active",

                button.dataset.trackingMode ===
                    active
            );

            button.disabled = true;
        }
    );

    setText(
        "activeTrackingMode",
        active
            ? active.toUpperCase()
            : "-"
    );

    paintTimer();
}
let timerBusy=false, timerState=null, timerSeq=0, timerClock=false, timerOffset=0;
const modeNames={auto:'Auto',max:'Max',normal:'Normal',medium:'Medium',custom:'Custom',quick:'Quick'};
function pairLabel(a,b){return a==null?'Belum dibaca':'ON '+a+' dtk · OFF '+b+' dtk'}
let powerEngine=null;
function paintEngine(){
    const e=powerEngine,mode=e?.mode||'off';
    const quick=!!timerState?.expires;
    const pending=timerBusy||timerState?.phase==='pending';
    const auto=STATE.vehicleSettings?.tracking_modes?.active_mode==='auto';
    const p=STATE.vehicleSettings?.power_settings;
    const ready=p?.auto_enabled&&p?.power_saving_enabled&&timerClock&&timerState;
    const enabled=mode!=='off';
    setText('energyMode',!enabled?'Nonaktif':quick?'Dijeda • Quick':mode==='live'?'Otomatis':'Pratinjau');
    if(enabled&&mode==='preview'&&!auto)setText('energyHint','Pratinjau tanpa perintah. Terapkan AUTO sebelum mengaktifkan otomatisasi.');
    else setText('energyHint','Matikan menghentikan otomatisasi dan mempertahankan interval terakhir.');
    $('energyMode').dataset.state=quick?'pause':mode;
    setText('energyReason',enabled?(e.reason||'Menunggu data'):'—');
    setText('energyPair',enabled&&e.proposed_on?pairLabel(e.proposed_on,e.proposed_off):'—');
    const time=x=>new Date(x*1000).toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta'});
    setText('energyTime',enabled&&e.evaluated?time(e.evaluated)+' WIB':'—');
    setText('energySince',enabled&&e.since?(e.ignition?'ON':'OFF')+' sejak '+new Date(e.since*1000).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}):'—');
    setText('energyNote',enabled?(quick?'Menunggu pemulihan Quick.':!timerClock?'Cron belum terdeteksi.':e.note):!auto?'Pratinjau tersedia. Untuk otomatisasi, terapkan AUTO dahulu.':!ready?'Periksa Cron, Auto dan Hemat daya.':'Pratinjau menghitung interval tanpa mengubah GPS.');
    setText('energyWarning',p?.ignition_off_interval>p?.park_10min_interval?
        'Interval OFF awal '+p.ignition_off_interval+' dtk akan turun menjadi '+p.park_10min_interval+' dtk setelah 10 menit.':'');
    for(const key of ['preview','live','off']){
        const b=$('energy-'+key);
        b.disabled=pending||quick||(key==='live'&&!auto)||mode===key||(key!=='off'&&(!ready||quick));
        b.onclick=()=>switchEngine(key);
    }
}
async function switchEngine(mode){
    if(timerBusy)return;
    const prompt=mode==='live'?'Aktifkan perubahan otomatis TIMER pada TRACK-NMAX tiap kali target berubah?':
        'Hentikan perubahan otomatis? Interval yang sudah diterapkan tetap berlaku.';
    if((mode==='live'||powerEngine?.mode==='live')&&!confirm(prompt))return;
    const selection=STATE.selectionGeneration,session=STATE.sessionGeneration;
    timerBusy=true;timerSeq++;paintTimer();
    try{
        await api(vehiclePath('power-engine'),{method:'POST',body:{mode}});
    }catch(err){
        if(selection===STATE.selectionGeneration&&session===STATE.sessionGeneration){
            toast('Pengaturan daya',err.message,'error');
            setText('timerNote',err.message);
        }
    }finally{timerBusy=false;await pollTimer();paintTimer()}
}

function paintTimer(){
    paintEngine();
    const r=timerState, quick=!!r?.expires, pending=timerBusy||r?.phase==='pending';
    const disabled=pending||!STATE.vehicleSettings?.tracking_modes||!r;
    const phases={verified:'Sesuai hasil TIMER#',read:'Sudah dibaca',pending:'Menunggu GPS…',failed:'Pembacaan gagal',uncertain:'Perlu baca ulang',mismatch:'Berbeda dari target',restore_pending:'Pemulihan tertunda',unknown:'Belum disinkronkan'};
    setText('actualTrackingInterval',pairLabel(r?.actual_on,r?.actual_off));
    setText('desiredTrackingInterval',r?.target_on?pairLabel(r.target_on,r.target_off):'—');
    setText('trackingCommandStatus',timerBusy?'Menunggu GPS…':phases[r?.phase]||'Belum disinkronkan');
    setText('timerDate',r?.checked?'Dibaca '+new Date(r.checked*1000).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB':'Belum ada hasil TIMER#');
    $$('[data-tracking-mode]').forEach(b=>{b.disabled=disabled||quick; b.onclick=()=>executeTimer(b.dataset.trackingMode)});
    $('syncTimer').disabled=pending||!STATE.vehicleSettings;
    $('syncTimer').onclick=()=>executeTimer('sync');
    $('quickTrackingButton').disabled=disabled||(!quick&&!timerClock);
    $('quickTrackingButton').textContent=quick?'Pulihkan sekarang':'Quick Tracking';
    $('quickTrackingButton').onclick=()=>executeTimer(quick?'restore':'quick');
    const left=Math.max(0,Math.ceil((r?.expires||0)-Date.now()/1000-timerOffset));
    const status=!quick?(timerClock?'Quick web · 5 detik selama web aktif. Setelah 60 detik tanpa sinyal web, Cron memulihkan mode sebelumnya.':'Quick menunggu Cron Cloudflare.'):
      !left?'Masa Quick habis · menunggu verifikasi pemulihan':
      r.webQuick?'Quick web · ON/OFF 5 detik · sisa sinyal web '+left+' dtk':
      'Quick berjangka · '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
    setText('quickTrackingStatus',status+(quick&&!timerClock?' · Cron tidak terdeteksi. Pulihkan manual.':''));
    const loc=STATE.locations?.get(String(STATE.vehicleId));
    const times=loc?.fixTimes||[];
    const aligned=times.length===4&&times.every(t=>Number.isFinite(t)&&t>0)&&Math.max(...times)-Math.min(...times)<=5;
    const age=aligned?Math.floor(Date.now()/1000+timerOffset-Math.min(...times)):null;
    const fresh=aligned&&loc?.locationAvailable&&loc?.gpsValid&&loc?.online===true&&age>=-2&&age<=5;
    const detail=quick?(fresh?'Posisi dan kecepatan terbaru':'Menunggu posisi dan kecepatan baru')+
      (loc?.timestamp?' · Posisi '+formatDateTime(loc.timestamp)+' WIB':'')+(age!=null&&age>=0?' · Usia data '+age+' dtk':''):'';
    setText('quickFix',detail);
    setText('liveQuick',quick?status+' · '+detail:'');
    for(const id of ['quickFix','liveQuick']){
      $(id).hidden=!quick;$(id).dataset.fresh=String(!!fresh);
    }
}
async function pollTimer(){
    if(!STATE.vehicleId||timerBusy||!STATE.vehicleSettings) return;
    const seq=++timerSeq,selection=STATE.selectionGeneration,session=STATE.sessionGeneration;
    try{
        const data=await api(vehiclePath('timer'));
        if(seq!==timerSeq||selection!==STATE.selectionGeneration||session!==STATE.sessionGeneration)return;
        if(!data.success||!data.server_time)throw Error('Periksa versi Worker.');
        timerState=data.timer||{phase:'unknown'};
        powerEngine=data.engine;
        timerClock=data.clock;
        timerOffset=data.server_time-Date.now()/1000;
        paintTimer();
    }catch(err){
        if(seq===timerSeq){
            timerClock=false;
            paintTimer();
            setText('timerNote','Status belum diperbarui. Periksa Worker dan migrasi D1.');
        }
    }
}
async function executeTimer(op){
    if(timerBusy||!STATE.vehicleSettings)return;
    const {tracking_modes:t,power_settings:p}=STATE.vehicleSettings;
    const x=op==='quick'?5:t[op+'_interval'];
    const pair=op==='custom'?[t.custom_on_interval,t.custom_off_interval]:op==='auto'?[p?.ignition_on_interval,p?.ignition_off_interval]:[x,x];
    if(op!=='sync'&&!confirm(op==='restore'?'Pulihkan mode sebelumnya? AUTO menyesuaikan kondisi terbaru.':
        (powerEngine?.mode && powerEngine.mode!=='off' && op!=='quick'?'Otomasi daya akan dimatikan. ':'')+'Terapkan '+modeNames[op]+' ke GPS TRACK-NMAX?\n'+pairLabel(...pair)+(op==='quick'?' hingga dipulihkan atau 60 detik tanpa sinyal web. Cron memulihkan pada pemeriksaan berikutnya. Konsumsi aki dan data dapat meningkat.':'')))return;
    const sel=STATE.selectionGeneration,session=STATE.sessionGeneration;
    const same=()=>sel===STATE.selectionGeneration&&session===STATE.sessionGeneration;
    timerBusy=true;timerSeq++;paintTimer();setText('timerNote','Menghubungi EC33…');
    try{
        const result=await api(vehiclePath('timer'),{method:'POST',body:{op:op==='quick'?'quickHold':op,expected:[...pair,0]},timeout:75000});
        if(!same())return;
        if(result.match&&modeNames[op]&&op!=='quick'){
            t.active_mode=op;
            renderTrackingModes();
        }
        setText('timerNote',!result.match?'Nilai GPS berbeda dari target.':op==='sync'?'Interval dibaca dari GPS.':result.changed?'Interval terverifikasi.':'Interval sudah sesuai. Tidak perlu menulis ulang.');
    }catch(e){
        if(same()){
            setText('timerNote',e.message);
            if(e.status===401)handleError(e);
        }
    }finally{timerBusy=false;paintTimer();await pollTimer();if(same()&&op==='quick'&&typeof refreshLocations==='function')refreshLocations().catch(handleError)}
}
let timerCounter=0,webPulsing=false,lastPulse=0,quickRefresh=0;
async function webPulse(closing=false){
    const r=timerState;
    if(!r?.webQuick||timerBusy||webPulsing||!getSession()||!STATE.vehicleId)return;
    if(r.expires<=Date.now()/1000+timerOffset)return;
    const expected=r.expires;
    webPulsing=true;lastPulse=Date.now();
    try{
        const result=await api(vehiclePath('timer'),{method:'POST',body:{op:'webPulse',expected},timeout:8000,keepalive:closing});
        if(timerState===r&&r.expires===expected){
            r.expires=result.expires;timerOffset=result.server_time-Date.now()/1000;paintTimer();
        }
    }catch{if(!closing&&timerState===r)await pollTimer()}
    finally{webPulsing=false}
}
if(typeof window!=='undefined')window.addEventListener('pagehide',()=>webPulse(true));
setInterval(()=>{
    if(!STATE.vehicleSettings||!getSession())return;
    const quick=!!timerState?.expires;
    if(timerState?.webQuick&&Date.now()-lastPulse>=15000)webPulse();
    if(document.hidden)return;
    const visible=['dashboard','live','security'].includes(STATE.currentPage);
    if(quick&&visible){
        paintTimer();
        if(Date.now()-quickRefresh>=5000){
          quickRefresh=Date.now();refreshLocations().catch(handleError);
        }
    }
    if(!visible&&!quick)return;
    if(++timerCounter>=(quick||timerState?.phase==='pending'?10:powerEngine?.mode&&powerEngine.mode!=='off'?20:60)){
        timerCounter=0;if(!webPulsing)pollTimer();
    }
},1000);

const alertNames = {
 daily_report:"Laporan harian · 23.59 WIB",
 flespi_login:"Pengingat login flespi",flespi_api:"Gangguan akses API flespi",
 sim_changed:"Kartu SIM berbeda",
 external_voltage_critical:"Tegangan aki kritis", external_voltage_low:"Tegangan aki rendah",
 relay_simulation:'Simulasi relay',parking_escalation:'Perpindahan berlanjut',trip_summary:"Ringkasan perjalanan",geofence_enter:"Masuk area",geofence_exit:"Keluar area", gps_command_failed:"Perintah GPS gagal",
 gps_offline:"GPS terputus",gps_online:"GPS terhubung",ignition_off:"Kontak mati",ignition_on:"Kontak menyala",
 internal_battery_critical:"Baterai internal kritis",internal_battery_low:"Baterai internal rendah",
 overspeed:"Melebihi batas kecepatan",package_expiry:"Paket akan berakhir",power_cut:"Daya terputus",
 power_cut_displacement:"Berpindah saat daya terputus",power_restored:"Daya tersambung kembali",
 quota_critical:"Kuota kritis",quota_low:"Kuota rendah",relay_failed:"Relay gagal",
 relay_locked:"Relay terkunci",relay_unlocked:"Relay terbuka",sim_expiry:"Masa aktif SIM berakhir",
 suspicious_motion:"Gerakan mencurigakan",tracking_interval_failed:"Perubahan interval gagal",
 tracking_mode_changed:"Mode tracking berubah",vibration:"Getaran"
};
const panels = {tracking_modes:"tracking",power_settings:"power",notification_settings:"alerts"};
let settingsRevision = 0;
function resetEditors(){
    powerEngine=null;timerState=null; timerClock=false; timerSeq++;
    setText("timerNote","");
    paintTimer();
    settingsRevision++;
    for(const tab of Object.values(panels)){
        const panel=document.querySelector('[data-settings-panel="'+tab+'"]');
        if(!panel) continue;
        panel.querySelectorAll("input,select,button").forEach(el=>{
            el.disabled=true;
            if(el.type==="checkbox") el.checked=false;
            else if(el.tagName!=="BUTTON") el.value="";
        });
        panel.querySelector("output").textContent="Menunggu data kendaraan…";
    }
    $("alertRows")?.replaceChildren();
}
function renderEditors(){
    const data=STATE.vehicleSettings;
    const revision=settingsRevision;
    if(String(data.vehicle_id)!==String(STATE.vehicleId)) return;
    for(const [section,tab] of Object.entries(panels)){
        const panel=document.querySelector('[data-settings-panel="'+tab+'"]');
        const output=panel.querySelector("output");
        const button=panel.querySelector("button");
        const current=data[section];
        if(!current || (tab==="alerts" && !current.length)){
            output.textContent="Data belum tersedia untuk kendaraan ini.";
            continue;
        }
        const rows=tab==="alerts"?current:[current];
        if(tab==="alerts"){
            $("alertRows").replaceChildren(...rows.map(row=>{
                const group=document.createElement("fieldset");
                group.innerHTML='<legend></legend><label><input type="checkbox" name="is_enabled"> Aktif</label><label><input type="checkbox" name="website_enabled"> Web</label><label><input type="checkbox" name="telegram_enabled"> Telegram</label><label>Jeda (detik) <input type="number" min="0" name="cooldown_seconds"></label>';
                group.querySelector("legend").textContent=Object.hasOwn(alertNames,row.notification_type)?alertNames[row.notification_type]:row.notification_type;
                if(row.notification_type==="daily_report")group.querySelector('[name="cooldown_seconds"]').parentElement.hidden=true;
                return group;
            }));
        }
        const groups=tab==="alerts"?Array.from(panel.querySelectorAll("fieldset")):[panel];
        const controls=Array.from(panel.querySelectorAll("input,select"));
        groups.forEach((group,i)=>group.querySelectorAll("input,select").forEach(el=>{
            el.disabled=false;
            if(el.type==="checkbox") el.checked=Number(rows[i][el.name])===1;
            else {
                el.required=true;
                el.value=el.name==="quick_interval"?5:rows[i][el.name]??"";
            }
        }));
        if(tab==="power"){
            const preset=$("hematPreset");
            preset.disabled=false;
            preset.onclick=()=>{
                if(button.disabled||revision!==settingsRevision)return;
                const values={auto_enabled:true,power_saving_enabled:true,ignition_on_interval:10,ignition_off_interval:120,
                    park_10min_interval:300,park_30min_interval:600,park_1hour_interval:1800,park_2hour_interval:1800,
                    low_voltage_interval:3600,critical_battery_interval:3600,power_cut_interval:300,suspicious_motion_interval:120};
                for(const el of controls)if(Object.hasOwn(values,el.name)){
                    if(el.type==="checkbox")el.checked=values[el.name];else el.value=values[el.name];
                }
                output.textContent="Pratinjau Hemat • ON 10 detik • Parkir 2, 5, 10, lalu 30 menit. Belum disimpan. Periksa nilai di atas.";
            };
        }
        button.disabled=false;
        output.textContent="";
        panel.oninput=()=>{output.textContent="Perubahan belum disimpan.";};
        button.onclick=async()=>{
            if(revision!==settingsRevision || button.disabled) return;
            if(controls.some(el=>!el.reportValidity())) return;
            const items=groups.map((group,i)=>{
                const obj=tab==="alerts"?{notification_type:rows[i].notification_type}:{};
                group.querySelectorAll("input,select").forEach(el=>{
                    obj[el.name]=el.type==="checkbox"?Number(el.checked):el.type==="number"?el.valueAsNumber:el.value;
                });
                return obj;
            });
            const values=tab==="alerts"?items:items[0];
            if(tab==="power" && (values.critical_voltage_threshold>=values.low_voltage_threshold ||
                values.critical_battery_percent>=values.low_battery_percent)){
                output.textContent="Ambang kritis harus lebih kecil dari ambang rendah.";
                return;
            }
            button.disabled=true;
            controls.forEach(el=>el.disabled=true);
            output.textContent="Menyimpan…";
            try{
                const saved=await api(vehiclePath("settings"),{method:"POST",body:{section,values}});
                if(revision!==settingsRevision) return;
                if(!saved.success || saved.section!==section || String(saved.vehicle_id)!==String(STATE.vehicleId))
                    throw new Error("Respons penyimpanan tidak sesuai.");
                items.forEach((item,i)=>Object.assign(rows[i],item));
                if(tab==="tracking"){
                    Object.assign(current,{command_status:"not_applied",desired_interval:null});
                    renderTrackingModes();
                }
                if(tab==="power"||tab==="tracking"){
                    powerEngine=null;
                    pollTimer();
                    output.textContent="Tersimpan. Otomasi daya nonaktif. Terapkan AUTO lalu aktifkan lagi dari Dashboard.";
                }else output.textContent="Tersimpan di D1.";
                toast("Pengaturan tersimpan","Preferensi kendaraan diperbarui di D1.","success");
            }catch(err){
                if(revision===settingsRevision){
                    output.textContent=err.message;
                    if(err.status===401) handleError(err);
                }
            }finally{
                if(revision===settingsRevision){
                    controls.forEach(el=>el.disabled=false);
                    button.disabled=false;
                }
            }
        };
    }
}
/* =====================================================
   26. SECURITY
   ===================================================== */

async function loadSecurity() {
    if (!STATE.vehicleId) {
        return;
    }

    const generation =
        STATE.sessionGeneration;

    const selection =
        STATE.selectionGeneration;

    const security=await api(vehiclePath("security"));
    if (
        generation !== STATE.sessionGeneration ||
        selection !== STATE.selectionGeneration
    ) {
        return;
    }

    STATE.securityEvents = getArray(
        security,
        "events",
        "security_events"
    );

    renderSecurity();
}

function renderSecurity() {
    const location = currentReadings(STATE.locations.get(String(STATE.vehicleId)));

    setText(
        "securityExternalVoltage",
        `${formatNumber(location?.externalVoltage, 1)} V`
    );

    setText(
        "securityBatteryLevel",
        `${formatNumber(location?.batteryLevel)}%`
    );



    renderEvents(
        "securityEventList",
        STATE.securityEvents,
        "Belum ada kejadian keamanan"
    );

}

function renderEvents(
    id,
    events,
    emptyTitle
) {
    const container = $(id);

    if (!container) {
        return;
    }

    container.replaceChildren();

    if (!events.length) {
        showEmpty(
            id,
            emptyTitle,
            "Data akan ditampilkan setelah tersedia."
        );

        return;
    }

    for (const event of events) {
        const severity =
            ["warning", "critical", "success"]
                .includes(event.severity)
                ? event.severity
                : "";

        const item = createElement(
            "div",
            "event-item"
        );

        const icon = createElement(
            "div",
            `event-icon ${severity}`,
            severity === "critical"
                ? "!"
                : "•"
        );

        const content = createElement(
            "div",
            "event-content"
        );

        content.append(
            createElement(
                "div",
                "event-title",

                event.title ||
                event.event_type ||
                event.action ||
                "Kejadian"
            ),

            createElement(
                "div",
                "event-description",

                event.description ||
                event.response_message ||
                event.command_status ||
                ""
            ),

            createElement(
                "div",
                "event-time",

                formatDateTime(
                    event.event_timestamp ||
                    event.created_at
                )
            )
        );

        item.append(icon, content);

        container.appendChild(item);
    }
}

/* =====================================================
   27. INTERNET AND QUOTA
   ===================================================== */

let simPending=false;
function showWatch(d){
    const s=d.sim_watch||{},has=!!d.sim_card&&!!d.sim_watch;
    const problem=s.status==='invalid'?'Balasan tidak memuat ICCID yang valid.':s.status==='unavailable'?'Pemeriksaan gagal. Cek koneksi GPS.':'';
    const title=s.changed?'Kartu berbeda • perlu konfirmasi':s.pending?'Kartu pertama terdeteksi':s.code?'Kartu sesuai acuan':'Belum diperiksa';
    setText('simNotice',has?[title,problem].filter(Boolean).join(' · '):'Periksa versi Worker dan data SIM.');
    setText('simSeen',s.code||'—');
    setText('simWhen',s.checked?formatDateTime(s.checked):'—');
    setText('simAuto',s.enabled?'Matikan cek otomatis':'Cek otomatis tiap 6 jam');
    setText('simAccept',s.changed?'Konfirmasi ganti kartu':'Jadikan acuan');
    setText('simHelp',s.pending?(s.hasPhone?'Nomor dari profil tersimpan akan dipulihkan.':s.changed?'Nomor baru belum diketahui. Isi nanti melalui SIM & Pengingat.':'Nomor boleh kosong. Konfirmasi hanya jika ini kartu kamu.'):'Nomor dapat diisi melalui SIM & Pengingat.');
    $('simAccept').hidden=!s.pending;
    for(const [key,op] of [['simScan','scan'],['simAuto','monitor'],['simAccept','accept']]){
        const btn=$(key);
        btn.disabled=!has||simPending||s.busy||(op==='accept'&&s.status!=='ok');
        btn.onclick=async()=>{
            if(simPending||STATE.internet!==d)return;
            if(op==='monitor'&&!s.enabled&&!confirm('Izinkan Worker membaca PARAM# setiap 6 jam saat tersedia? Bila gagal, pemeriksaan diulang setelah 15 menit.'))return;
            if(op==='accept'&&!confirm(s.changed?
                'Ganti acuan ke '+s.code+'? Paket lama akan diarsipkan dan tidak aktif kembali otomatis. Riwayat pemakaian tetap tergabung. '+(s.hasPhone?'Nomor lama kartu ini dipulihkan.':'Nomor HP akan dikosongkan.') :
                'Gunakan kartu '+s.code+' sebagai acuan? Pastikan data SIM yang sudah ada memang milik kartu ini.'))return;
            const selection=STATE.selectionGeneration,session=STATE.sessionGeneration;
            simPending=true;quotaRead++;
            showWatch(d);setText('simNotice',op==='scan'?'Membaca PARAM#…':'Menyimpan…');
            try{
                await api(vehiclePath('sim-watch'),{method:'POST',body:{op,enabled:!s.enabled,revision:s.revision}});
            }catch(err){
                if(selection===STATE.selectionGeneration&&session===STATE.sessionGeneration)handleError(err);
            }finally{
                simPending=false;
                if(selection===STATE.selectionGeneration&&session===STATE.sessionGeneration)showWatch(d);
                if(STATE.vehicleId&&getSession())await loadInternet().catch(handleError);
            }
        };
    }
}

let quotaRead=0;
function clearQuota(){
    quotaRead++;
    showWatch({});
    $('quotaDialog')?.close();
    for(const id of ['adjustQuotaButton','addPackageButton','simEdit'])setDisabled(id,true);
    for(const id of ['quotaHeadline','quotaHint','quotaWarnings','simOperator','simPhoneNumber','simIccid','simActiveUntil','remainingQuota','quotaDataSource','packageList','dataUsageToday','dataUsageWeek','dataUsageMonth'])setText(id,'—');
    $('quotaBar').value=0;
    for(const id of ['netRaw','netOver','netMsgs','netSamples','netStart','netFeedback','netStatus'])setText(id,'—');
    $('netForm').dataset.edit='';$('netExtra').value='';$('netSave').disabled=true;
}
function quotaPanel(d){
    showWatch(d);
    const has=!!d.sim_card,active=(d.packages||[]).filter(p=>p.current);
    const alertText=(d.alerts||[]).join(' ');
    setText('quotaWarnings',!has?'SIM belum terdaftar.':alertText||'Tidak ada peringatan berdasarkan catatan saat ini.');
    setText('quotaHeadline',d.total_mb?formatNumber(d.remaining_quota_mb,3)+' MB · estimasi sisa':'Belum ada paket aktif');
    setText('quotaHint',alertText||(d.nearest?'Berakhir terdekat '+formatDateTime(d.nearest):'Catatan manual'));
    $('quotaBar').value=d.total_mb?100*d.remaining_quota_mb/d.total_mb:0;
    for(const [id,op] of [['simEdit','prefs'],['addPackageButton','add'],['adjustQuotaButton','balance']]){
        setDisabled(id,!has||!!d.sim_watch?.changed||(op==='balance'&&!active.length));
        $(id).onclick=()=>editQuota(op,d,active);
    }
}
function editQuota(op,d,active){
    if(STATE.internet!==d)return;
    quotaRead++;
    const dialog=$('quotaDialog'),form=$('quotaForm'),sim=d.sim_card,prefs=d.quota_settings;
    const f=n=>form.elements.namedItem(n),put=(n,v)=>{f(n).value=v??''};
    const dateValue=t=>t?new Date((t+25200)*1000).toISOString().slice(0,16):'';
    const selection=STATE.selectionGeneration,session=STATE.sessionGeneration;
    const current=()=>selection===STATE.selectionGeneration&&session===STATE.sessionGeneration;
    form.reset();
    setText('quotaError','');
    setText('quotaTitle',({prefs:'SIM dan pengingat',add:'Catat paket internet',balance:'Perbarui saldo paket'})[op]);
    form.querySelectorAll('fieldset').forEach(g=>{g.hidden=g.disabled=g.dataset.kind!==op});
    if(op==='prefs'){
        put('operator',sim.operator);put('phone',sim.phone_number);put('until',dateValue(sim.active_until));
        put('low',prefs.low_quota_percent);put('critical',prefs.critical_quota_percent);
        put('days',prefs.expiry_reminder_days);put('simdays',prefs.sim_expiry_reminder_days);
        f('warn').checked=!!prefs.quota_alert_enabled;f('expiry').checked=!!prefs.expiry_alert_enabled;
    }
    if(op==='balance'){
        f('pkg').replaceChildren(...active.map(x=>new Option((x.package_name||'Paket')+' • '+x.balance+' MB • #'+x.id,x.id)));
        f('pkg').onchange=()=>{const x=active.find(y=>y.id===Number(f('pkg').value));put('balance',x.balance);f('balance').max=x.quota_mb;};
        f('pkg').onchange();
    }
    const submit=$('quotaSave');
    submit.disabled=false;
    dialog.oncancel=e=>{if(submit.disabled)e.preventDefault()};
    $('quotaCancel').onclick=()=>{if(!submit.disabled)dialog.close()};
    form.onsubmit=async e=>{
        e.preventDefault();
        if(submit.disabled||!current())return;
        const str=n=>f(n).value.trim(),num=n=>Number(str(n)),time=n=>str(n)?Date.parse(str(n)+':00+07:00')/1000:null;
        const body={op,sim_id:sim.id};
        if(op==='add'){
            Object.assign(body,{name:str('pkgname'),kind:str('kind'),mb:num('mb'),price:num('price'),end:time('end')});
            if(body.kind==='replacement'&&active.length&&!confirm('Nonaktifkan semua paket lama dan catat paket pengganti?'))return;
        }else if(op==='balance'){
            const x=active.find(y=>y.id===num('pkg'));
            Object.assign(body,{pkg:x.id,rev:x.revision??0,debited:x.debited,kind:str('method'),mb:num('balance')});
            if(body.kind==='usage'&&body.mb>x.balance){setText('quotaError','Untuk kenaikan saldo, gunakan Koreksi saldo saja.');return}
            if(body.kind==='usage'&&!confirm('Catat selisih '+formatNumber(x.balance-body.mb,3)+' MB sebagai pemakaian hari ini?'))return;
        }else Object.assign(body,{operator:str('operator'),phone:str('phone'),until:time('until'),low:num('low'),critical:num('critical'),days:num('days'),simdays:num('simdays'),warn:Number(f('warn').checked),expiry:Number(f('expiry').checked)});
        submit.disabled=true;
        try{
            const saved=await api(vehiclePath('internet'),{method:'POST',body});
            if(!current())return;
            if(saved.success!==true||String(saved.vehicle_id)!==String(STATE.vehicleId))throw Error('Respons tidak sesuai.');
            dialog.close();clearQuota();
            toast('Tersimpan','Catatan kuota diperbarui.','success');
            await loadInternet().catch(handleError);
        }catch(err){
            if(current()){setText('quotaError',err.message);if(err.status===401)handleError(err)}
        }finally{if(current())submit.disabled=false}
    };
    dialog.showModal();
}

async function loadInternet() {
    const requestId=++quotaRead;
    if (!STATE.vehicleId) {
        return;
    }

    const generation =
        STATE.sessionGeneration;

    const selection =
        STATE.selectionGeneration;

    const data = await api(
        vehiclePath("internet")
    );

    if (
        generation !== STATE.sessionGeneration ||
        selection !== STATE.selectionGeneration
    ) {
        return;
    }

    if(requestId!==quotaRead)return;
    STATE.internet =
        data.internet ||
        data.data ||
        data;

    renderInternet();
}

function renderInternet() {
    const data = STATE.internet || {};
    quotaPanel(data);
    netRender(data);

    const sim =
        data.sim ||
        data.sim_card ||
        {};

    setText(
        "simOperator",
        sim.operator || "-"
    );

    setText(
        "simPhoneNumber",
        sim.phone_number || "Belum diisi"
    );

    setText(
        "simIccid",
        sim.iccid || "-"
    );

    setText(
        "simActiveUntil",
        formatDateTime(sim.active_until)
    );

    const remaining = numberOrNull(
        data.remaining_quota_mb
    );

    setText(
        "remainingQuota",

        remaining === null
            ? "—"
            : formatNumber(remaining, 3)
    );

    setText(
        "quotaDataSource",

        remaining === null
            ? "Belum ada saldo paket aktif"
            : "Estimasi dari "+formatNumber(data.total_mb,2)+" MB · "+(data.meter?.last?"Flespi + jaringan":"menunggu sampel")
    );

    const packages = getArray(
        data,
        "packages",
        "data_packages"
    );

    renderPackages(packages);

    const usage = getArray(
        data,
        "usage",
        "data_usage"
    );

    renderUsage(usage);
}

function renderPackages(packages) {
    const container =
        $("packageList");

    if (!container) {
        return;
    }

    container.replaceChildren();

    if (!packages.length) {
        showEmpty(
            "packageList",
            "Belum ada paket internet",
            "Paket akan ditampilkan setelah tercatat."
        );

        return;
    }

    for (const item of packages) {
        const card=STATE.internet;
        const row = createElement(
            "div",
            "package-item"
        );

        const content =
            createElement("div", "flex-1");

        content.append(
            createElement(
                "div",
                "package-name",

                (item.package_name || "Paket Internet")+" • #"+item.id
            ),

            createElement(
                "div",
                "package-detail",

                `${formatNumber(item.balance,3)} / ${formatNumber(item.quota_mb,2)} MB · ${formatMoney(item.price)}`
            ),

            createElement(
                "div",
                "package-detail",

                `Berakhir ${formatDateTime(item.expires_at)} · Acuan saldo ${formatDateTime(item.recorded_at||item.purchased_at)}`
            )
        );

        const expired =
            numberOrNull(item.expires_at) !== null &&
            Number(item.expires_at) <= nowSeconds();

        const active = !!item.current;

        row.append(
            content,

            makeBadge(
                expired
                    ? "Kedaluwarsa"
                    : active
                        ? "Aktif"
                        : "Tidak aktif",

                active
                    ? "online"
                    : "offline"
            )
        );

        if(active){
            const archive=createElement("button","btn btn-secondary","Arsipkan");
            archive.type="button";
            archive.onclick=async()=>{
                if(STATE.internet!==card||!confirm("Arsipkan paket #"+item.id+"? Saldo paket keluar dari total. Riwayat tetap ada. Tindakan ini tidak bisa dibatalkan lewat dashboard."))return;
                archive.disabled=true;
                try{
                    await api(vehiclePath("internet"),{method:"POST",body:{op:"archive",sim_id:card.sim_card.id,pkg:item.id}});
                    await loadInternet();
                }catch(err){archive.disabled=false;handleError(err)}
            };
            row.appendChild(archive);
        }
        container.appendChild(row);
    }
}

function renderUsage(usage) {
    const dateParts =
        new Intl.DateTimeFormat(
            "en-CA",
            {
                timeZone: CONFIG.TIMEZONE,
                year: "numeric",
                month: "2-digit",
                day: "2-digit"
            }
        ).formatToParts(new Date());

    const parts = {};

    for (const part of dateParts) {
        parts[part.type] = part.value;
    }

    const today =
        `${parts.year}-${parts.month}-${parts.day}`;

    const todayDate =
        new Date(today + "T00:00:00Z");

    const monday =
        new Date(todayDate);

    monday.setUTCDate(
        monday.getUTCDate() -
        ((monday.getUTCDay() + 6) % 7)
    );

    const weekStart =
        monday.toISOString().slice(0, 10);

    const monthStart =
        today.slice(0, 7) + "-01";

    function totalSince(start) {
        const rows = usage.filter(
            row =>
                row.usage_date >= start &&
                row.usage_date <= today
        );

        if (!rows.length) {
            return null;
        }

        return rows.reduce(
            (total, row) =>
                total +
                (
                    numberOrNull(
                        row.estimated_bytes
                    ) || 0
                ),
            0
        );
    }

    setText(
        "dataUsageToday",
        formatBytes(totalSince(today))
    );

    setText(
        "dataUsageWeek",
        formatBytes(totalSince(weekStart))
    );

    setText(
        "dataUsageMonth",
        formatBytes(totalSince(monthStart))
    );
}

/* =====================================================
   28. NOTIFICATIONS
   ===================================================== */

let tgBusy=false,tgRevision=0;
let fpSeq=0,fpSaving=false;
function resetFp(){
 fpSeq++;fpSaving=false;
 for(const id of ['fpInfo','fpDate','fpApi','fpFeedback'])setText(id,'');
 $('fpConfirm').disabled=true;
}
async function fpPanel(save=false){
 if(!STATE.vehicleId||fpSaving)return;
 if(save&&!confirm('Sudah berhasil masuk ke panel flespi? Jadwal dihitung ulang dari waktu konfirmasi sekarang.'))return;
 const seq=++fpSeq,id=STATE.vehicleId;
 fpSaving=save;
 if(save)$('fpConfirm').disabled=true;
 try{
   const d=await api(vehiclePath('flespi-watch'),save?{method:'POST',body:{op:'confirm'}}:{});
   if(seq!==fpSeq||id!==STATE.vehicleId)return;
   setText('fpInfo',d.confirmed?'Login dikonfirmasi · '+formatDateTime(d.confirmed)+' WIB':'Belum ada konfirmasi. Masuk ke flespi lalu konfirmasi di sini.');
   setText('fpDate',d.remind?'Pengingat H−4 · '+formatDateTime(d.remind)+' WIB — Jadwal 60 hari · '+formatDateTime(d.due)+' WIB':'');
   setText('fpApi',(d.api_ok?'API berhasil diakses · '+formatDateTime(d.api_ok)+' WIB':'Belum ada catatan akses API')+(d.gap>=1?' · Periksa akses Worker':''));
   $('fpConfirm').disabled=false;
   setText('fpFeedback',save?'Jadwal diperbarui.':'');
 }catch(e){if(seq===fpSeq){setText('fpFeedback',e.message);$('fpConfirm').disabled=!save}}
 finally{if(seq===fpSeq)fpSaving=false}
}

function resetTelegram(){
    resetFp();
    setText('lastReport','');setText('linkHistory','');setText('linkNotice','');
    tgRevision++;tgBusy=false;
    $('tgPair').hidden=true;
    $('tgLink').removeAttribute('href');setText('tgCode','');
    setText('tgInfo','Memuat koneksi…');setText('tgFeedback','');setText('tgHealth','');
    document.querySelectorAll('[data-tg]').forEach(b=>b.hidden=true);
}
async function telegramPanel(op=''){
    if(tgBusy)return;
    if(op==='enable'&&!confirm('Aktifkan pemeriksaan setiap menit dan kirim notifikasi TRACK-NMAX ke akun Telegram ini sesuai pengaturan?'))return;
    if(op==='test'&&!confirm('Kirim satu pesan uji ke akun Telegram yang ditampilkan?'))return;
    if(op==='unlink'&&!confirm('Putuskan koneksi Telegram dan hapus antrean pesan?'))return;
    const revision=++tgRevision;
    tgBusy=true;
    const buttons=document.querySelectorAll('[data-tg]');
    buttons.forEach(b=>{b.disabled=true;b.onclick=()=>telegramPanel(b.dataset.tg)});
    if(op)setText('tgFeedback','Memproses…');
    try{
        const d=await api('/api/telegram',op?{method:'POST',body:{op}}:{});
        if(revision!==tgRevision)return;
        if(op==='begin'){
            if(!/^https:\/\/t\.me\/\w+\?start=[a-f0-9]{48}$/.test(d.link))throw Error('Tautan bot tidak valid.');
            $('tgLink').href=d.link;setText('tgCode','/start '+d.code);
            $('tgPair').hidden=false;
            setText('tgFeedback','Tekan Start di Telegram, lalu kembali dan pilih Verifikasi.');
            $('tgVerify').hidden=false;$('tgUnlink').hidden=false;
            return;
        }
        if(!d.pending||d.paired){
            $('tgPair').hidden=true;$('tgLink').removeAttribute('href');setText('tgCode','');
        }
        const visible={begin:d.configured&&!d.paired,verify:d.pending,test:d.paired,
          enable:d.paired&&d.tested&&!d.enabled,pause:d.enabled,unlink:d.paired||d.pending||!d.configured};
        buttons.forEach(b=>b.hidden=!visible[b.dataset.tg]);
        setText('tgInfo',!d.configured?'Tambahkan secret TELEGRAM_BOT_TOKEN di Worker.':d.paired?
            d.account+' • '+(d.enabled?'Aktif':d.tested?'Siap diaktifkan':'Terhubung • kirim pesan uji'):
            d.pending?'Menunggu verifikasi • tautan berlaku 5 menit':'Belum terhubung');
        const labels={sent:'terkirim',failed:'gagal',pending:'menunggu',sending:'mengirim'};
        setText('tgHealth',[d.health,d.last_scan?'Evaluasi '+formatDateTime(d.last_scan):'',
            d.last?'Pesan terakhir '+(labels[d.last.state]||d.last.state):'',d.last?.note].filter(Boolean).join(' · '));
        if(op)setText('tgFeedback',({verify:'Periksa identitas akun sebelum mengirim pesan uji.',test:'Pesan uji dikirim. Pastikan pesan diterima sebelum mengaktifkan.',enable:'Pemantauan aktif.',pause:'Pemantauan dijeda.',unlink:'Koneksi diputus.'})[op]||'');
    }catch(err){
        if(revision===tgRevision){
            setText('tgFeedback',err.message);
            if(!op)setText('tgInfo','Periksa Worker v2.7.1 dan tabel Telegram.');
            if(err.status===401)handleError(err);
        }
    }finally{if(revision===tgRevision){tgBusy=false;buttons.forEach(b=>b.disabled=false)}}
}

let notifSeq=0;
async function loadNotifications() {
    const seq=++notifSeq;
    const generation =
        STATE.sessionGeneration;

    const data = await api(
        "/api/notifications"
    );

    if (
        generation !== STATE.sessionGeneration
    ) {
        return;
    }

    if(seq!==notifSeq)return;
    STATE.unreadTotal=data.unread;
    STATE.notifications = getArray(
        data,
        "notifications",
        "items"
    );

    renderNotifications();
    renderSummary();
}

function renderNotifications() {
    const unread = STATE.unreadTotal ??
        STATE.notifications.filter(
            notification =>
                booleanOrNull(
                    notification.is_read
                ) !== true
        ).length;

    setText(
        "notificationCount",
        unread
    );

    setHidden(
        "notificationDot",
        unread === 0
    );

    $('readAll').disabled=STATE.readBusy||!unread;
    if(unread&&!STATE.readBusy)setText('readNote','');
    const container =
        $("notificationList");

    if (!container) {
        return;
    }

    container.replaceChildren();

    if (!STATE.notifications.length) {
        showEmpty(
            "notificationList",
            "Belum ada notifikasi",
            "Pemberitahuan akan muncul setelah tersedia."
        );

        return;
    }

    for (
        const notification
        of STATE.notifications
    ) {
        const read =
            booleanOrNull(
                notification.is_read
            ) === true;

        const item = createElement(
            "div",

            "notification-item" +
            (read ? "" : " unread")
        );

        const content = createElement(
            "div",
            "notification-content"
        );

        content.append(
            createElement(
                "div",
                "notification-title",

                notification.title ||
                "Notifikasi"
            ),

            createElement(
                "div",
                "notification-message",

                notification.message || ""
            ),

            createElement(
                "div",
                "notification-time",

                formatDateTime(
                    notification.event_timestamp ||
                    notification.created_at
                )
            )
        );

        item.appendChild(content);

        if (!read) {
            const button = createElement(
                "button",
                "btn btn-secondary btn-sm",
                "Baca"
            );

            button.type = "button";

            button.addEventListener(
                "click",
                async () => {
                    button.disabled = true;

                    try {
                        await markNotificationRead(
                            notification.id
                        );

                    } catch (error) {
                        handleError(error);

                        button.disabled = false;
                    }
                }
            );

            item.appendChild(button);
        }

        container.appendChild(item);
    }
}

async function markNotificationRead(id) {
    await api(
        `/api/notifications/${encodeURIComponent(id)}/read`,
        {
            method: "POST"
        }
    );

    await loadNotifications();
}

/* =====================================================
   29. SETTINGS PAGE
   ===================================================== */

function renderAccountSettings() {
    setText(
        "accountUsername",
        STATE.user?.username || "-"
    );

    setText(
        "accountEmail",
        STATE.user?.email || "Belum diisi"
    );

    setText(
        "accountTimezone",
        CONFIG.TIMEZONE
    );

    setText(
        "settingsAppVersion",
        CONFIG.VERSION
    );

    const vehicle = selectedVehicle();

    setText(
        "settingsVehicleName",
        vehicle
            ? vehicleName(vehicle)
            : "-"
    );

    setText(
        "settingsDeviceId",
        vehicle?.flespi_device_id || "-"
    );

    setText(
        "settingsImei",
        vehicle?.imei || "-"
    );

    setText(
        "settingsDeviceModel",
        vehicle?.device_model || "-"
    );

    setText(
        "settingsFirmware",
        vehicle?.firmware || "-"
    );

    setText(
        "settingsServerHost",
        vehicle?.server_host || "-"
    );

    setText(
        "settingsServerPort",
        vehicle?.server_port || "-"
    );

    setText(
        "settingsApn",
        vehicle?.apn || "-"
    );
}

function switchSettingsTab(tab) {
    if (tab==="account" && STATE.user) listSessions();
    $$("[data-settings-tab]").forEach(
        button => {
            button.classList.toggle(
                "active",

                button.dataset.settingsTab === tab
            );
        }
    );

    $$("[data-settings-panel]").forEach(
        panel => {
            panel.hidden =
                panel.dataset.settingsPanel !== tab;
        }
    );
}

/* =====================================================
   30. PAGE NAVIGATION
   ===================================================== */

const PAGE_TITLES = {
    dashboard: "Dashboard",
    live: "Live Tracking",
    history: "Riwayat Perjalanan",
    security: "Keamanan",
    internet: "Internet & Kuota",
    daily: "Laporan harian",
    health: "Kesehatan",
    advanced: "Advanced Control",
    notifications: "Notifikasi",
    settings: "Pengaturan"
};

async function navigate(page) {
    if (
        !Object.prototype.hasOwnProperty.call(
            PAGE_TITLES,
            page
        )
    ) {
        page = "dashboard";
    }

    if (page !== "history") {
        stopPlayback();
    }

    if(STATE.currentPage==='advanced')acClose();
    STATE.currentPage = page;

    $$("[data-page]").forEach(
        section => {
            section.hidden =
                section.dataset.page !== page;
        }
    );

    $$("[data-nav]").forEach(
        button => {
            const active =
                button.dataset.nav === page;

            button.classList.toggle(
                "active",
                active
            );

            if (active) {
                button.setAttribute(
                    "aria-current",
                    "page"
                );
            } else {
                button.removeAttribute(
                    "aria-current"
                );
            }
        }
    );

    setText(
        "topbarTitle",
        PAGE_TITLES[page]
    );

    closeSidebar();

    window.scrollTo({
        top: 0,
        behavior: "instant"
    });

    await loadCurrentPageData();
}

async function loadCurrentPageData() {
    try {
        switch (STATE.currentPage) {

            case "dashboard":
                renderSummary();
                renderVehicleList();
                renderVehicleDetails();

                renderDashboardMap(true);

                await refreshLocations();

                if (STATE.vehicleId) {
                    await Promise.allSettled([
                        loadVehicleSettings(),
                        loadInternet()
                    ]);
                }

                break;

            case "live":
                renderLiveTracking();

                await refreshLocations();

                refreshMapSize("live");

                break;

            case "history":
                loadRides();
                initializeHistoryDates();

                initMap(
                    "history",
                    "historyMap"
                );

                refreshMapSize("history");

                break;

            case "security":
                await Promise.all([refreshPhysical(),nightPanel(),loadSecurity(),parkingPanel(),loadGuard("refresh"),zoneLoad(null,true)]);

                break;

            case "internet":
                await loadInternet();

                break;

            case "daily": await dailyLoad(); break;
            case "health": await hxLoad(); break;
            case "advanced": acInit();break;
            case "notifications":
                await Promise.all([telegramPanel(),loadNotifications(),fpPanel()]);

                break;

            case "settings":
                renderAccountSettings();
                renderVehicleManagement();

                await loadVehicleSettings();

                break;
        }

    } catch (error) {
        handleError(error);
    }
}

/* =====================================================
   31. AUTO REFRESH
   ===================================================== */

let lastQuotaRefresh=0;
function startAutoRefresh() {
    stopAutoRefresh();

    STATE.refreshTimer = setInterval(
        async () => {
            if (
                !getSession() ||
                document.hidden
            ) {
                return;
            }

            try {
                if (
                    ["dashboard", "live", "security"]
                        .includes(STATE.currentPage)
                ) {
                    if(!timerState?.expires)await refreshLocations();
                }

                if (
                    STATE.currentPage === "security"
                ) {
                    await Promise.all([refreshPhysical(),Date.now()-nightAt>60000?nightPanel():null,parkingPanel(),loadSecurity(),loadGuard()]);
                    if($("zoneForm").hidden)await zoneLoad();
                }

                if(["internet","dashboard"].includes(STATE.currentPage)&&!$("quotaDialog").open&&Date.now()-lastQuotaRefresh>60000){
                    lastQuotaRefresh=Date.now();
                    await loadInternet();
                }
                if(STATE.currentPage==="health" && Date.now()-hxLast>300000)await hxLoad();
                if(STATE.currentPage==="notifications")await Promise.all([telegramPanel(),fpPanel()]);
                await loadNotifications();

            } catch (error) {
                handleError(error);
            }
        },

        STATE.refreshSeconds * 1000
    );
}

function stopAutoRefresh() {
    clearInterval(STATE.refreshTimer);

    STATE.refreshTimer = null;
}

async function manualRefresh() {
    try {
        await loadCurrentPageData();

        toast(
            "Pembaruan selesai",
            "Permintaan pembaruan data telah diproses.",
            "info"
        );

    } catch (error) {
        handleError(error);
    }
}

/* =====================================================
   32. SIDEBAR
   ===================================================== */

function openSidebar() {
    $("sidebar")?.classList.add(
        "open"
    );

    $("sidebarOverlay")?.classList.add(
        "active"
    );

    $("mobileMenuButton")?.setAttribute(
        "aria-expanded",
        "true"
    );
}

function closeSidebar() {
    $("sidebar")?.classList.remove(
        "open"
    );

    $("sidebarOverlay")?.classList.remove(
        "active"
    );

    $("mobileMenuButton")?.setAttribute(
        "aria-expanded",
        "false"
    );
}

function toggleSidebar() {
    if (
        $("sidebar")?.classList.contains(
            "open"
        )
    ) {
        closeSidebar();
    } else {
        openSidebar();
    }
}

/* =====================================================
   33. FEATURES NOT YET ENABLED
   ===================================================== */

function unavailable(feature) {
    toast(
        feature,

        "Fitur belum diaktifkan pada backend. Tidak ada perubahan yang dikirim ke perangkat.",

        "info"
    );
}

function disablePendingControls() {
    [
        "addVehicleButton",

        "deleteVehicleButton",


        "quickTrackingButton",

        "savePowerSettingsButton",
        "saveVehicleSettingsButton",
        "saveNotificationSettingsButton",

        "addGeofenceButton",
        "addPackageButton",
        "adjustQuotaButton",

        "connectTelegramButton",
    ].forEach(
        id => setDisabled(id, true)
    );

    $$("[data-tracking-mode]").forEach(
        button => {
            button.disabled = true;
        }
    );
}

/* =====================================================
   34. EVENT BINDINGS
   ===================================================== */

let parkSeq=0,parkLoaded=false,parkBusy=false;
function resetParking(){
 parkSeq++;parkLoaded=false;parkBusy=false;
 $('parkForm').reset();$('parkSubmit').disabled=true;
 for(const k of ['towState','towCheck','towList','parkState','parkChecked','parkDetails','parkFeedback','securityPowerAlarm'])setText(k,'');
}
async function parkingPanel(save=false){
 if(!STATE.vehicleId||parkBusy)return;
 const body=save?{mode:$('parkMode').value,vibrationFilter:$('parkVib').value,radius:$('parkRadius').valueAsNumber}:null;
 if(save&&body.mode==='manual'&&!confirm('Mulai pemantauan dari posisi valid berikutnya? Mode manual tetap aktif saat berkendara sampai kamu mematikannya.'))return;
 const seq=++parkSeq;
 parkBusy=save;
 if(save)$('parkSubmit').disabled=true;
 try{
   const d=await api(vehiclePath('parking'),save?{method:'POST',body}:{});
   if(seq!==parkSeq)return;
   if(!parkLoaded||save){
     $('parkMode').value=d.mode;$('parkRadius').value=d.radius;$('parkVib').value=d.state.vibrationFilter||'pair';parkLoaded=true;
   }
   const s=d.state,box=$('parkDetails');
   const timeline=$('towList');
   timeline.replaceChildren();
   setText('towState',s.towStatus||'Menunggu evaluasi berikutnya');
   setText('towCheck',(d.checked?'Evaluasi terakhir · '+formatDateTime(d.checked):'Belum dievaluasi')+' · Radius '+(s.activeRadius||d.radius)+' m'+(s.distance!=null?' · Jarak terakhir '+s.distance+' m':''));
   for(const item of s.towLog||[]){
     const li=createElement('li');
     li.append(createElement('time','',formatDateTime(item.ts)),createElement('span','',item.label));
     timeline.append(li);
   }
   if(!s.towLog?.length)timeline.append(createElement('li','','Belum ada kejadian sejak pembaruan.'));

   setText('parkState',d.label+' · '+(s.activeRadius||d.radius)+' m'+(s.nightApplied?' · Mode malam':''));
   setText('parkChecked',d.checked?'Evaluasi terakhir · '+formatDateTime(d.checked):'Menunggu pemeriksaan Cron');
   setText('securityPowerAlarm',s.cut==null?'Belum ada data':(s.cut?'Daya putus':'Daya terhubung')+' · '+formatDateTime(s.powerTs));
   box.replaceChildren();
   function point(label,p){
     const row=createElement('p','',label+' · ');
     if(p){const link=createElement('a','',formatDateTime(p.ts)+' ↗');link.target='_blank';link.rel='noopener noreferrer';link.href='https://maps.google.com/?q='+p.lat+','+p.lon;row.append(link)}
     else row.append('Belum tersedia');
     box.append(row);
   }
   if(d.mode!=='off'){
     point('Acuan parkir',s.anchor);
     if(s.anchor&&s.distance!=null)box.append(createElement('p','','Jarak terakhir · '+s.distance+' m'));
   }
   point('Posisi terakhir',s.last);
   if(s.cutAt){
     box.append(createElement('strong','','Daya putus · '+formatDateTime(s.cutAt)));
     point('Sebelum putus',s.before);point('Setelah putus',s.after);
     if(s.restoredAt)box.append(createElement('p','','Daya kembali · '+formatDateTime(s.restoredAt)));
   }
   if(s.battery)box.append(createElement('p','','Baterai internal terakhir · '+s.battery.value+'% · '+formatDateTime(s.battery.ts)));
   box.append(createElement('p','',s.vibrationTs?'Data sensor getaran · '+formatDateTime(s.vibrationTs):'Perangkat belum melaporkan data getaran.'));
   if(s.vibRaw)box.append(createElement('p','','Getaran terakhir saat parkir · '+formatDateTime(s.vibRaw)+' · '+(s.vibNote||'Tercatat')));
   if(s.vibQuietUntil>d.checked)box.append(createElement('p','','Jeda getaran hingga '+formatDateTime(s.vibQuietUntil)));
   if(save)setText('parkFeedback',d.filterOnly?'Filter tersimpan. Acuan parkir tetap.':'Tersimpan. Acuan lama sudah direset.');
 }catch(e){if(seq===parkSeq)setText('parkFeedback',e.message)}
 finally{if(seq===parkSeq){parkBusy=false;$('parkSubmit').disabled=!parkLoaded}}
}

let zoneRows=[],zoneId=null,zoneSeq=0,zoneLayer=null,zoneDraft=null,zoneWriting=false;
function zoneReset(){
 zoneSeq++;zoneRows=[];zoneId=null;zoneWriting=false;
 zoneLayer?.remove();zoneLayer=null;zoneDraft?.remove();zoneDraft=null;
 $('zoneList').replaceChildren();$('zoneForm').reset();$('zoneForm').hidden=true;
 $('addGeofenceButton').disabled=true;setText('zoneCount','Zona saya');setText('zoneStatus','');
 if(STATE.maps.zones){STATE.maps.zones.remove();STATE.maps.zones=null;}
}
function zonePreview(focus=false){
 const map=STATE.maps.zones;
 zoneDraft?.remove();zoneDraft=null;
 if(!map||$('zoneForm').hidden)return;
 const a=$('zoneLat').valueAsNumber,b=$('zoneLon').valueAsNumber,r=$('zoneRadius').valueAsNumber;
 if(!validCoordinates(a,b)||!(r>=50&&r<=5000))return;
 zoneDraft=L.circle([a,b],{radius:r,color:'#ed9800',dashArray:'6 4',interactive:false}).addTo(map);
 if(focus)map.fitBounds(zoneDraft.getBounds(),{padding:[22,22],maxZoom:18});
}
function zonePoint(a,b,focus=false){
 $('zoneLat').value=a.toFixed(6);$('zoneLon').value=b.toFixed(6);zonePreview(focus);
}
function zoneEdit(z){
 if(zoneWriting)return;
 zoneId=z?.id??null;$('zoneForm').hidden=false;
 setText('zoneTitle',z?'Edit zona':'Tambah zona');
 setText('zoneHint','Klik peta untuk memilih pusat zona. Lingkaran oranye menunjukkan radius yang akan disimpan.');
 $('zoneName').value=z?.name||'';$('zoneRadius').value=z?.radius_meter||100;
 for(const [id,k] of [['zoneOn','is_active'],['zoneEnter','notify_enter'],['zoneExit','notify_exit']])$(id).checked=!!(z?.[k]??1);
 const p=z||currentPoint();
 if(p)zonePoint(p.latitude,p.longitude,true);
 else{$('zoneLat').value='';$('zoneLon').value='';zonePreview()}
 $('zoneForm').scrollIntoView({block:'nearest'});$('zoneName').focus({preventScroll:true});
}
function zoneClose(){
 zoneId=null;$('zoneForm').hidden=true;zonePreview();
 setText('zoneHint','Pilih zona untuk memusatkan peta. Titik biru menunjukkan posisi terakhir kendaraan.');
}
function zoneDraw(fit){
 const map=initMap('zones','zoneMap');
 if(map&&!map.zoneBound){
   map.zoneBound=true;
   map.on('click',e=>{if(!$('zoneForm').hidden)zonePoint(e.latlng.lat,e.latlng.lng)});
 }
 zoneLayer?.remove();zoneLayer=map?L.featureGroup().addTo(map):null;
 const list=$('zoneList');list.replaceChildren();
 const point=currentPoint();
 if(map&&point)L.circleMarker([point.latitude,point.longitude],{radius:7,weight:3,color:'#fff',fillColor:'#236bee',fillOpacity:1,interactive:false}).addTo(zoneLayer);
 setText('zoneCount','Zona saya · '+zoneRows.length);
 if(!zoneRows.length)list.append(createElement('p','zone-note','Belum ada zona. Tekan + Tambah Zona untuk memulai.'));
 for(const z of zoneRows){
   const ring=map&&L.circle([z.latitude,z.longitude],{radius:z.radius_meter,color:z.is_active?'#16b68f':'#8494a8',weight:2,fillOpacity:.12,interactive:false}).addTo(zoneLayer);
   const box=createElement('div','zone-item'),actions=createElement('div','zone-row');
   const label=!z.is_active?'Nonaktif':z.inside==null?'Menunggu posisi':z.inside?'Di dalam':'Di luar';
   box.append(createElement('strong','',z.name),createElement('p','',z.radius_meter+' m · '+label+(z.sample?' · '+z.distance+' m dari pusat · '+formatDateTime(z.sample):'')));
   const btn=(name,fn)=>{const b=createElement('button','btn btn-secondary btn-sm',name);b.type='button';b.onclick=fn;actions.append(b)};
   if(ring)btn('Lihat',()=>{map.fitBounds(ring.getBounds(),{padding:[22,22]});$('zoneMap').scrollIntoView({block:'nearest'})});
   btn('Edit',()=>zoneEdit(z));
   btn(z.is_active?'Matikan':'Aktifkan',()=>zoneLoad({...z,op:'edit',is_active:z.is_active?0:1}));
   btn('Hapus',()=>{if(confirm('Hapus zona '+z.name+'?'))zoneLoad({op:'delete',id:z.id})});
   box.append(actions);list.append(box);
 }
 if(map){
   map.invalidateSize();
   if(fit&&zoneLayer.getLayers().length)map.fitBounds(zoneLayer.getBounds(),{padding:[22,22],maxZoom:16});
   zonePreview();
 }
}
async function zoneLoad(body=null,fit=false){
 if(!STATE.vehicleId||zoneWriting)return;
 if(body&&body.op!=='add'&&!$('zoneForm').hidden&&body.id!==zoneId)return toast('Selesaikan edit zona','Simpan atau batalkan dahulu.','warning');
 const seq=++zoneSeq;zoneWriting=!!body;
 $('zoneSave').disabled=!!body;setText('zoneStatus',body?'Menyimpan…':'Memuat…');
 try{
   const d=await api(vehiclePath('zones'),body?{method:'POST',body}:{});
   if(seq!==zoneSeq)return;
   zoneRows=d.zones;
   if(body)zoneClose();
   $('addGeofenceButton').disabled=false;
   zoneDraw(fit||!!body);
   setText('zoneStatus',body?(body.op==='delete'?'Zona dihapus.':'Zona tersimpan.'):'');
 }catch(e){if(seq===zoneSeq)setText('zoneStatus',e.message)}
 finally{if(seq===zoneSeq){zoneWriting=false;$('zoneSave').disabled=false}}
}
function bindZones(){
 $('addGeofenceButton').onclick=()=>zoneEdit(null);
 $('zoneCancel').onclick=zoneClose;
 $('zoneReload').onclick=()=>zoneLoad();
 $('zoneHere').onclick=()=>{const p=currentPoint();if(p)zonePoint(p.latitude,p.longitude,true);else toast('Posisi belum tersedia','Pilih titik di peta.','warning')};
 for(const id of ['zoneLat','zoneLon','zoneRadius'])$(id).oninput=()=>zonePreview();
 $('zoneForm').onsubmit=e=>{
   e.preventDefault();
   zoneLoad({op:zoneId?'edit':'add',id:zoneId,name:$('zoneName').value.trim(),radius_meter:$('zoneRadius').valueAsNumber,latitude:$('zoneLat').valueAsNumber,longitude:$('zoneLon').valueAsNumber,is_active:+$('zoneOn').checked,notify_enter:+$('zoneEnter').checked,notify_exit:+$('zoneExit').checked});
 };
}

function bindEvents() {
    $('dailyDay').onchange=dailyShow;
    $('dailyRefresh').onclick=()=>dailyLoad();
    $('nightForm').onsubmit=e=>{e.preventDefault();nightPanel(true)};
    $('nightForm').oninput=()=>{$('nightForm').dataset.edited='1';setText('nightNote','Perubahan belum disimpan.')};
    $('nightMode').onchange=()=>{$('nightPause').hidden=$('nightMode').value!=='pause'};
    $('nightRefresh').onclick=()=>nightPanel();
    $('towRefresh').onclick=()=>parkingPanel();
    $("hxRefresh").onclick=()=>hxLoad(); $("hxDays").onchange=()=>hxLoad();
    $('physicalRefresh').onclick=refreshPhysical;
    bindProfileAndRead();

    for(const [id,op] of [['guardRefresh','refresh'],['guardSave','mode'],['guardStart','start'],['guardStop','stop']])$(id).onclick=()=>loadGuard(op);
    $('guardList').onchange=guardRoute;
    $('parkForm').onsubmit=e=>{e.preventDefault();parkingPanel(true)};
    bindZones();
    $('copyDash').onclick=copyPoint;
    $('copyLive').onclick=copyPoint;
    $('distanceDash').onclick=locatePhone;
    setInterval(()=>{if(STATE.currentPage==='dashboard'&&STATE.vehicleId&&getSession())linkPanel(STATE.locations.get(String(STATE.vehicleId)))},1000);
    $('fpConfirm').onclick=()=>fpPanel(true);
    $('tgRefresh').onclick=()=>telegramPanel();
    bind(
        "loginForm",
        "submit",
        login
    );

    bind(
        "togglePassword",
        "click",
        togglePassword
    );

    bind(
        "logoutButton",
        "click",
        logout
    );

    bind(
        "themeButton",
        "click",
        toggleTheme
    );

    bind(
        "themeSelect",
        "change",
        event => saveTheme(
            event.target.value
        )
    );

    bind(
        "mobileMenuButton",
        "click",
        toggleSidebar
    );

    bind(
        "sidebarOverlay",
        "click",
        closeSidebar
    );

    bind(
        "vehicleSelector",
        "change",
        event => {
            selectVehicle(
                event.target.value
            ).catch(handleError);
        }
    );

    bind(
        "vehicleSearch",
        "input",
        renderVehicleList
    );

    bind(
        "refreshButton",
        "click",
        manualRefresh
    );

    bind(
        "notificationButton",
        "click",
        () => navigate(
            "notifications"
        )
    );

    bind(
        "dashboardMapCenter",
        "click",
        () => renderDashboardMap(true)
    );

    bind(
        "googleMapsButton",
        "click",
        openGoogleMaps
    );

    bind(
        "shareLocationButton",
        "click",
        shareLocation
    );

    bind(
        "locatePhoneButton",
        "click",
        locatePhone
    );

    bind(
        "autoFollow",
        "change",
        event => {
            STATE.autoFollow =
                event.target.checked;
        }
    );

    bind(
        "historyFilterForm",
        "submit",
        loadHistory
    );

    bind(
        "playbackPlay",
        "click",
        playHistory
    );

    bind(
        "playbackPause",
        "click",
        pausePlayback
    );

    bind(
        "playbackStop",
        "click",
        () => stopPlayback(true)
    );

    bind(
        "playbackSlider",
        "input",
        event => {
            updatePlaybackPosition(
                event.target.value
            );
        }
    );

    bind(
        "playbackSpeed",
        "change",
        event => {
            STATE.history.speed =
                Math.max(
                    0.25,

                    Math.min(
                        10,

                        Number(
                            event.target.value
                        ) || 1
                    )
                );
        }
    );

    $$("[data-nav]").forEach(
        button => {
            button.addEventListener(
                "click",

                () => navigate(
                    button.dataset.nav
                )
            );
        }
    );

    $$("[data-settings-tab]").forEach(
        button => {
            button.addEventListener(
                "click",

                () => switchSettingsTab(
                    button.dataset.settingsTab
                )
            );
        }
    );

    document.addEventListener(
        "keydown",

        event => {
            if (event.key === "Escape") {
                closeSidebar();
            }
        }
    );

    document.addEventListener(
        "visibilitychange",

        () => {
            if (
                !document.hidden &&
                getSession() &&
                STATE.user
            ) {
                refreshLocations()
                    .catch(handleError);
            }
        }
    );

    window.matchMedia(
        "(prefers-color-scheme: dark)"
    ).addEventListener(
        "change",

        () => {
            if (STATE.theme === "system") {
                applyTheme("system");
            }
        }
    );

    window.addEventListener(
        "resize",

        () => {
            for (
                const key
                of Object.keys(STATE.maps)
            ) {
                refreshMapSize(key);
            }
        }
    );
}

/* =====================================================
   35. INITIALIZATION
   ===================================================== */

function deviceLabel(ua = navigator.userAgent) {
    const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" :
        /Windows/i.test(ua) ? "Windows" : /Mac/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Perangkat";
    const name = /Edg/i.test(ua) ? "Edge" : /SamsungBrowser/i.test(ua) ? "Samsung Internet" :
        /Firefox|FxiOS/i.test(ua) ? "Firefox" : /Chrome|CriOS/i.test(ua) ? "Chrome" :
        /Safari/i.test(ua) ? "Safari" : "Browser";
    return os + " · " + name;
}
const authPost = (path,body={}) => api("/api/auth/"+path,{method:"POST",body});
let sessionLoad = 0;
function endLogin(message) {
    clearSession();
    resetPrivateState();
    showLogin();
    showMessage("loginMessage",message,"success");
}
async function listSessions() {
    const ref=++sessionLoad;
    $("sessionList").replaceChildren();
    setText("sessionStatus","Memuat perangkat…");
    try {
        const data = await api("/api/auth/sessions");
        if (ref!==sessionLoad) return;
        const rows=data.sessions.slice().sort((a,b)=>Number(b.current)-Number(a.current));
        setText("sessionStatus",rows.length+" sesi aktif · Waktu dalam WIB");
        for (const r of rows) {
            const row=document.createElement("div"), info=document.createElement("div");
            row.className="device-row";
            const title=document.createElement("strong");
            title.textContent=deviceLabel(r.user_agent||"")+(r.current?" · Sesi ini":"");
            info.append(title);
            for(const line of ["Masuk "+formatDateTime(r.created_at),
                "Aktif terakhir "+formatDateTime(r.last_activity_at||r.created_at),
                r.persistent?"Diingat sampai keluar":"Berakhir "+formatDateTime(r.expires_at)]) {
                const el=document.createElement("small"); el.textContent=line; info.append(el);
            }
            const button=document.createElement("button");
            button.className="btn btn-secondary";
            button.textContent="Keluar";
            button.onclick=r.current?logout:async()=>{
                if(!confirm("Keluarkan sesi "+title.textContent+" yang masuk pada "+formatDateTime(r.created_at)+"?")) return;
                button.disabled=true;
                try {
                    await authPost("revoke",{session_id:r.id});
                    await listSessions();
                } catch(e) {handleError(e); button.disabled=false;}
            };
            row.append(info,button); $("sessionList").append(row);
        }
    } catch(e) {
        if(ref!==sessionLoad) return;
        setText("sessionStatus","Daftar gagal dimuat. Tekan Perbarui untuk mencoba lagi.");
        handleError(e);
    }
}
function openCredentials() {
    const form=$("securityForm");
    form.reset();
    form.dataset.mode="change-password";
    setHidden("secError",true);
    setText("securityTitle","Ubah password");
    setText("securityHint","Gunakan 12–128 karakter. Setelah disimpan, semua perangkat akan keluar.");
    setText("secNewLabel","Password baru");
    setText("secRepeatLabel","Ulangi password baru");
    for(const el of [$("secNew"),$("secRepeat")]) {
        el.minLength=12; el.maxLength=128;
        el.inputMode="text";
        el.autocomplete="new-password";
    }
    $("securityDialog").showModal();
}
async function submitCredentials(event) {
    event.preventDefault();
    const mode=$("securityForm").dataset.mode;
    const next=$("secNew").value;
    const error=message=>{setText("secError",message);setHidden("secError",false);};
    if(next!==$("secRepeat").value) return error("Kedua isian baru belum sama.");
    const body={current_password:$("secPassword").value};
        if(next===body.current_password) return error("Pilih password yang berbeda.");
        body.new_password=next;
    const gen=STATE.sessionGeneration;
    setDisabled("secSave",true); setDisabled("secCancel",true);
    try {
        await authPost(mode,body);
        if(gen!==STATE.sessionGeneration) return;
        $("securityDialog").close();
        return endLogin("Password berhasil diubah. Silakan masuk kembali.");
    } catch(e) {
        if(e.status===401) return handleError(e);
        error(e.status===429?"Terlalu banyak percobaan. Coba lagi setelah 15 menit.":
            e.status===403?"Password saat ini tidak sesuai.":
            e.status===409?"Status akun berubah. Muat ulang halaman.":friendlyError(e));
    } finally {setDisabled("secSave",false);setDisabled("secCancel",false);}
}
function bindSecurity() {
    $("sessionReload").onclick=listSessions;
    $("changePasswordButton").onclick=()=>openCredentials();
    $("secCancel").onclick=()=>$("securityDialog").close();
    $("securityDialog").oncancel=e=>{if($("secSave").disabled)e.preventDefault();};
    $("securityDialog").onclose=()=>$("securityForm").reset();
    $("securityForm").onsubmit=submitCredentials;
    $("logoutEverywhere").onclick=async()=>{
        if(!confirm("Keluar dari semua perangkat, termasuk perangkat ini?")) return;
        setDisabled("logoutEverywhere",true);
        try {
            await authPost("logout-all");
            endLogin("Semua sesi telah dikeluarkan.");
        } catch(e) {handleError(e);} finally {setDisabled("logoutEverywhere",false);}
    };
    window.addEventListener("storage",e=>{
        if(isRemembered && STATE.token && (e.key===persistentKey || e.key===null) && e.newValue!==STATE.token) {
            location.reload();
        }
    });
    window.addEventListener("pageshow",e=>{if(e.persisted) location.reload();});
    const validate=async()=>{
        if(!STATE.user || !STATE.token || document.hidden) return;
        const token=STATE.token;
        try {await api("/api/auth/me");}
        catch(e){if(e.status===401 && STATE.token===token) handleError(e);}
    };
    document.addEventListener("visibilitychange",validate);
    setInterval(validate,300000);
}

let rideGen=0,ridePick=0,rideRows=[],rideLayer=null;
const rideStamp=t=>new Date((t+25200)*1000).toISOString().slice(0,19).replace('T',' ');
const rideDuration=n=>n==null?'—':Math.floor(n/3600)+'j '+Math.floor(n%3600/60)+'m '+n%60+'d';
const rideKM=n=>n==null?'—':(n/1000).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+' km';
function wipeRide(){
 ridePick++;rideLayer?.remove();rideLayer=null;
 if(STATE.maps.ride){STATE.maps.ride.remove();STATE.maps.ride=null}
 $('rideInfo')?.replaceChildren();if($('rideMap'))$('rideMap').hidden=true;
}
function resetRides(){
 rideGen++;rideRows=[];wipeRide();
 for(const id of ['rideList','rideTotals','rideNotice','rideDay'])$(id)?.replaceChildren();
 if($('rideMonth'))$('rideMonth').value='';
}
function rideNode(parent,tag,text){
 const x=document.createElement(tag);x.textContent=text;parent.append(x);return x;
}
async function pickRide(row,btn){
 wipeRide();const seq=ridePick,box=$('rideInfo');
 for(const el of $('rideList').children)el.setAttribute('aria-pressed',String(el===btn));
 box.textContent='Memuat titik GPS…';
 try{
   const d=await api(vehiclePath('rides')+'?id='+row.id);
   if(seq!==ridePick)return;
   const s=d.stats;box.replaceChildren();
   rideNode(box,'strong',rideStamp(d.started)+' → '+(d.ended?rideStamp(d.ended):'Belum ada ACC OFF')+' WIB');
   rideNode(box,'div',rideKM(s.meters)+' · '+rideDuration(s.duration)+' · Berhenti '+rideDuration(s.halt));
   rideNode(box,'div','Rata-rata teramati '+(s.avg??'—')+' km/jam · Maksimum '+(s.peak??'—')+' km/jam');
   rideNode(box,'div',s.count+' titik · Cakupan GPS '+rideDuration(s.observed)+' · '+s.gaps+' jeda');
   if(!s.count){rideNode(box,'p','Belum ada posisi valid untuk sesi ini.');return}
   for(const [label,p] of [['Awal',s.first],['Akhir',s.last]]){
     const link=rideNode(box,'a',label+' · '+rideStamp(p.ts).slice(11)+' WIB ↗');
     link.href='https://maps.google.com/?q='+p.lat+','+p.lng;link.target='_blank';link.rel='noopener noreferrer';
   }
   $('rideMap').hidden=false;const map=initMap('ride','rideMap');if(!map)return;
   const segments=[[]],coords=[];
   for(const p of d.points){if(p.gap)segments.push([]);const xy=[p.lat,p.lng];segments.at(-1).push(xy);coords.push(xy)}
   rideLayer=L.layerGroup().addTo(map);
   for(const seg of segments){
      if(seg.length>1)L.polyline(seg,{color:'#2680ff',weight:5}).addTo(rideLayer);
      else L.circleMarker(seg[0],{radius:3}).addTo(rideLayer);
   }
   for(const [xy,label,color] of [[coords[0],'Awal','#059669'],[coords.at(-1),'Terakhir','#e5484d']])
     L.circleMarker(xy,{radius:7,color:'#fff',weight:2,fillColor:color,fillOpacity:1}).bindTooltip(label).addTo(rideLayer);
   map.fitBounds(coords,{padding:[26,26],maxZoom:17});refreshMapSize('ride');
 }catch(e){if(seq===ridePick)box.textContent=friendlyError(e)}
}
function renderRides(){
 wipeRide();
 const day=$('rideDay').value,rows=rideRows.filter(x=>!day||rideStamp(x.started).startsWith(day));
 const list=$('rideList'),tot=$('rideTotals');list.replaceChildren();tot.replaceChildren();
 const done=rows.filter(x=>x.stats),known=done.filter(x=>x.stats.meters!=null);
 const sum=(rs,k)=>rs.reduce((a,x)=>a+(x.stats[k]??0),0);
 for(const [name,value] of [['Sesi selesai',done.length],['Jarak terukur',known.length?rideKM(sum(known,'meters')):'—'],['Durasi kontak ON',rideDuration(sum(done,'duration'))],['Berhenti teramati',known.length?rideDuration(sum(known,'halt')):'—']]){
   const el=rideNode(tot,'div','');rideNode(el,'small',name);rideNode(el,'strong',value);
 }
 $('rideNotice').textContent=rows.length?'Rekap '+(day?'harian':'bulanan')+' · '+known.length+' sesi dengan jarak terukur. Pilih sesi untuk melihat rute.':'Belum ada sesi pada periode ini.';
 for(const row of rows){
   const btn=rideNode(list,'button','');btn.type='button';
   rideNode(btn,'strong',rideStamp(row.started).slice(5,16)+' → '+(row.ended?rideStamp(row.ended).slice(11,16):'Belum ditutup'));
   rideNode(btn,'span',row.stats?rideKM(row.stats.meters)+' · '+rideDuration(row.stats.duration):row.ended?'Menunggu rekap':'Menunggu ACC OFF');
   btn.onclick=()=>pickRide(row,btn);
 }
 if(rows.length)pickRide(rows[0],list.firstElementChild);
}
async function loadRides(){
 const seq=++rideGen,month=$('rideMonth'),day=$('rideDay'),old=day.value;
 if(!month.value)month.value=rideStamp(Date.now()/1000).slice(0,7);
 month.onchange=loadRides;day.onchange=renderRides;$('ridesRefresh').onclick=loadRides;
 wipeRide();rideRows=[];$('rideList').replaceChildren();$('rideTotals').replaceChildren();day.replaceChildren(new Option('Semua tanggal',''));
 $('rideNotice').textContent='Memuat perjalanan…';
 try{
  const d=await api(vehiclePath('rides')+'?month='+encodeURIComponent(month.value));
  if(seq!==rideGen)return;
  rideRows=d.list;
  for(const date of new Set(rideRows.map(x=>rideStamp(x.started).slice(0,10))))day.add(new Option(date,date));
  if([...day.options].some(x=>x.value===old))day.value=old;
  renderRides();
 }catch(e){if(seq===rideGen)$('rideNotice').textContent=friendlyError(e)}
}

let guardSeq=0,guardMapSeq=0,guardBusy=false,guardLoaded=false;
function clearGuardMap(){
 guardMapSeq++;
 if(STATE.maps.guard){STATE.maps.guard.remove();STATE.maps.guard=null}
 $('guardMap').hidden=true;$('guardDetails').replaceChildren();
}
function resetGuard(){
 guardSeq++;guardBusy=false;guardLoaded=false;clearGuardMap();
 $('guardList').replaceChildren();$('guardMode').value='off';
 for(const id of ['guardTimer','guardNote','guardState'])setText(id,'');
}
async function guardRoute(){
 clearGuardMap();
 const id=$('guardList').value,seq=guardMapSeq;
 if(!id)return;
 try{
  const d=await api(vehiclePath('guard')+'?id='+encodeURIComponent(id));
  if(seq!==guardMapSeq)return;
  const p=d.points,box=$('guardDetails'),a=d.trip,last=p.at(-1);
  if(!last){box.textContent='Belum ada titik.';return}
  box.textContent=p.length+' titik terakhir · '+last.meters+' m dari acuan · '+formatDateTime(last.ts)+' ';
  const link=document.createElement('a');link.textContent='Buka posisi terakhir ↗';link.href='https://maps.google.com/?q='+last.lat+','+last.lon;link.target='_blank';link.rel='noopener noreferrer';box.append(link);
  $('guardMap').hidden=false;
  const map=initMap('guard','guardMap');if(!map)return;
  const center=[a.lat,a.lon],coords=[center],parts=[[]];
  L.circle(center,{radius:a.radius,color:'#10b981'}).bindTooltip('Acuan parkir').addTo(map);
  let prev=0;
  for(const pin of p){
   if(prev&&pin.ts-prev>120)parts.push([]);
   prev=pin.ts;coords.push([pin.lat,pin.lon]);parts.at(-1).push(coords.at(-1));
  }
  for(const part of parts)if(part.length>1)L.polyline(part,{color:'#f59e0b',weight:4}).addTo(map);
  else L.circleMarker(part[0],{radius:4,color:'#f59e0b'}).addTo(map);
  L.circleMarker(coords.at(-1),{color:'#ef4444',radius:7}).bindTooltip('Terakhir').addTo(map);
  map.fitBounds(coords,{padding:[28,28],maxZoom:17});refreshMapSize('guard');
 }catch(e){if(seq===guardMapSeq)setText('guardDetails',friendlyError(e))}
}
async function loadGuard(op=''){
 if(!STATE.vehicleId||guardBusy)return;
 const mode=$('guardMode').value;
 if(op==='start'&&!confirm('Mulai pelacakan darurat 5 detik selama 10 menit? Penggunaan data dan daya dapat meningkat.'))return;
 if(op==='mode'&&!confirm('Simpan mode dan tutup rute pemantauan yang sedang berlangsung? Quick parkir otomatis akan dipulihkan.'))return;
 const seq=++guardSeq;
 guardBusy=true;
 const buttons=['guardSave','guardStart','guardStop','guardRefresh','guardMode'];
 for(const id of buttons)$(id).disabled=true;
 try{
  if(op&&op!=='refresh'){
   const res=await api(vehiclePath('guard'),{method:'POST',timeout:85000,body:op==='mode'?{mode}:{op}});
   if(seq!==guardSeq)return;
   setText('guardNote',res.message);
  }
  const d=await api(vehiclePath('guard'));
  if(seq!==guardSeq)return;
  if(!guardLoaded||op==='mode')$('guardMode').value=d.mode;
  setText('guardState',({auto:'Quick otomatis',watch:'Pantau',off:'Pemantauan tambahan nonaktif'})[d.mode]+(d.mode!=='off'&&d.parking!=='auto'?' · menunggu mode parkir otomatis':''));
  setText('guardTimer',d.label);
  const el=$('guardList'),old=el.value;
  el.replaceChildren();
  for(const row of d.list)el.add(new Option(formatDateTime(row.started)+' · tingkat '+row.level+(row.ended?' · selesai':' · aktif'),row.id));
  if(!d.list.length)el.add(new Option('Belum ada perpindahan terkonfirmasi',''));
  if(d.list.some(x=>String(x.id)===old))el.value=old;
  if(!guardLoaded||op||old!==el.value)guardRoute();
  guardLoaded=true;
 }catch(e){if(seq===guardSeq)setText('guardNote',friendlyError(e))}
 finally{if(seq===guardSeq){guardBusy=false;for(const id of buttons)$(id).disabled=false}}
}

async function initialize() {
    if (STATE.initialized) {
        return;
    }

    STATE.initialized = true;

    loadTheme();

    bindEvents();
    bindSecurity();

    disablePendingControls();

    startClock();

    setText(
        "appVersion",
        `Version ${CONFIG.VERSION}`
    );

    initializeHistoryDates();

    await restoreSession();
}

if (
    document.readyState === "loading"
) {
    document.addEventListener(
        "DOMContentLoaded",

        () => {
            initialize()
                .catch(handleError);
        }
    );

} else {
    initialize()
        .catch(handleError);
}

/* =====================================================
   END OF SAGAR TRACK APPLICATION
   VERSION 1.25.0
   ===================================================== */

const AC={key:'',rev:0,back:[],timer:0};
function acReturn(){
 for(const [node,marker] of AC.back)marker.replaceWith(node);
 AC.back=[];
}
function acClose(msg=''){
 const {key,path}=AC;
 AC.rev++;AC.key='';clearTimeout(AC.timer);acReturn();
 if(key&&getSession())api(path+'close',{method:'POST',body:{key},keepalive:true}).catch(()=>{});
 $('acPanel').hidden=$('acLock').hidden=true;$('acGate').hidden=false;
 $('acPass').value=$('acInput').value=$('acDay').value='';
 $('acSend').disabled=$('acEnter').disabled=false;
 for(const id of ['acRows','acCodes','acTabs','acReply','acOptions','acStatus'])$(id).replaceChildren();
 $('dcList').replaceChildren();$('dcFind').value='';setText('acHint','');
 AC.data=null;setText('acError',msg);setText('acJson','Lihat JSON');
}
function acInit(){
 acClose();setText('acVehicle',vehicleName(selectedVehicle())+' · EC33');
 $('acLock').onclick=()=>acClose();
 $('acGate').onsubmit=async e=>{
  e.preventDefault();if($('acEnter').disabled)return;
  const rev=AC.rev,password=$('acPass').value,path=vehiclePath('advanced-');
  $('acPass').value='';$('acEnter').disabled=true;setText('acError','Memeriksa akun…');
  try{
   const d=await api(path+'open',{method:'POST',body:{password}});
   if(rev!==AC.rev){api(path+'close',{method:'POST',body:{key:d.key}}).catch(()=>{});return}
   AC.path=path;AC.key=d.key;AC.timer=setTimeout(()=>acClose('Akses berakhir. Masuk kembali.'),300000);
   $('acGate').hidden=true;$('acPanel').hidden=$('acLock').hidden=false;
   acBuild(d.commands);acHistory();configureRelayQuick(d);
  }catch(err){if(rev===AC.rev)acClose(err.message)}
  finally{if(rev===AC.rev)$('acEnter').disabled=false}
 };
}
function acButton(parent,label,fn){
 const b=document.createElement('button');b.type='button';b.className='btn btn-secondary';b.textContent=label;b.onclick=fn;parent.append(b);return b
}
function acBuild(commands){
 const labels={'STATUS#':'Sinyal dan GPS','WHERE#':'Lokasi perangkat','PARAM#':'Parameter','TIMER#':'Interval ON / OFF','RELAY#':'Status relay','SENALM#':'Alarm getaran','SENSORSET#':'Pengaturan sensor'};
 const fill=c=>{$('acInput').value=c;$('acInput').oninput?.();$('acInput').focus()};
 for(const c of commands){
  $('acOptions').append(new Option(labels[c],c));
  acButton($('acCodes'),c+'  ·  '+labels[c],()=>fill(c));
 }
 setText('acStatus','Pilih perintah. Batas tunggu EC33 30 detik.');
 const groups=[
 ['Tracking & hemat daya','syncTimer',()=>loadVehicleSettings()],
 ['Darurat & Smart Parking','guardStart',()=>loadGuard('refresh')],
 ['Anti-Tamper','parkSubmit',()=>parkingPanel()],
 ['SIM & pengingat','simScan',()=>loadInternet()]];
 for(const [title,id,load] of groups){
  acButton($('acTabs'),title,async()=>{
   if(!AC.key)return;
   acReturn();const node=$(id).closest('article')||$(id).closest('.card');
   const marker=document.createComment('home');node.before(marker);AC.back.push([node,marker]);$('acTools').append(node);
   try{await load()}catch(e){handleError(e)}
  });
 }
 acDictionary(commands,fill);
 $('acRefresh').onclick=$('acDay').onchange=acHistory;
 $('acForm').onreset=()=>{setText('acHint','');AC.data=null;setText('acReply','');setText('acStatus','');setText('acJson','Lihat JSON')};
 $('acForm').onsubmit=async e=>{
  e.preventDefault();const cmd=$('acInput').value.trim().toUpperCase(),rev=AC.rev;
  if(!AC.key||$('acSend').disabled)return;
  if(!commands.includes(cmd))return setText('acStatus','Tidak diizinkan di terminal. Lihat kolom akses pada kamus.');
  $('acSend').disabled=true;AC.data=null;setText('acReply','');setText('acJson','Lihat JSON');setText('acStatus','Menunggu '+cmd+' …');
  try{
   const d=await api(vehiclePath('command'),{method:'POST',body:{key:AC.key,command:cmd},timeout:60000});
   if(rev!==AC.rev)return;
   AC.data=d;setText('acStatus',cmd+' · '+d.state+' · '+(d.ms/1000).toFixed(1)+' dtk');
   setText('acReply',d.response||'Tidak ada balasan perangkat.');
  }catch(err){if(rev===AC.rev){if(err.status===403)acClose(err.message);else setText('acStatus',err.message)}}
  finally{if(rev===AC.rev){$('acSend').disabled=false;acHistory()}}
 };
 $('acJson').onclick=()=>{if(!AC.data)return;const show=$('acJson').textContent==='Lihat JSON';setText('acReply',show?JSON.stringify(AC.data,null,2):AC.data.response||'Tidak ada balasan perangkat.');setText('acJson',show?'Lihat teks':'Lihat JSON')};
 $('acCopy').onclick=async()=>{if(AC.data)try{await navigator.clipboard.writeText($('acReply').textContent);setText('acStatus','Respons disalin.')}catch{setText('acStatus','Pilih teks dan salin manual.')}};
}
async function acHistory(){
 const rev=AC.rev,day=$('acDay').value,list=$('acRows');if(!AC.key)return;
 try{
 const d=await api(AC.path+'log',{method:'POST',body:{key:AC.key,day}});
 if(rev!==AC.rev||day!==$('acDay').value)return;
 list.textContent=d.rows.length?'':'Belum ada riwayat untuk pilihan ini.';
 for(const r of d.rows){
  const row=document.createElement('div');row.className='detail-row';row.textContent=new Date(r.at*1000).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})+' · '+r.state+' · '+(r.ms==null?'—':r.ms+' ms');
  acButton(row,'Pakai '+r.cmd,()=>{$('acInput').value=r.cmd;$('acInput').oninput?.();$('acInput').focus()});list.append(row)
 }
 }catch(err){if(rev===AC.rev){if(err.status===403)acClose(err.message);else list.textContent=err.message}}
}
window.addEventListener('pagehide',()=>{if(AC.key)acClose()});

const acLibrary=[
 [
  "Perangkat",
  "STATUS#",
  "Status perangkat",
  "Periksa koneksi data, sinyal seluler, satelit, ACC, pengisian dan status Defense.",
  "U"
 ],
 [
  "Perangkat",
  "PARAM#",
  "Parameter aktif",
  "Lihat ringkasan interval, heartbeat, sensor dan zona waktu. Identitas SIM disamarkan di terminal.",
  "U"
 ],
 [
  "Lokasi",
  "WHERE#",
  "Posisi terakhir",
  "Baca koordinat, arah dan kecepatan. Waktu balasan belum tentu sama dengan waktu posisi GPS.",
  "U"
 ],
 [
  "Pelacakan",
  "TIMER#",
  "Interval lokasi",
  "Baca interval laporan saat kontak ON dan OFF dalam detik. Periksa waktu posisi untuk memastikan pembaruan.",
  "U"
 ],
 [
  "Keamanan",
  "RELAY#",
  "Status relay",
  "Baca status keluaran yang dilaporkan EC33. Tidak mengubah relay dan tidak memastikan kondisi sambungan fisik.",
  "U"
 ],
 [
  "Sensor",
  "SENSORSET#",
  "Parameter sensor",
  "Baca konfigurasi sensor. Empat nilai terakhir 10,2,3,1 adalah pengaturan, bukan ukuran sudut atau persentase gerakan.",
  "U"
 ],
 [
  "Sensor",
  "SENALM#",
  "Status alarm getaran",
  "Periksa apakah alarm getaran perangkat aktif. Status Defense diperiksa terpisah lewat STATUS#.",
  "U"
 ],
 [
  "Pelacakan",
  "TIMER,<ON>,<OFF>#",
  "Ubah interval lokasi",
  "Dua interval dalam detik. Gunakan Tracking & hemat daya untuk AUTO, MAX, MEDIUM, NORMAL, CUSTOM atau Quick. Format mentah ditolak.",
  "U"
 ],
 [
  "Perangkat",
  "VERSION#",
  "Versi firmware",
  "Meminta identitas versi perangkat lunak untuk dicocokkan dengan panduan yang sesuai.",
  "M"
 ],
 [
  "Perangkat",
  "ICCID#",
  "Identitas SIM",
  "Meminta nomor seri kartu SIM, berbeda dari nomor telepon. Untuk pemantauan di web gunakan Cek SIM sekarang melalui PARAM#.",
  "M"
 ],
 [
  "Perangkat",
  "GMT#",
  "Baca zona waktu",
  "Melihat zona waktu perangkat. Dashboard SAGAR TRACK menampilkan WIB.",
  "M"
 ],
 [
  "Perangkat",
  "GMT,<arah>,<jam>,<menit>#",
  "Atur zona waktu",
  "Mengubah selisih waktu lokal terhadap GMT. Format arah dan menit bergantung firmware.",
  "M"
 ],
 [
  "Lokasi",
  "666#",
  "Permintaan alamat",
  "Alternatif permintaan lokasi. Hasil dapat bergantung pada layanan penerjemah koordinat dan kanal SMS.",
  "M"
 ],
 [
  "Lokasi",
  "URL#",
  "Tautan lokasi",
  "Meminta lokasi dalam bentuk tautan bila tersedia. Jangan membagikan tautan lokasi pribadi.",
  "M"
 ],
 [
  "Lokasi",
  "POSITION#",
  "Permintaan posisi",
  "Alternatif permintaan lokasi atau alamat. Gunakan WHERE# untuk membaca posisi melalui terminal.",
  "M"
 ],
 [
  "Pelacakan",
  "HBT#",
  "Baca heartbeat",
  "Meminta interval komunikasi berkala. Nilai ini juga dapat muncul dalam balasan PARAM#.",
  "M"
 ],
 [
  "Pelacakan",
  "HBT,<T1>,<T2>#",
  "Atur heartbeat",
  "Mengatur jeda komunikasi saat kontak ON dan OFF. Heartbeat baru belum tentu memuat koordinat baru.",
  "U"
 ],
 [
  "Pelacakan",
  "SZCS#ACC_OFF_FREQ=<detik>",
  "Posisi saat parkir",
  "Mengatur periode laporan posisi saat kontak OFF pada varian tertentu. Dapat memengaruhi hemat daya.",
  "M"
 ],
 [
  "Pelacakan",
  "SZCS#ANGLEVALUE=<profil>",
  "Laporan saat belok",
  "Mengatur pemicu laporan berdasarkan perubahan arah perjalanan. Tidak mengukur kemiringan motor di standar samping.",
  "M"
 ],
 [
  "Pelacakan",
  "CXCS#ANGLEVALUE",
  "Baca parameter belokan",
  "Memeriksa konfigurasi pelaporan saat arah perjalanan berubah.",
  "M"
 ],
 [
  "Pelacakan",
  "BLINDINFO#",
  "Memori posisi",
  "Memeriksa penyimpanan lokal titik perjalanan ketika koneksi terputus.",
  "M"
 ],
 [
  "Pelacakan",
  "BLINDINIT#",
  "Hapus memori posisi",
  "Mengosongkan riwayat lokal perangkat. Titik yang belum diunggah dapat hilang.",
  "M"
 ],
 [
  "Jaringan",
  "SERVER#",
  "Baca server",
  "Memeriksa tujuan pengiriman data perangkat.",
  "M"
 ],
 [
  "Jaringan",
  "SERVER,0,<IP>,<port>,0#",
  "Server melalui IP",
  "Menetapkan tujuan dengan alamat IP. Salah tujuan dapat memutus koneksi ke SAGAR TRACK.",
  "M"
 ],
 [
  "Jaringan",
  "SERVER,1,<domain>,<port>,0#",
  "Server melalui domain",
  "Mengganti tujuan menggunakan nama host. Akses jarak jauh dapat hilang jika tujuan tidak terjangkau.",
  "M"
 ],
 [
  "Jaringan",
  "APN,<APN>,<pengguna>,<sandi>#",
  "Profil data SIM",
  "Menentukan APN dan autentikasi operator. Gunakan informasi resmi penyedia SIM IoT. Jangan ketik kredensial di sini.",
  "M"
 ],
 [
  "Jaringan",
  "SZCS#SERV2 ADDR",
  "Baca pilihan jaringan",
  "Memeriksa preferensi jaringan seluler. Ejaan mengikuti manual varian Quectel dan belum diverifikasi.",
  "M"
 ],
 [
  "Jaringan",
  "SZCS#SERV2 ADDR=<mode>",
  "Pilihan jaringan",
  "Mengatur preferensi 4G, 2G atau otomatis. Pilihan yang tidak didukung dapat memutus komunikasi.",
  "M"
 ],
 [
  "Daya",
  "SENDS,<menit>#",
  "Jeda sebelum tidur",
  "Mengatur waktu menuju mode tidur setelah kontak OFF pada varian yang mendukungnya.",
  "S"
 ],
 [
  "Daya",
  "CXCS#SLPDISCONNECT",
  "Baca koneksi saat tidur",
  "Memeriksa kebijakan koneksi perangkat saat mode tidur.",
  "M"
 ],
 [
  "Daya",
  "SZCS#SLPDISCONNECT=<mode>",
  "Koneksi saat tidur",
  "Mengatur apakah koneksi platform dipertahankan saat tidur. Beberapa mode juga memengaruhi akses SMS.",
  "M"
 ],
 [
  "Daya",
  "SZCS#MTK_DISSLP=<mode>",
  "Tidur modul komunikasi",
  "Mengatur perilaku tidur modul pada varian tertentu. Dukungan pada modem unit ini belum terbukti.",
  "S"
 ],
 [
  "Daya",
  "SZCS#GPS_DISSLP=<mode>",
  "Tidur modul GPS",
  "Memengaruhi ketersediaan posisi ketika perangkat menghemat daya.",
  "S"
 ],
 [
  "Daya",
  "SZCS#GT06IEXVOL=2",
  "Laporan tegangan eksternal",
  "Mengatur penyertaan tegangan suplai dalam laporan protokol. Bukan pengaturan ambang alarm aki di web.",
  "M"
 ],
 [
  "Daya",
  "SZCS#GT06SEL=0#GT06IEXVOL=2",
  "Format laporan tegangan",
  "Varian konfigurasi gabungan untuk pelaporan tegangan eksternal. Perubahan protokol dapat memengaruhi pembacaan data.",
  "S"
 ],
 [
  "Daya",
  "POWERALM#",
  "Status alarm daya",
  "Memeriksa konfigurasi alarm kehilangan suplai eksternal.",
  "M"
 ],
 [
  "Daya",
  "POWERALM,ON,<M>,<T1>,<T2>#",
  "Aktifkan alarm daya",
  "Mengatur jalur alarm dan jeda pemeriksaan suplai. Panduan berbeda mengenai koma terakhir. Verifikasi format khusus unit.",
  "S"
 ],
 [
  "Daya",
  "POWERALM,OFF#",
  "Nonaktifkan alarm daya",
  "Menghentikan alarm perangkat saat suplai terputus. Dapat mengurangi deteksi pencabutan aki.",
  "M"
 ],
 [
  "Sensor",
  "SENALM,ON,0#",
  "Aktifkan alarm getaran",
  "Mengaktifkan alarm perangkat. Filter notifikasi berulang di SAGAR TRACK bekerja secara terpisah.",
  "M"
 ],
 [
  "Sensor",
  "SENALM,OFF#",
  "Nonaktifkan alarm getaran",
  "Menghentikan alarm sensor dari perangkat. Untuk mengurangi notifikasi saja gunakan pengaturan Anti-Tamper.",
  "M"
 ],
 [
  "Sensor",
  "MOVING,ON,<meter>,0#",
  "Alarm perpindahan",
  "Mengatur alarm jarak di perangkat bila didukung. Smart Parking 50 m di web memakai logika tersendiri.",
  "S"
 ],
 [
  "Sensor",
  "SZCS#ACCLINE=1",
  "ACC virtual",
  "Menafsirkan aktivitas dari sensor gerak. Dapat berbeda dari keadaan kunci kontak yang sebenarnya.",
  "M"
 ],
 [
  "Sensor",
  "SZCS#ACCLINE=0",
  "Matikan ACC virtual",
  "Menonaktifkan penentuan kontak dari sensor. Periksa jalur ACC fisik sebelum mengubah konfigurasi.",
  "M"
 ],
 [
  "Keamanan",
  "RELAY,1#",
  "Permintaan penguncian fisik",
  "Dapat memengaruhi mesin sesuai instalasi. Terminal SAGAR TRACK menolak perubahan relay fisik. Panel web hanya menampilkan laporan EC33.",
  "M"
 ],
 [
  "Keamanan",
  "RELAY,0#",
  "Permintaan pemulihan fisik",
  "Meminta pemulihan keluaran relay. Balasan perangkat tidak membuktikan keadaan rangkaian kendaraan.",
  "U"
 ],
 [
  "Keamanan",
  "SZCS#SOURCE_OFF_TYPE",
  "Kebijakan relay",
  "Keluarga pengaturan perilaku pemutusan. Berisiko memengaruhi mesin. Hanya nama parameter ditampilkan.",
  "M"
 ],
 [
  "Keamanan",
  "PWDSW,ON#",
  "Proteksi perintah",
  "Mengaktifkan proteksi kata sandi perangkat pada firmware yang mendukungnya. Terpisah dari sandi web.",
  "M"
 ],
 [
  "Keamanan",
  "PWDSW,OFF#",
  "Status proteksi perangkat",
  "Menonaktifkan proteksi kata sandi perangkat dan dapat mengurangi keamanan akses.",
  "M"
 ],
 [
  "Keamanan",
  "SETIPLOCK=<sandi>,1#",
  "Kunci tujuan server",
  "Membatasi perubahan alamat tujuan pelacak. Kehilangan sandi dapat menghambat pemulihan.",
  "M"
 ],
 [
  "Keamanan",
  "SETIPLOCK=<sandi>,0#",
  "Buka kunci tujuan",
  "Membuka pembatasan perubahan tujuan server. Jangan masukkan kata sandi akun web.",
  "M"
 ],
 [
  "Keamanan",
  "PASSWORD,<lama>,<baru>#",
  "Sandi perangkat",
  "Mengganti kredensial perangkat, terpisah dari akun SAGAR TRACK. Jangan memasukkan sandi ke terminal ini.",
  "M"
 ],
 [
  "Perawatan",
  "RESET#",
  "Mulai ulang",
  "Memulai ulang perangkat dan dapat memutus komunikasi sementara.",
  "M"
 ],
 [
  "Perawatan",
  "FACTORY#",
  "Reset sebagian",
  "Mengembalikan sejumlah pengaturan bawaan. Parameter yang dipertahankan dapat berbeda antarversi firmware.",
  "M"
 ],
 [
  "Perawatan",
  "FACTORYALL#",
  "Reset penuh",
  "Mengembalikan konfigurasi bawaan. Server dan APN berpotensi hilang sehingga akses fisik mungkin diperlukan.",
  "M"
 ]
];
function acDictionary(commands,fill){
 const sources={U:'Uji TRACK-NMAX',M:'Manual EC33 · belum diuji di unit ini',S:'SmartGPS · belum diuji di unit ini'};
 const modes={read:'Diizinkan di terminal',tool:'Lewat tombol SAGAR',ref:'Hanya lewat Flespi*'};
 const access=code=>commands.includes(code)?'read':code==='TIMER,<ON>,<OFF>#'?'tool':'ref';
 const find=$('dcFind'),mode=$('dcMode'),cat=$('dcCat'),list=$('dcList');
 cat.replaceChildren(new Option('Semua kategori',''));
 for(const name of [...new Set(acLibrary.map(r=>r[0]))].sort())cat.append(new Option(name,name));
 function paint(){
  const term=find.value.toLowerCase().trim();
  list.replaceChildren();let count=0;
  for(const [group,code,title,note,source] of acLibrary){
   const kind=access(code);
   if((cat.value&&cat.value!==group)||(mode.value&&mode.value!==kind)||![group,code,title,note,sources[source]].join(' ').toLowerCase().includes(term))continue;
   count++;const item=document.createElement('div');item.className='dcItem '+kind;
   const add=(tag,t)=>{const el=document.createElement(tag);el.textContent=t;item.append(el)};
   add('small',group+' · '+sources[source]);add('code',code);add('strong',title);add('p',note);add('span',modes[kind]);
   if(kind==='read')acButton(item,'Isi terminal',()=>fill(code));
   if(kind==='tool')acButton(item,'Buka Tracking',()=>{$('acTabs').children[0].click();$('acTools').scrollIntoView({block:'start'})});
   list.append(item)
  }
  setText('dcCount',count+' dari '+acLibrary.length+' entri'+(count?'':' · Coba kata lain atau reset filter.'));
 }
 function reset(){find.value=mode.value=cat.value='';paint()}
 $('dcReset').onclick=reset;find.oninput=mode.onchange=cat.onchange=paint;reset();
 $('acInput').oninput=()=>{
  const v=$('acInput').value.trim().toUpperCase();
  setText('acHint',!v?'':commands.includes(v)?'Diizinkan di terminal.':v.startsWith('TIMER,')?'Gunakan tombol Tracking & hemat daya.':acLibrary.some(r=>r[1]===v)?'Tidak diizinkan di SAGAR TRACK · Hanya lewat Flespi* jika didukung.':'Kode belum lengkap atau tidak diizinkan. Lihat kamus.')
 };
}

function openVehicle(v){
 if(!v)return toast('Kendaraan','Pilih kendaraan terlebih dahulu.','info');
 const form=$('vehicleForm'),fields=form.elements;
 form.dataset.vehicle=String(v.id);
 fields.vehicle_type.replaceChildren(...[['motorcycle','Sepeda motor'],['car','Mobil'],['other','Lainnya']].map(([key,label])=>new Option(label,key)));
 if(v.vehicle_type&&!['car','motorcycle','other'].includes(v.vehicle_type))fields.vehicle_type.add(new Option(v.vehicle_type,v.vehicle_type));
 for(const key of ['name','vehicle_type','plate_number','brand','model','vehicle_year','color'])fields.namedItem(key).value=v[key]??(key==='vehicle_type'?'motorcycle':'');
 fields.vehicle_year.max=new Date().getFullYear()+1;
 setText('vehTarget',vehicleName(v)+' · Profil di SAGAR TRACK');setText('vehError','');
 $('vehicleDialog').showModal();
}
function bindProfileAndRead(){
 $('readAll').onclick=async()=>{
  if(STATE.readBusy)return;
  const session=STATE.sessionGeneration;
  STATE.readBusy=true;$('readAll').disabled=true;setText('readNote','Menandai pemberitahuan…');
  try{
   const r=await api('/api/notifications/read-all',{method:'POST'});
   if(session!==STATE.sessionGeneration)return;
   notifSeq++;STATE.unreadTotal=0;
   STATE.notifications.forEach(n=>n.is_read=1);renderNotifications();renderSummary();
   setText('readNote',r.updated+' pemberitahuan ditandai sudah dibaca.');
   await loadNotifications().catch(()=>{if(session===STATE.sessionGeneration)setText('readNote','Tersimpan. Muat ulang untuk melihat pesan terbaru.')});
  }catch(e){if(session===STATE.sessionGeneration)setText('readNote','Gagal menandai pesan. '+e.message)}
  finally{if(session===STATE.sessionGeneration){STATE.readBusy=false;renderNotifications()}}
 };
 $('editVehicleButton').onclick=()=>openVehicle(selectedVehicle());
 const dialog=$('vehicleDialog'),form=$('vehicleForm');
 $('vehCancel').onclick=()=>dialog.close();
 dialog.oncancel=e=>{if($('vehSave').disabled)e.preventDefault()};
 form.onsubmit=async e=>{
  e.preventDefault();if($('vehSave').disabled)return;
  const id=form.dataset.vehicle,session=STATE.sessionGeneration,body=Object.fromEntries(new FormData(form));
  body.vehicle_year=body.vehicle_year?Number(body.vehicle_year):null;
  $('vehSave').disabled=$('vehCancel').disabled=true;
  setText('vehError','Menyimpan…');
  try{
   const d=await api('/api/vehicles/'+encodeURIComponent(id)+'/profile',{method:'POST',body});
   if(session!==STATE.sessionGeneration)return;
   const v=STATE.vehicles.find(x=>String(x.id)===id);
   if(v)Object.assign(v,d.profile);
   dialog.close();renderVehicleSelector();renderVehicleManagement();renderVehicleList();renderVehicleDetails();
   toast('Kendaraan','Data kendaraan tersimpan.','success');
  }catch(err){if(session===STATE.sessionGeneration)setText('vehError',err.message)}
  finally{$('vehSave').disabled=$('vehCancel').disabled=false}
 };
}

let relayViewSeq=0,ecExpiry=0,lastRelay=null;
function clearRelayReport(){
 relayViewSeq++;lastRelay=null;paintRelayReport();
}
function paintRelayReport(failed=false){
 clearTimeout(ecExpiry);
 const r=lastRelay;
 const left=r?120000-(Date.now()-r.stamp*1000):0;
 const fresh=!failed&&r?.current&&left>0&&left<=130000;
 $('ecLamp').dataset.state=fresh?(r.locked?'off':'on'):'unknown';
 setText('ecLamp',r?(r.locked?'OFF · Relay 1 · Terkunci':'ON · Relay 0 · Terbuka'):'Status belum diketahui');
 const note=failed?'Pembaruan gagal':fresh?'Laporan terbaru':r?'Data lama atau belum terkonfirmasi':'Belum ada laporan';
 setText('physicalReport',note+(r?' · '+formatDateTime(r.stamp):''));
 if(fresh)ecExpiry=setTimeout(()=>paintRelayReport(),left+10);
}
async function refreshPhysical(){
 if(!STATE.vehicleId){clearRelayReport();return}
 const rev=++relayViewSeq,id=STATE.vehicleId,session=STATE.sessionGeneration;
 const valid=()=>rev===relayViewSeq&&session===STATE.sessionGeneration&&id===STATE.vehicleId;
 if(lastRelay?.id!==id){lastRelay=null;paintRelayReport()}
 try{
  const d=await api(vehiclePath('relay-view'),{timeout:18000});
  if(!valid())return;
  const live=typeof d.locked==='boolean'&&Number.isFinite(d.stamp)&&d.stamp>0;
  const row=d.rows?.[0];
  const sample=live?{id,locked:d.locked,stamp:d.stamp,current:d.current===true}:
    row&&[0,1].includes(row.locked)&&Number.isFinite(row.stamp)?{id,locked:!!row.locked,stamp:row.stamp,current:false}:null;
  if(sample&&(!lastRelay||sample.stamp>=lastRelay.stamp))lastRelay=sample;
  else if(lastRelay)lastRelay.current=false;
  paintRelayReport();
 }catch{if(valid())paintRelayReport(true)}
}
function configureRelayQuick(d){
 const btn=$('physicalToggle');btn.hidden=typeof d.relayQuick!=='boolean';
 if(btn.hidden)return;
 const rev=AC.rev;
 const paint=()=>{btn.textContent=d.relayQuick?'Matikan Quick saat terkunci':'Aktifkan Quick saat terkunci';btn.disabled=false};
 paint();
 btn.onclick=async()=>{
  if(!AC.key||rev!==AC.rev||btn.disabled)return;
  if(!confirm(d.relayQuick?'Matikan pemicu berikutnya? Quick aktif tetap berjalan hingga selesai.':'Minta TIMER 5/5 selama 10 menit bila kontak berubah ke ON saat relay dilaporkan terkunci? Konsumsi data dan aki dapat meningkat.'))return;
  btn.disabled=true;
  try{
   const result=await api(AC.path+'relay',{method:'POST',body:{key:AC.key,enabled:!d.relayQuick}});
   if(rev!==AC.rev)return;
   d.relayQuick=result.enabled;toast('Quick Tracking',d.relayQuick?'Pemicu diaktifkan.':'Pemicu dinonaktifkan.','success');
  }catch(e){if(rev===AC.rev){if(e.status===403)acClose(e.message);else handleError(e)}}
  finally{if(rev===AC.rev)paint()}
 };
}

function netRender(d){
 const m=d.meter||{},day=m.today;
 const old=!!m.last&&nowSeconds()-m.last>180;
 setText('netStatus',d.sim_watch?.changed?'Dijeda · periksa perubahan SIM':!m.last?'Menunggu statistik traffic dari Flespi':(old?'Pencatatan tertunda':'Sampel terakhir')+' · '+formatDateTime(m.last)+' WIB');
 setText('netRaw',day?formatBytes(day.raw):'—');
 setText('netOver',day?formatBytes(day.headers):'—');
 setText('netMsgs',day?formatNumber(day.msgs):'—');
 const elapsed=Math.floor(((nowSeconds()+25200)%86400)/60)+1;
 setText('netSamples',formatNumber(day?.samples||0)+' / '+formatNumber(elapsed));
 setText('netStart',m.first?'Mulai '+formatDateTime(m.first)+' WIB · '+m.extra+' byte tambahan per pesan':'Pencatatan berjalan otomatis melalui Cron setiap menit.');
 const input=$('netExtra'),form=$('netForm');
 if(form.dataset.sim!==String(d.sim_card?.id)){form.dataset.sim=String(d.sim_card?.id);form.dataset.edit='';setText('netFeedback','')}
 if(!form.dataset.edit)input.value=m.extra??80;
 input.oninput=()=>{form.dataset.edit='1';setText('netFeedback','')};
 $('netSave').disabled=!d.sim_card||!!d.sim_watch?.changed;
 $('netRefresh').onclick=()=>loadInternet().catch(handleError);
 form.onsubmit=async e=>{
  e.preventDefault();if(!d.sim_card||STATE.internet!==d||$('netSave').disabled)return;
  const sess=STATE.sessionGeneration,sel=STATE.selectionGeneration,active=()=>sess===STATE.sessionGeneration&&sel===STATE.selectionGeneration;
  $('netSave').disabled=true;
  try{
   await api(vehiclePath('internet'),{method:'POST',body:{op:'net-extra',sim_id:d.sim_card.id,extra:input.valueAsNumber}});
   if(!active())return;
   form.dataset.edit='';setText('netFeedback','Tersimpan untuk sampel berikutnya.');await loadInternet();
  }catch(err){if(active())setText('netFeedback',err.message)}
  finally{if(active())$('netSave').disabled=false}
 };
}

async function hxLoad(){
 const seq=++hxSeq,id=STATE.vehicleId,session=STATE.sessionGeneration,sel=STATE.selectionGeneration;
 const current=()=>seq===hxSeq&&session===STATE.sessionGeneration&&sel===STATE.selectionGeneration&&id===STATE.vehicleId&&STATE.currentPage==='health';
 hxLast=Date.now();
 $('hxGrid').replaceChildren();
 setText('hxStatus',id?'Memuat riwayat…':'Pilih kendaraan dahulu.');
 if(!id)return;
 try{
  const d=await api(vehiclePath('health')+'?days='+$('hxDays').value);
  if(!current())return;
  if(!d.rows.length){setText('hxStatus','Belum ada riwayat. Tunggu pencatatan Cron berikutnya lalu tekan Perbarui.');return}
  const total=k=>d.rows.reduce((s,r)=>s+r[k],0);
  setText('hxStatus',total('n')+' pemeriksaan dari '+(d.step*d.size).toLocaleString('id-ID')+' menit · Satu batang per '+(d.step<60?d.step+' menit':d.step/60+' jam')+' · Diperbarui setiap 5 menit');
  for(const r of d.rows)r.link=r.n>r.unk?100*r.ok/(r.n-r.unk):null;
  for(const spec of [['volt','Tegangan aki',' V','#57d8bc'],['bat','Baterai GPS','%','#88b9ff'],['gsm','Sinyal GSM','%','#bc9cff'],['sat','Satelit',' sat','#ffc371'],['link','Koneksi online','%','#56dbef']])hxChart(d,...spec);
 }catch(e){if(current())setText('hxStatus','Riwayat gagal dimuat. '+e.message)}
}
function hxChart(d,k,title,unit,color){
 const card=document.createElement('article'),link=k==='link',rows=d.rows.filter(r=>Number.isFinite(r[k]));
 $('hxGrid').append(card);
 card.innerHTML='<h3>'+title+'</h3>';
 if(!rows.length){card.innerHTML+='<p>Belum ada pembacaan baru pada periode ini.</p>';return}
 const fmt=x=>x.toLocaleString('id-ID',{maximumFractionDigits:2})+unit;
 const time=m=>new Date(m*60000).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const sum=key=>d.rows.reduce((s,r)=>s+r[key],0);
 const low=link?0:Math.min(...rows.map(r=>r[k+'_lo'])),high=link?100:Math.max(...rows.map(r=>r[k+'_hi']));
 const bottom=k==='volt'?Math.max(0,Math.floor(low-0.2)):0,top=unit==='%'?100:Math.ceil(high+0.2);
 const desc=link?fmt(100*sum('ok')/(sum('n')-sum('unk')))+' online · '+sum('lost')+' offline · '+(sum('n')-sum('ok')-sum('lost')-sum('unk'))+' terlambat · '+sum('unk')+' tak diketahui (dikecualikan)':fmt(low)+' – '+fmt(high)+' · '+sum(k+'_n')+' sampel · Terakhir '+time(rows.at(-1)[k+'_ts']/60);
 const bars=rows.map(r=>{
  const h=Math.max(1.4,100*(r[k]-bottom)/(top-bottom));
  return '<rect x="'+(r.i+.1)+'" y="'+(100-h)+'" width=".8" height="'+h+'" fill="'+color+'"/>';
 }).join('');
 card.innerHTML+='<p>'+desc+'</p><div class="hxPlot"><div><span>'+fmt(top)+'</span><span>'+fmt(bottom)+'</span></div><svg aria-hidden="true" viewBox="0 0 '+d.size+' 100" preserveAspectRatio="none">'+bars+'<rect width="1" height="100" fill="#fff" opacity=".5"/></svg><input type="range" min="0" max="'+(d.size-1)+'" aria-label="Periksa '+title+' per interval"></div><div class="hxAxis"><span>'+time(d.start)+'</span><span>'+time(d.start+d.size*d.step-1)+'</span></div><output></output>';
 const slider=card.querySelector('input'),out=card.querySelector('output');
 slider.value=rows.at(-1).i;
 slider.oninput=()=>{
  const i=Number(slider.value),r=rows.find(x=>x.i===i),m=d.start+i*d.step;
  card.querySelector('svg').lastElementChild.setAttribute('x',i);
  out.textContent=time(m)+' – '+time(m+d.step-1)+' · '+(!r?'Tanpa data':link?fmt(r.link)+' online · '+r.ok+' dari '+(r.n-r.unk)+' pemeriksaan diketahui':'Rerata '+fmt(r[k])+' · Min '+fmt(r[k+'_lo'])+' · Maks '+fmt(r[k+'_hi']));
  slider.setAttribute('aria-valuetext',out.textContent);
 };
 slider.oninput();
}

let nightSeq=0,nightLoaded=false,nightBusy=false,nightAt=0;
function nightReset(){
 nightSeq++;nightLoaded=nightBusy=false;nightAt=0;
 $('nightForm').reset();$('nightPause').hidden=true;$('nightSave').disabled=true;
 for(const id of ['nightStatus','nightDetail','nightNote'])setText(id,'');
}
async function nightPanel(save=false){
 if(!STATE.vehicleId||nightBusy)return;
 const seq=++nightSeq,id=STATE.vehicleId,session=STATE.sessionGeneration;
 const valid=()=>seq===nightSeq&&session===STATE.sessionGeneration&&id===STATE.vehicleId;
 nightBusy=save;nightAt=Date.now();
 const body={mode:$('nightMode').value,start:$('nightStart').value,end:$('nightEnd').value,delay:$('nightDelay').valueAsNumber,hours:Number($('nightHours').value)};
 if(save){$('nightSave').disabled=true;setText('nightNote','Menyimpan…')}
 try{
  const d=await api(vehiclePath('night'),save?{method:'POST',body}:{});
  if(!valid())return;
  const c=d.config;
  if(!nightLoaded||save||(!$('nightForm').dataset.edited&&c.mode!==$('nightMode').value)){
   $('nightMode').value=c.mode;$('nightStart').value=c.start;$('nightEnd').value=c.end;$('nightDelay').value=c.delay;
   $('nightPause').hidden=c.mode!=='pause';
   if(c.mode==='pause')$('nightHours').value=String(Math.round((c.until-c.saved)/3600));
   nightLoaded=true;delete $('nightForm').dataset.edited;
  }
  setText('nightStatus',d.status+(c.mode==='pause'?' hingga '+formatDateTime(c.until):''));
  setText('nightDetail',[c.start+'–'+c.end+' WIB setiap hari','Jeda '+c.delay+' menit','Radius '+d.radius+' m',d.boostUntil?'Pemantauan hingga '+formatDateTime(d.boostUntil):'',d.checked?'Evaluasi terakhir '+formatDateTime(d.checked):'Menunggu Cron',d.accTs?'ACC terakhir '+formatDateTime(d.accTs):''].filter(Boolean).join(' · '));
  if(save)setText('nightNote','Tersimpan. Cron akan mengevaluasi interval pada pemeriksaan berikutnya.');
 }catch(e){if(valid())setText('nightStatus','Gagal memuat atau menyimpan mode malam. '+e.message)}
 finally{if(valid()){nightBusy=false;$('nightSave').disabled=!nightLoaded}}
}

let dailySeq=0,dailyReports=[];
function dailyReset(){
 dailySeq++;dailyReports=[];
 $('dailyDay').replaceChildren();$('dailyDay').disabled=true;
 setText('dailyStatus','');setText('dailyBody','');
}
async function dailyLoad(){
 const prev=$('dailyDay').value;
 dailyReset();
 const seq=dailySeq,session=STATE.sessionGeneration,id=STATE.vehicleId;
 const valid=()=>seq===dailySeq&&id===STATE.vehicleId&&session===STATE.sessionGeneration;
 if(!id){setText('dailyStatus','Pilih kendaraan dahulu.');return}
 setText('dailyStatus','Memuat laporan…');
 try{
  const d=await api(vehiclePath('daily-report'),{timeout:20000});
  if(!valid())return;
  dailyReports=[{day:'',body:d.preview},...d.history];
  for(const r of dailyReports){
   const opt=document.createElement('option');
   opt.value=r.day;opt.textContent=r.day||'Hari ini · Pratinjau';$('dailyDay').append(opt);
  }
  if(dailyReports.some(r=>r.day===prev))$('dailyDay').value=prev;
  $('dailyDay').disabled=false;dailyShow();
  setText('dailyStatus','Web '+(d.web?'aktif':'nonaktif')+' · Izin Telegram '+(d.telegram?'aktif':'nonaktif')+' · '+d.history.length+' laporan tersimpan di web');
 }catch(e){if(valid())setText('dailyStatus','Gagal memuat laporan. '+e.message)}
}
function dailyShow(){
 setText('dailyBody',dailyReports.find(r=>r.day===$('dailyDay').value)?.body||'');
}
