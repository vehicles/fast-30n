if (typeof lucide !== 'undefined') {
    lucide.createIcons();
}

// ==================== 1. CẤU HÌNH FIREBASE & AUTH (GÓI FREE - KHÔNG DÙNG STORAGE) ====================
const firebaseConfig = {
    apiKey: "AIzaSyDUXz9T2XINIr6qOjByydHybTa6beAp6VQ",
    authDomain: "f30n-d8bbb.firebaseapp.com",
    projectId: "f30n-d8bbb",
    databaseURL: "https://f30n-d8bbb-default-rtdb.asia-southeast1.firebasedatabase.app",
    storageBucket: "f30n-d8bbb.firebasestorage.app",
    messagingSenderId: "621913206924",
    appId: "1:621913206924:web:2693c873d3c41607988ba9",
    measurementId: "G-2MMY8X3CPX"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.database();
const auth = firebase.auth();

// Tối ưu cho quy mô 500-600 người trên Firebase Spark (Free) không dùng Storage
const MAX_AVATAR_RAW_BYTES = 5 * 1024 * 1024;  // File ảnh gốc tối đa 5MB
const AVATAR_TARGET_SIZE = 240;                // Nén vuông 240x240px để nhẹ dung lượng & băng thông
const AVATAR_TARGET_QUALITY = 0.68;            // Chất lượng nén ~12-20KB/ảnh
const MAX_AVATAR_DATAURL_CHARS = 120000;       // Giới hạn an toàn ~88KB sau nén
const ENABLE_DEV_TOOLS = false;                // Tắt nút Tạo mẫu & Xóa toàn bộ khi chạy thật
const PHONE_HASH_SALT = 'FAST30-2027:';        // Salt cố định để tra cứu SĐT không lộ số gốc
const SAFE_AVATAR_DATAURL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

// Cây phòng ban theo từng chi nhánh (có thể cập nhật lại danh sách chuẩn sau)
const BRANCH_DEPARTMENTS = {
    FHN: [
        'Ban Giám đốc / Điều hành',
        'Kinh doanh',
        'Triển khai & Hỗ trợ nghiệp vụ',
        'Lập trình FHN',
        'Kế toán – Hành chính – Nhân sự',        
        'Marketing & Truyền thông',
        'Khác'
    ],
    FDN: [
        'Ban Giám đốc / Điều hành',
        'Kinh doanh',
        'Triển khai & Hỗ trợ nghiệp vụ',
        'Lập trình FDN',
        'Kế toán – Hành chính – Nhân sự',        
        'Khác'
    ],
    FSG: [
        'Ban Giám đốc / Điều hành',
        'Kinh doanh',
        'Triển khai & Hỗ trợ nghiệp vụ',        
        'Nghiên cứu & Phát triển (R&D)',
        'Kế toán – Hành chính – Nhân sự',        
        'Phòng giải pháp hệ thống',
        'Phòng giải pháp mạng',        
        'Lập trình FSG',        
        'Khác'
    ]
};

// Cấu hình phân xe 45 chỗ tự động theo chi nhánh & phòng ban (di chuyển tại resort)
const BUS_CAPACITY = 45;
const BRANCH_BUS_START = {
    FHN: 1,   // Bắt đầu từ Xe 01
    FDN: 20,  // Bắt đầu từ Xe 20
    FSG: 30   // Bắt đầu từ Xe 30
};

// ==================== 2. BIẾN TRẠNG THÁI TOÀN CỤC ====================
let allDelegatesData = [];
let privateDelegatesMap = {};      // Chỉ tải từ delegates_private khi BTC đã đăng nhập
let privateDbRefAttached = false;
const avatarCache = new Map();     // Cache tải lười: firebaseKey -> dataUrl | null
const avatarPendingFetches = new Map();
let lazyAvatarObserver = null;
let currentFilter = 'all';
let onlyWithRelatives = false;
let currentDepartmentFilter = 'ALL';
let currentTravelFilter = 'ALL';
let currentBusFilter = 'ALL';
let currentSearchQuery = '';
let isAdminLoggedIn = false;
let currentAdminUser = null;
let currentPageView = 'home';
let currentDetailedDay = 1;
let lastCreatedCode = '';
let pendingAvatarData = {
    'p-reg': '',
    'edit': ''
};

// Trạng thái Tab Khám phá (Danh sách + Thể thao) & Tab Vinh danh
let currentExploreSubTab = 'delegates';
const HONOR_MILESTONES = ['5 năm', '10 năm', '15 năm', '20 năm', '25 năm', '30 năm'];
let currentHonorTab = '5 năm';
let currentHonorBranch = 'ALL';
let currentHonorSearch = '';
let manualHonorEntries = [];
const sessionDeletedHonorKeys = new Set();
const sessionDeletedHonorMilestones = new Set();
let honorSlideList = [];
let honorSlideIndex = 0;
let honorSlidePlaying = false;
let honorSlideTimer = null;

// Trạng thái Tab Thể thao
const SPORTS_LIST = ['Pickleball', 'Bóng đá', 'Cầu lông'];
let currentSportTab = 'Pickleball';
let currentSportBranch = 'ALL';
let currentSportSearch = '';
const SPORTS_PAGE_SIZE = 20;
let currentSportPage = 1;

// Trạng thái Lucky Draw
let currentDrawGroup = 'all';
let isDrawing = false;
let winningHistory = [];
const prizeConfig = {
    'Giải Bảy': { max: 7 },
    'Giải Sáu': { max: 6 },
    'Giải Năm': { max: 5 },
    'Giải Tư': { max: 4 },
    'Giải Ba': { max: 3 },
    'Giải Nhì': { max: 2 },
    'Giải Nhất': { max: 1 }
};
let currentPrize = 'Giải Bảy';
let prizeCounts = {
    'Giải Bảy': 0,
    'Giải Sáu': 0,
    'Giải Năm': 0,
    'Giải Tư': 0,
    'Giải Ba': 0,
    'Giải Nhì': 0,
    'Giải Nhất': 0
};

// Trạng thái Clip Chào Mừng
let reelBranchFilter = 'ALL';
let reelList = [];
let reelIndex = 0;
let reelPlaying = false;
let reelIntervalId = null;
let reelProgressRafId = null;
let reelSlideStartTime = 0;
let reelDurationMs = 3500;

// ==================== 3. LẮNG NGHE FIREBASE AUTH & DATABASE ====================
function attachPrivateDelegatesListener() {
    if (privateDbRefAttached) return;
    privateDbRefAttached = true;
    db.ref('delegates_private').on('value', (snapshot) => {
        privateDelegatesMap = snapshot.val() || {};
        updateDelegatesUI();
        if (currentPageView === 'sports') {
            renderSportsView();
        }
    }, (error) => {
        console.warn("Không có quyền đọc delegates_private:", error?.code || error);
        privateDelegatesMap = {};
    });
}

function detachPrivateDelegatesListener() {
    if (privateDbRefAttached) {
        db.ref('delegates_private').off();
        privateDbRefAttached = false;
    }
    privateDelegatesMap = {};
}

function getDelegatePrivateData(item) {
    if (!item) return {};
    const key = item.firebaseKey || item.id;
    const priv = (key && privateDelegatesMap[key]) ? privateDelegatesMap[key] : {};
    return {
        phone: priv.phone || item.phone || '',
        email: priv.email || item.email || '',
        relatives: Array.isArray(priv.relatives) ? priv.relatives : (Array.isArray(item.relatives) ? item.relatives : [])
    };
}

auth.onAuthStateChanged((user) => {
    currentAdminUser = user || null;
    isAdminLoggedIn = Boolean(user);

    const statusBadge = document.getElementById('ld-auth-status-badge');
    const authIndicator = document.getElementById('admin-auth-indicator');
    const loggedInBox = document.getElementById('admin-logged-in-actions');
    const currentEmailEl = document.getElementById('admin-current-email');
    const headerAdminBtn = document.getElementById('header-admin-btn');

    if (isAdminLoggedIn) {
        attachPrivateDelegatesListener();
        if (statusBadge) {
            statusBadge.textContent = `🔓 BTC: ${user.email || 'Đã xác thực'}`;
            statusBadge.className = 'px-3.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-300/60 text-[11px] font-bold text-emerald-100';
        }
        if (authIndicator) {
            authIndicator.textContent = 'Đã xác thực';
            authIndicator.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700';
        }
        if (loggedInBox) loggedInBox.classList.remove('hidden');
        if (currentEmailEl) currentEmailEl.textContent = user.email || '';
        if (headerAdminBtn) {
            headerAdminBtn.classList.remove('text-fast-textMuted');
            headerAdminBtn.classList.add('text-emerald-600', 'bg-emerald-50');
            headerAdminBtn.title = `BTC đã đăng nhập (${user.email})`;
        }
    } else {
        detachPrivateDelegatesListener();
        if (statusBadge) {
            statusBadge.textContent = '🔒 Chế độ xem (Đăng nhập BTC để quay số)';
            statusBadge.className = 'px-3.5 py-1 rounded-full bg-fast-deeper/70 border border-fast-gold/60 text-[11px] font-bold text-amber-200';
        }
        if (authIndicator) {
            authIndicator.textContent = 'Chưa đăng nhập';
            authIndicator.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500';
        }
        if (loggedInBox) loggedInBox.classList.add('hidden');
        if (currentEmailEl) currentEmailEl.textContent = '';
        if (headerAdminBtn) {
            headerAdminBtn.classList.add('text-fast-textMuted');
            headerAdminBtn.classList.remove('text-emerald-600', 'bg-emerald-50');
            headerAdminBtn.title = 'Quản trị BTC';
        }
    }

    updateDelegatesUI();
    updateWinnerHistoryUI();
    syncHonorAdminControls();
    renderHonorView();
    if (currentPageView === 'sports') {
        renderSportsView();
    }
});

db.ref('delegates').on('value', (snapshot) => {
    const data = snapshot.val();
    allDelegatesData = [];

    if (data) {
        Object.keys(data).forEach(key => {
            allDelegatesData.push({ id: key, firebaseKey: key, ...data[key] });
        });
        allDelegatesData.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }

    updateDelegatesUI();
    syncHonorAdminControls();
    renderHonorView();
    if (currentPageView === 'sports') {
        renderSportsView();
    }
    if (reelPlaying) {
        renderCurrentReelSlide(false);
    }
}, (error) => {
    console.error("Lỗi đọc dữ liệu từ Firebase:", error);
});

db.ref('honorList').on('value', (snapshot) => {
    const val = snapshot.val();
    if (Array.isArray(val)) {
        manualHonorEntries = val.filter(e => e && e.name && e.tenure);
    } else if (val && typeof val === 'object') {
        manualHonorEntries = Object.values(val).filter(e => e && e.name && e.tenure);
    } else {
        manualHonorEntries = [];
    }
    renderHonorView();
}, () => {});

db.ref('luckyDrawWinners').on('value', (snapshot) => {
    const val = snapshot.val();
    const list = [];
    const counts = {
        'Giải Bảy': 0,
        'Giải Sáu': 0,
        'Giải Năm': 0,
        'Giải Tư': 0,
        'Giải Ba': 0,
        'Giải Nhì': 0,
        'Giải Nhất': 0
    };

    if (val) {
        Object.keys(val).forEach(k => {
            const item = { firebaseKey: k, ...val[k] };
            list.push(item);
            if (item.prizeWon && Object.prototype.hasOwnProperty.call(counts, item.prizeWon)) {
                counts[item.prizeWon]++;
            }
        });
        list.sort((a, b) => (b.drawnAt || 0) - (a.drawnAt || 0));
    }

    winningHistory = list;
    prizeCounts = counts;
    updatePrizeCardsUI();
    updateWinnerHistoryUI();
}, () => {});

// ==================== 4. CÂY PHÒNG BAN, CHUẨN HÓA & KIỂM TRA DỮ LIỆU ĐẦU VÀO ====================
const ALLOWED_BRANCH_CODES = new Set(['FHN', 'FDN', 'FSG']);
const ALLOWED_GROUPS = new Set([
    'CBNV FAST Hà Nội (FHN)',
    'CBNV FAST Đà Nẵng (FDN)',
    'CBNV FAST TP.HCM (FSG)'
]);

function populateDepartmentDropdownForForm(prefix, branchCode, selectedValue = '') {
    const deptSelect = document.getElementById(`${prefix}-role`);
    if (!deptSelect) return;

    const cleanBranch = extractBranchCode(branchCode);
    const list = BRANCH_DEPARTMENTS[cleanBranch] || [];

    if (!cleanBranch || list.length === 0) {
        deptSelect.innerHTML = `<option value="">-- Chọn chi nhánh trước --</option>`;
        return;
    }

    const cleanSelected = String(selectedValue || '').trim();
    const options = [...list];
    if (cleanSelected && !options.includes(cleanSelected)) {
        options.unshift(cleanSelected);
    }

    deptSelect.innerHTML = `<option value="">-- Chọn phòng ban (${cleanBranch}) --</option>` +
        options.map(d => `<option value="${escapeHTML(d)}" ${d === cleanSelected ? 'selected' : ''}>${escapeHTML(d)}</option>`).join('');
}

function handleBranchSelectionChange(prefix) {
    const groupSelect = document.getElementById(`${prefix}-group`);
    const deptSelect = document.getElementById(`${prefix}-role`);
    if (!groupSelect || !deptSelect) return;

    const currentDept = deptSelect.value;
    populateDepartmentDropdownForForm(prefix, groupSelect.value, currentDept);
}

function normalizePersonName(rawName) {
    return String(rawName || '')
        .normalize('NFC')
        .replace(/[\u0000-\u001F\u007F<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .filter(Boolean)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

function isValidPersonName(name) {
    if (!name || name.length < 2 || name.length > 80) return false;
    return /^[\p{L}\s'.-]+$/u.test(name);
}

function normalizeVietnamPhone(rawPhone) {
    let digits = String(rawPhone || '').replace(/[^\d+]/g, '').trim();
    if (digits.startsWith('+84')) {
        digits = '0' + digits.slice(3);
    } else if (digits.startsWith('84') && digits.length === 11) {
        digits = '0' + digits.slice(2);
    }
    return digits.replace(/\D/g, '');
}

function isValidVietnamPhone(phone) {
    return /^0(2\d{8,9}|[35789]\d{8})$/.test(phone);
}

function normalizeEmailAddress(rawEmail) {
    return String(rawEmail || '')
        .normalize('NFC')
        .trim()
        .toLowerCase();
}

function isValidEmailAddress(email) {
    if (!email || email.length > 120) return false;
    return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
}

function normalizeShortText(rawText, maxLen = 100) {
    return String(rawText || '')
        .normalize('NFC')
        .replace(/[\u0000-\u001F\u007F<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

function extractBranchCode(groupOrCompany) {
    const text = String(groupOrCompany || '').normalize('NFC').toUpperCase();
    if (text.includes('FHN') || text.includes('HÀ NỘI') || text.includes('HA NOI')) return 'FHN';
    if (text.includes('FDN') || text.includes('FĐN') || text.includes('ĐÀ NẴNG') || text.includes('DA NANG')) return 'FDN';
    if (text.includes('FSG') || text.includes('TP.HCM') || text.includes('HỒ CHÍ MINH') || text.includes('HO CHI MINH') || text.includes('SÀI GÒN')) return 'FSG';
    return '';
}

function normalizeTravelMethod(rawTravel) {
    const t = String(rawTravel || '').normalize('NFC').toLowerCase().trim();
    if (t.includes('máy bay') || t.includes('bay') || t.includes('vdh')) return 'Máy bay';
    if (t.includes('tàu') || t.includes('tau')) return 'Tàu hỏa';
    if (t.includes('tự túc') || t.includes('tu tuc')) return 'Tự túc';
    return 'Máy bay';
}

function normalizeBusLabel(rawBus) {
    const text = normalizeShortText(rawBus, 40);
    if (!text) return '';
    const m = text.match(/^(?:xe\s*)?0*(\d+)$/i);
    if (m) {
        return `Xe ${String(parseInt(m[1], 10)).padStart(2, '0')}`;
    }
    return text;
}

function normalizeAndValidateDelegateInput(rawInput) {
    const name = normalizePersonName(rawInput.name);
    if (!isValidPersonName(name)) {
        return { error: "Họ và tên không hợp lệ (2–80 ký tự, chỉ gồm chữ cái và khoảng trắng)." };
    }

    const group = normalizeShortText(rawInput.group, 100);
    const branch = extractBranchCode(`${rawInput.branch || ''} ${group} ${rawInput.company || ''}`);
    if (!ALLOWED_GROUPS.has(group) || !ALLOWED_BRANCH_CODES.has(branch)) {
        return { error: "Vui lòng chọn đúng Chi nhánh hợp lệ (FHN, FDN hoặc FSG)." };
    }

    const role = normalizeShortText(rawInput.role, 80);
    if (!role) {
        return { error: "Vui lòng chọn Phòng ban / Bộ phận thuộc chi nhánh." };
    }

    const phone = normalizeVietnamPhone(rawInput.phone);
    if (!isValidVietnamPhone(phone)) {
        return { error: "Số điện thoại không hợp lệ (cần đúng định dạng SĐT Việt Nam 10–11 số, bắt đầu bằng 0 hoặc +84)." };
    }

    const email = normalizeEmailAddress(rawInput.email);
    if (email && !isValidEmailAddress(email)) {
        return { error: "Địa chỉ Email không hợp lệ (ví dụ: tenban@fast.com.vn), hoặc bạn có thể để trống." };
    }

    const company = normalizeShortText(rawInput.company, 100) || group;
    const travel = normalizeTravelMethod(rawInput.travel);
    const activity = normalizeShortText(rawInput.activity, 100) || 'Tham dự trọn gói';
    const bus = normalizeBusLabel(rawInput.bus);

    const validSports = Array.isArray(rawInput.sports)
        ? Array.from(new Set(rawInput.sports.filter(s => SPORTS_LIST.includes(s))))
        : [];

    const allowedRelations = new Set(['Vợ/Chồng', 'Con cái', 'Bố/Mẹ']);
    const allowedRelTypes = new Set([
        'Người lớn (Từ 12 tuổi)',
        'Người cao tuổi (Từ 60 tuổi)',
        'Trẻ em (2 - 12 tuổi)',
        'Trẻ em (Dưới 2 tuổi)',
        'Người lớn',
        'Trẻ em (> 6 tuổi)',
        'Trẻ em (< 6 tuổi)'
    ]);
    const validRelatives = [];

    if (Array.isArray(rawInput.relatives)) {
        for (const rel of rawInput.relatives) {
            const rawRelName = String(rel?.name || '').trim();
            if (!rawRelName) continue;
            const cleanRelName = normalizePersonName(rawRelName);
            if (!isValidPersonName(cleanRelName)) {
                return { error: `Tên người thân "${rawRelName}" không hợp lệ (2–80 ký tự chữ).` };
            }
            const relation = allowedRelations.has(rel.relation) ? rel.relation : 'Vợ/Chồng';
            const type = allowedRelTypes.has(rel.type) ? rel.type : 'Người lớn (Từ 12 tuổi)';
            const isChild = type.startsWith('Trẻ em');
            const rawDob = normalizeShortText(rel.dob, 20);
            if (isChild) {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDob)) {
                    return { error: `Vui lòng nhập đầy đủ ngày tháng năm sinh cho trẻ em "${cleanRelName}".` };
                }
            }
            validRelatives.push({
                name: cleanRelName,
                relation,
                type,
                dob: isChild ? rawDob : null
            });
        }
    }

    return {
        data: {
            name,
            group,
            branch,
            company,
            role,
            phone,
            email,
            travel,
            activity,
            bus,
            sports: validSports,
            relatives: validRelatives.length > 0 ? validRelatives : null
        }
    };
}

// ==================== 5. PHÂN XE 45 CHỖ TỰ ĐỘNG THEO CHI NHÁNH & PHÒNG BAN ====================
function getDelegateSeatCount(item) {
    return 1 + getRelativesCount(item);
}

function getBranchStartBusNumber(branchCode) {
    const clean = extractBranchCode(branchCode);
    return BRANCH_BUS_START[clean] || 1;
}

function allocateNextBusNumberForBranch(branchCode, existingBusNumbersSet) {
    const startNum = getBranchStartBusNumber(branchCode);
    let candidate = startNum;
    while (existingBusNumbersSet.has(candidate)) {
        candidate++;
    }
    existingBusNumbersSet.add(candidate);
    return candidate;
}

function suggestBusForNewRegistration(branchCode, deptName, newSeats = 1) {
    const cleanBranch = extractBranchCode(branchCode);
    const cleanDept = String(deptName || '').trim();
    const seatsNeeded = Math.max(1, Number(newSeats) || 1);

    const busMap = new Map();
    const usedBusNumbers = new Set();

    allDelegatesData.forEach(d => {
        const rawBus = normalizeBusLabel(d.bus);
        const match = rawBus.match(/(\d+)/);
        if (match) {
            usedBusNumbers.add(parseInt(match[1], 10));
        }

        if (!rawBus) return;
        const dBranch = getMemberBranch(d);
        if (dBranch !== cleanBranch) return;

        const dDept = String(d.role || d.department || '').trim();
        const dSeats = getDelegateSeatCount(d);

        if (!busMap.has(rawBus)) {
            busMap.set(rawBus, {
                label: rawBus,
                branch: dBranch,
                usedSeats: 0,
                hasSameDept: false
            });
        }
        const b = busMap.get(rawBus);
        b.usedSeats += dSeats;
        if (cleanDept && dDept === cleanDept) {
            b.hasSameDept = true;
        }
    });

    const candidates = Array.from(busMap.values()).filter(
        b => b.usedSeats + seatsNeeded <= BUS_CAPACITY
    );

    const sameDeptCandidates = candidates
        .filter(b => b.hasSameDept)
        .sort((a, b) => b.usedSeats - a.usedSeats);
    if (sameDeptCandidates.length > 0) {
        return sameDeptCandidates[0].label;
    }

    const otherDeptCandidates = candidates
        .sort((a, b) => b.usedSeats - a.usedSeats);
    if (otherDeptCandidates.length > 0) {
        return otherDeptCandidates[0].label;
    }

    const nextNum = allocateNextBusNumberForBranch(cleanBranch, usedBusNumbers);
    return `Xe ${String(nextNum).padStart(2, '0')}`;
}

function computeAutoBusPlan(delegates) {
    const branchOrder = ['FHN', 'FDN', 'FSG'];
    const assignments = new Map();
    const buses = [];
    const usedBusNumbers = new Set();

    branchOrder.forEach(branchCode => {
        const branchMembers = delegates.filter(d => getMemberBranch(d) === branchCode);
        if (branchMembers.length === 0) return;

        const deptGroupsMap = new Map();
        branchMembers.forEach(m => {
            const dept = String(m.role || m.department || 'Chưa phân phòng ban').trim();
            if (!deptGroupsMap.has(dept)) deptGroupsMap.set(dept, []);
            deptGroupsMap.get(dept).push(m);
        });

        const sortedDepts = Array.from(deptGroupsMap.entries()).sort((a, b) => b[1].length - a[1].length);
        const remainingUnits = [];
        sortedDepts.forEach(([dept, members]) => {
            const sortedMembers = [...members].sort((a, b) => getDelegateSeatCount(b) - getDelegateSeatCount(a));
            sortedMembers.forEach(m => {
                remainingUnits.push({
                    item: m,
                    dept,
                    seats: getDelegateSeatCount(m)
                });
            });
        });

        while (remainingUnits.length > 0) {
            const busNumber = allocateNextBusNumberForBranch(branchCode, usedBusNumbers);
            const busLabel = `Xe ${String(busNumber).padStart(2, '0')}`;
            const currentBus = {
                busNumber,
                busLabel,
                branch: branchCode,
                usedSeats: 0,
                members: []
            };

            const first = remainingUnits.shift();
            currentBus.usedSeats += first.seats;
            currentBus.members.push(first);

            while (currentBus.usedSeats < BUS_CAPACITY && remainingUnits.length > 0) {
                const freeSeats = BUS_CAPACITY - currentBus.usedSeats;
                const lastDept = currentBus.members[currentBus.members.length - 1].dept;

                let nextIdx = remainingUnits.findIndex(u => u.dept === lastDept && u.seats <= freeSeats);

                if (nextIdx === -1) {
                    let bestSeats = -1;
                    remainingUnits.forEach((u, idx) => {
                        if (u.seats <= freeSeats && u.seats > bestSeats) {
                            bestSeats = u.seats;
                            nextIdx = idx;
                        }
                    });
                }

                if (nextIdx === -1) break;

                const picked = remainingUnits.splice(nextIdx, 1)[0];
                currentBus.usedSeats += picked.seats;
                currentBus.members.push(picked);
            }

            currentBus.members.forEach(u => {
                const key = u.item.firebaseKey || u.item.id;
                assignments.set(key, {
                    busLabel: currentBus.busLabel,
                    branch: branchCode,
                    seats: u.seats
                });
            });
            buses.push(currentBus);
        }
    });

    return { assignments, buses };
}

async function runAutoBusAssignment() {
    if (!requireAdminAuth('đề xuất chia xe 45 chỗ tự động')) return;
    if (!allDelegatesData.length) {
        showToast("Chưa có dữ liệu đại biểu để chia xe.");
        return;
    }

    const { assignments, buses } = computeAutoBusPlan(allDelegatesData);
    if (buses.length === 0) {
        alert("Không có dữ liệu hợp lệ để phân xe.");
        return;
    }

    const previewLines = buses.slice(0, 10).map(
        b => `• ${b.busLabel} (${b.branch}): ${b.usedSeats}/${BUS_CAPACITY} ghế`
    );
    if (buses.length > 10) {
        previewLines.push(`... và ${buses.length - 10} xe tiếp theo (tổng ${buses.length} xe).`);
    }

    const ok = confirm(
        `ĐỀ XUẤT PHÂN XE 45 CHỖ TỰ ĐỘNG (FHN từ 01 · FDN từ 20 · FSG từ 30):\n\n` +
        previewLines.join('\n') +
        `\n\nBấm OK để cập nhật nhãn xe cho toàn bộ danh sách (nhập/chọn "Xe 01" để xem full danh sách và xuất CSV).`
    );
    if (!ok) return;

    try {
        const updates = {};
        allDelegatesData.forEach(item => {
            const key = item.firebaseKey || item.id;
            if (!key) return;
            const assigned = assignments.get(key);
            if (assigned) {
                updates[`${key}/bus`] = assigned.busLabel;
            }
        });

        await db.ref('delegates').update(updates);
        showToast(`Đã cập nhật phân xe tự động (${buses.length} xe 45 chỗ)!`);
    } catch (err) {
        console.error("Lỗi lưu phân xe tự động:", err);
        alert("Không thể lưu phân xe. Vui lòng kiểm tra quyền BTC.");
    }
}

// ==================== 6. ĐIỀU HƯỚNG VIEW & MENU ====================
function switchExploreSubTab(subTab) {
    const validTabs = ['delegates', 'sports', 'stories'];
    currentExploreSubTab = validTabs.includes(subTab) ? subTab : 'delegates';

    const boxes = {
        delegates: document.getElementById('explore-sub-delegates'),
        sports: document.getElementById('explore-sub-sports'),
        stories: document.getElementById('explore-sub-stories')
    };
    const btns = {
        delegates: document.getElementById('explore-subtab-delegates'),
        sports: document.getElementById('explore-subtab-sports'),
        stories: document.getElementById('explore-subtab-stories')
    };

    validTabs.forEach(tab => {
        const isActive = tab === currentExploreSubTab;
        if (boxes[tab]) {
            if (isActive) boxes[tab].classList.remove('hidden');
            else boxes[tab].classList.add('hidden');
        }
        if (btns[tab]) {
            btns[tab].className = isActive
                ? 'px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold bg-fast-dark text-white shadow-2xs transition'
                : 'px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-slate-600 hover:bg-slate-100 transition';
        }
    });

    if (currentExploreSubTab === 'sports') {
        selectSportTab(currentSportTab);
    } else if (currentExploreSubTab === 'stories') {
        renderStoriesList();
    } else {
        updateDelegatesUI();
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

const PICKLEBALL_EXTERNAL_URL = 'https://vehicles.github.io/pickleball-fast-30/';

function openSportDisciplinePage(sportName, openPickleExternal = false) {
    if (sportName === 'Pickleball') {
        if (openPickleExternal) {
            window.open(PICKLEBALL_EXTERNAL_URL, '_blank', 'noopener,noreferrer');
        }
        switchPageView('pickleball');
        return;
    }
    selectSportTab(sportName);
    switchPageView('sports');
}

function renderTournamentView() {
    let totalRegs = 0;
    const branchCounts = { FHN: 0, FDN: 0, FSG: 0 };
    allDelegatesData.forEach(d => {
        const sp = Array.isArray(d.sports) ? d.sports.filter(s => SPORTS_LIST.includes(s)) : [];
        if (sp.length > 0) {
            totalRegs += sp.length;
            const br = getMemberBranch(d);
            if (branchCounts[br] !== undefined) branchCounts[br] += sp.length;
        }
    });

    const totEl = document.getElementById('tourney-total-registrations');
    if (totEl) totEl.textContent = totalRegs;
    const fhnEl = document.getElementById('tourney-count-fhn');
    if (fhnEl) fhnEl.textContent = branchCounts.FHN;
    const fdnEl = document.getElementById('tourney-count-fdn');
    if (fdnEl) fdnEl.textContent = branchCounts.FDN;
    const fsgEl = document.getElementById('tourney-count-fsg');
    if (fsgEl) fsgEl.textContent = branchCounts.FSG;

    const cardsBox = document.getElementById('tournament-sports-cards');
    if (!cardsBox) return;

    const sportMeta = {
        'Pickleball': {
            icon: '🏓',
            schedule: 'Sáng 10/07 · Sân Pickleball FLC',
            desc: 'Danh sách FHN – FDN – FSG, bảng xếp hạng & liên kết trực tiếp tới trang giải Pickleball FAST 30.',
            actionLabel: 'Mở trang Pickleball',
            extraBtn: ''
        },
        'Bóng đá': {
            icon: '⚽',
            schedule: '10–11/07 · Sân bóng FLC Quảng Bình',
            desc: 'Danh sách VĐV 3 miền FHN – FDN – FSG và bảng xếp hạng giải đấu nội bộ.',
            actionLabel: 'Mở trang Bóng đá',
            extraBtn: ''
        },
        'Cầu lông': {
            icon: '🏸',
            schedule: 'Sáng 10/07 · Sân Cầu lông FLC',
            desc: 'Danh sách VĐV FHN – FDN – FSG, tự động bắt cặp và sinh lịch thi đấu.',
            actionLabel: 'Mở trang Cầu lông',
            extraBtn: ''
        }
    };

    cardsBox.innerHTML = SPORTS_LIST.map(sport => {
        const meta = sportMeta[sport] || { icon: '🏅', schedule: '10–11/07/2027', desc: '', actionLabel: 'Xem chi tiết', extraBtn: '' };
        const athletes = allDelegatesData.filter(d => Array.isArray(d.sports) && d.sports.includes(sport));
        const fhnC = athletes.filter(d => getMemberBranch(d) === 'FHN').length;
        const fdnC = athletes.filter(d => getMemberBranch(d) === 'FDN').length;
        const fsgC = athletes.filter(d => getMemberBranch(d) === 'FSG').length;
        const cardClick = `openSportDisciplinePage('${escapeHTML(sport)}', false)`;

        return `
            <div onclick="${cardClick}" class="cursor-pointer bg-fast-card rounded-3xl p-6 border border-fast-border shadow-sm hover:border-fast-primary transition-all flex flex-col justify-between space-y-4 group">
                <div class="space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-2xl">${meta.icon}</span>
                        <span class="px-3 py-1 rounded-full bg-fast-primary/10 text-fast-dark text-xs font-extrabold">${athletes.length} VĐV</span>
                    </div>
                    <h3 class="font-display font-extrabold text-xl text-fast-dark group-hover:text-fast-primary transition-colors">${escapeHTML(sport)}</h3>
                    <div class="text-xs font-bold text-fast-primary">${escapeHTML(meta.schedule)}</div>
                    <p class="text-xs text-fast-textMuted leading-relaxed">${escapeHTML(meta.desc)}</p>
                    <div class="grid grid-cols-3 gap-1.5 pt-1 text-center text-[11px]">
                        <div class="p-1.5 rounded-xl bg-fast-body border border-fast-border"><strong class="text-fast-dark">FHN:</strong> ${fhnC}</div>
                        <div class="p-1.5 rounded-xl bg-fast-body border border-fast-border"><strong class="text-fast-dark">FDN:</strong> ${fdnC}</div>
                        <div class="p-1.5 rounded-xl bg-fast-body border border-fast-border"><strong class="text-fast-dark">FSG:</strong> ${fsgC}</div>
                    </div>
                </div>
                <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button type="button" onclick="event.stopPropagation(); openSportDisciplinePage('${escapeHTML(sport)}', false);" class="flex-1 px-4 py-2.5 rounded-2xl bg-fast-dark hover:bg-fast-primary text-white text-xs font-extrabold transition">
                        ${escapeHTML(meta.actionLabel)} →
                    </button>
                    ${meta.extraBtn}
                </div>
            </div>
        `;
    }).join('');
}

function switchPageView(view, subTab = null) {
    if (view === 'honor') {
        navigateToHomeSection('vinh-danh');
        return;
    }
    const targetView = view === 'explore' ? (subTab || 'delegates') : view;
    currentPageView = targetView;
    if (targetView === 'home') {
        setActiveDesktopNav(null);
    }

    const views = {
        home: document.getElementById('home-view'),
        program: document.getElementById('program-view'),
        register: document.getElementById('register-view'),
        tournament: document.getElementById('tournament-view'),
        pickleball: document.getElementById('pickleball-view'),
        delegates: document.getElementById('delegates-view'),
        sports: document.getElementById('sports-view'),
        stories: document.getElementById('stories-view'),
        luckydraw: document.getElementById('luckydraw-view')
    };

    Object.keys(views).forEach(key => {
        if (!views[key]) return;
        if (key === targetView) {
            views[key].classList.remove('hidden');
        } else {
            views[key].classList.add('hidden');
        }
    });

    if (targetView === 'home') {
        setActiveDesktopNav(null);
        renderHonorView();
    } else {
        setActiveDesktopNav(`nav-link-${targetView}`);
    }

    if (targetView === 'register') {
        resetPageRegisterForm();
    } else if (targetView === 'tournament') {
        renderTournamentView();
    } else if (targetView === 'pickleball') {
        renderPickleballPage();
    } else if (targetView === 'delegates') {
        updateDelegatesUI();
    } else if (targetView === 'sports') {
        selectSportTab(currentSportTab);
    } else if (targetView === 'stories') {
        renderStoriesList();
    } else if (targetView === 'luckydraw') {
        selectPrizeCard(currentPrize);
        updatePrizeCardsUI();
        updateWinnerHistoryUI();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

const DESKTOP_NAV_IDS = [
    'nav-link-program',
    'nav-link-dia-diem',
    'nav-link-an-pham',
    'nav-link-vinh-danh',
    'nav-link-btc',
    'nav-link-tournament',
    'nav-link-delegates',
    'nav-link-sports',
    'nav-link-stories',
    'nav-link-luckydraw'
];

function setActiveDesktopNav(activeId = null) {
    DESKTOP_NAV_IDS.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if (activeId && id === activeId) {
            el.classList.add('nav-link-active');
        } else {
            el.classList.remove('nav-link-active');
        }
    });
}

let isManualNavScrolling = false;
let manualNavScrollTimer = null;

function navigateToHomeSection(sectionId) {
    if (currentPageView !== 'home') {
        switchPageView('home');
    }
    isManualNavScrolling = true;
    clearTimeout(manualNavScrollTimer);
    manualNavScrollTimer = setTimeout(() => {
        isManualNavScrolling = false;
    }, 900);

    setActiveDesktopNav(`nav-link-${sectionId}`);
    setTimeout(() => {
        const targetElement = document.getElementById(sectionId);
        if (targetElement) {
            targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, 60);
}

const HOME_SCROLL_SECTIONS = ['dia-diem', 'an-pham', 'vinh-danh', 'btc'];
let scrollSpyTicking = false;

function updateDesktopNavOnScroll() {
    if (currentPageView !== 'home' || isManualNavScrolling) return;

    const triggerLine = window.scrollY + 180;
    let activeSection = null;

    for (const secId of HOME_SCROLL_SECTIONS) {
        const el = document.getElementById(secId);
        if (!el) continue;
        const top = el.offsetTop;
        const bottom = top + el.offsetHeight;
        if (triggerLine >= top && triggerLine < bottom) {
            activeSection = secId;
            break;
        }
    }

    if (!activeSection) {
        const firstEl = document.getElementById(HOME_SCROLL_SECTIONS[0]);
        if (firstEl && triggerLine < firstEl.offsetTop) {
            setActiveDesktopNav(null);
            return;
        }
        const lastId = HOME_SCROLL_SECTIONS[HOME_SCROLL_SECTIONS.length - 1];
        const lastEl = document.getElementById(lastId);
        if (lastEl && triggerLine >= lastEl.offsetTop + lastEl.offsetHeight) {
            activeSection = lastId;
        }
    }

    setActiveDesktopNav(activeSection ? `nav-link-${activeSection}` : null);
}

window.addEventListener('scroll', () => {
    if (scrollSpyTicking) return;
    scrollSpyTicking = true;
    requestAnimationFrame(() => {
        updateDesktopNavOnScroll();
        scrollSpyTicking = false;
    });
}, { passive: true });

let isMobileMenuOpen = false;
function setMobileMenuIconState(isOpen) {
    const wrapper = document.getElementById('menu-toggle-wrapper');
    if (wrapper) {
        wrapper.innerHTML = isOpen
            ? '<i id="menu-toggle-icon" data-lucide="x" class="w-6 h-6 transition-transform duration-300"></i>'
            : '<i id="menu-toggle-icon" data-lucide="menu" class="w-6 h-6 transition-transform duration-300"></i>';
    } else {
        const menuIcon = document.getElementById('menu-toggle-icon');
        if (menuIcon) {
            menuIcon.setAttribute('data-lucide', isOpen ? 'x' : 'menu');
        }
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function toggleMobileMenu() {
    isMobileMenuOpen = !isMobileMenuOpen;
    const mobileMenu = document.getElementById('mobile-menu');

    if (isMobileMenuOpen) {
        if (mobileMenu) mobileMenu.classList.remove('hidden');
        setMobileMenuIconState(true);
    } else {
        closeMobileMenu();
    }
}

function collapseMobileExploreSubmenu() {
    const sub = document.getElementById('mobile-explore-submenu');
    const chev = document.getElementById('mobile-explore-chevron');
    if (sub) sub.classList.add('hidden');
    if (chev) chev.classList.remove('rotate-180');
}

function toggleMobileExploreSubmenu() {
    const sub = document.getElementById('mobile-explore-submenu');
    const chev = document.getElementById('mobile-explore-chevron');
    if (!sub) return;
    const willOpen = sub.classList.contains('hidden');
    sub.classList.toggle('hidden', !willOpen);
    if (chev) chev.classList.toggle('rotate-180', willOpen);
}

function toggleDesktopExploreMenu(event) {
    if (event) event.stopPropagation();
    const menu = document.getElementById('desktop-explore-menu');
    const chev = document.getElementById('desktop-explore-chevron');
    if (!menu) return;
    const willOpen = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !willOpen);
    if (chev) chev.classList.toggle('rotate-180', willOpen);
}

function closeDesktopExploreMenu() {
    const menu = document.getElementById('desktop-explore-menu');
    const chev = document.getElementById('desktop-explore-chevron');
    if (menu) menu.classList.add('hidden');
    if (chev) chev.classList.remove('rotate-180');
}

function selectExploreChildAndCollapse(targetView) {
    collapseMobileExploreSubmenu();
    closeDesktopExploreMenu();
    closeMobileMenu();
    switchPageView(targetView);
}

function switchConNguoiFastSection(sec) {
    const honorBtn = document.getElementById('cnfast-subtab-honor');
    const emagBtn = document.getElementById('cnfast-subtab-emag');
    const honorBlock = document.getElementById('cnfast-honor-block');
    const emagBlock = document.getElementById('cnfast-emag-block');
    const isEmag = sec === 'emag';

    if (honorBlock) honorBlock.classList.toggle('hidden', isEmag);
    if (emagBlock) emagBlock.classList.toggle('hidden', !isEmag);

    if (honorBtn) {
        honorBtn.className = !isEmag
            ? 'px-4 py-2 rounded-xl text-xs font-extrabold bg-fast-dark text-white transition'
            : 'px-4 py-2 rounded-xl text-xs font-extrabold text-fast-textMain hover:bg-fast-body transition';
    }
    if (emagBtn) {
        emagBtn.className = isEmag
            ? 'px-4 py-2 rounded-xl text-xs font-extrabold bg-fast-dark text-white transition'
            : 'px-4 py-2 rounded-xl text-xs font-extrabold text-fast-textMain hover:bg-fast-body transition';
    }
}

document.addEventListener('click', (e) => {
    const dd = document.getElementById('desktop-explore-dropdown');
    if (dd && !dd.contains(e.target)) {
        closeDesktopExploreMenu();
    }
});

function closeMobileMenu() {
    isMobileMenuOpen = false;
    collapseMobileExploreSubmenu();
    const mobileMenu = document.getElementById('mobile-menu');
    if (mobileMenu) mobileMenu.classList.add('hidden');
    setMobileMenuIconState(false);
}

// ==================== 7. NÉN ẢNH NHỎ GỌN CHO REALTIME DATABASE (GÓI FREE) ====================
function compressAvatarToSquareDataUrl(file, maxSize = AVATAR_TARGET_SIZE, quality = AVATAR_TARGET_QUALITY) {
    return new Promise((resolve, reject) => {
        const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
        if (!file || !allowedMimes.has(file.type)) {
            reject(new Error("Chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WEBP."));
            return;
        }
        if (file.size > MAX_AVATAR_RAW_BYTES) {
            reject(new Error("Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhẹ hơn."));
            return;
        }

        const reader = new FileReader();
        reader.onload = (ev) => {
            const img = new Image();
            img.onload = () => {
                const side = Math.min(img.width, img.height);
                const sx = Math.floor((img.width - side) / 2);
                const sy = Math.floor((img.height - side) / 2);

                const canvas = document.createElement('canvas');
                canvas.width = maxSize;
                canvas.height = maxSize;
                const ctx = canvas.getContext('2d');
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);

                let compressed = canvas.toDataURL('image/jpeg', quality);
                if (compressed.length > MAX_AVATAR_DATAURL_CHARS) {
                    compressed = canvas.toDataURL('image/jpeg', 0.52);
                }
                if (compressed.length > MAX_AVATAR_DATAURL_CHARS) {
                    reject(new Error("Ảnh sau nén vẫn vượt ngưỡng dung lượng cho phép. Vui lòng chọn ảnh khác."));
                    return;
                }
                resolve(compressed);
            };
            img.onerror = () => reject(new Error("Không thể đọc ảnh đã chọn."));
            img.src = ev.target.result;
        };
        reader.onerror = () => reject(new Error("Lỗi khi tải file ảnh."));
        reader.readAsDataURL(file);
    });
}

async function hashPhoneForLookup(normalizedPhone) {
    const clean = normalizeVietnamPhone(normalizedPhone);
    if (!clean) return '';
    const input = PHONE_HASH_SALT + clean;
    if (window.crypto && window.crypto.subtle) {
        const encoded = new TextEncoder().encode(input);
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoded);
        return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    // Fallback nhẹ nếu trình duyệt chạy trên HTTP không có crypto.subtle
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return 'fnv-' + (h >>> 0).toString(16);
}

function isSafeAvatarDataUrl(val) {
    return typeof val === 'string'
        && val.length <= MAX_AVATAR_DATAURL_CHARS
        && SAFE_AVATAR_DATAURL_REGEX.test(val);
}

function resolveAvatarForDatabase(avatarValue) {
    if (!isSafeAvatarDataUrl(avatarValue)) return null;
    return avatarValue;
}

function setAvatarPreviewUI(prefix, dataUrl) {
    pendingAvatarData[prefix] = dataUrl || '';
    const imgEl = document.getElementById(`${prefix}-avatar-preview`);
    const phEl = document.getElementById(`${prefix}-avatar-placeholder`);
    const clearBtn = document.getElementById(`${prefix}-avatar-clear`);

    if (dataUrl) {
        if (imgEl) {
            imgEl.src = dataUrl;
            imgEl.classList.remove('hidden');
        }
        if (phEl) phEl.classList.add('hidden');
        if (clearBtn) clearBtn.classList.remove('hidden');
    } else {
        if (imgEl) {
            imgEl.src = '';
            imgEl.classList.add('hidden');
        }
        if (phEl) phEl.classList.remove('hidden');
        if (clearBtn) clearBtn.classList.add('hidden');
    }
}

function handleAvatarFileChange(event, prefix) {
    const file = event.target?.files?.[0];
    if (!file) return;

    compressAvatarToSquareDataUrl(file, AVATAR_TARGET_SIZE, AVATAR_TARGET_QUALITY)
        .then((dataUrl) => {
            const approxKb = Math.round((dataUrl.length * 3) / 4 / 1024);
            setAvatarPreviewUI(prefix, dataUrl);
            showToast(`Đã nén ảnh chân dung (~${approxKb} KB) cho thẻ đại biểu!`);
        })
        .catch((err) => {
            alert(err.message || "Không thể xử lý ảnh.");
            event.target.value = '';
        });
}

function clearAvatarSelection(prefix) {
    const fileInput = document.getElementById(`${prefix}-avatar-file`);
    if (fileInput) fileInput.value = '';
    setAvatarPreviewUI(prefix, '');
}

function getDelegateAvatarKey(item) {
    return String(item?.delegateKey || item?.firebaseKey || item?.id || '').trim();
}

function delegateHasRemoteAvatar(item) {
    if (!item) return false;
    const key = getDelegateAvatarKey(item);
    if (key && avatarCache.has(key)) return false; // Đã tải xong (có hoặc không có ảnh)
    if (isSafeAvatarDataUrl(item.avatar)) return false;
    return Boolean(item.hasAvatar && key);
}

function getDelegateAvatarSrc(item) {
    const key = getDelegateAvatarKey(item);
    if (key && avatarCache.has(key)) {
        const cached = avatarCache.get(key);
        if (isSafeAvatarDataUrl(cached)) return cached;
    }
    if (item && isSafeAvatarDataUrl(item.avatar)) {
        if (key) avatarCache.set(key, item.avatar);
        return item.avatar;
    }
    const initials = encodeURIComponent((item?.name || 'FAST 30').trim().slice(0, 2).toUpperCase());
    return `https://ui-avatars.com/api/?name=${initials}&background=00686B&color=FDE047&size=256&bold=true`;
}

function getAvatarImgAttrs(item) {
    const key = getDelegateAvatarKey(item);
    const needLazy = delegateHasRemoteAvatar(item);
    return `loading="lazy" decoding="async" data-avatar-key="${escapeHTML(key)}" data-has-avatar="${needLazy ? '1' : '0'}"`;
}

function loadAvatarByKey(key) {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) return Promise.resolve(null);
    if (avatarCache.has(cleanKey)) {
        return Promise.resolve(avatarCache.get(cleanKey));
    }
    if (avatarPendingFetches.has(cleanKey)) {
        return avatarPendingFetches.get(cleanKey);
    }

    const req = db.ref('avatars/' + cleanKey).once('value')
        .then((snap) => {
            const raw = snap.val();
            const safeUrl = isSafeAvatarDataUrl(raw) ? raw : null;
            avatarCache.set(cleanKey, safeUrl);
            if (safeUrl) {
                document.querySelectorAll(`img[data-avatar-key="${cleanKey}"]`).forEach(img => {
                    img.src = safeUrl;
                    img.setAttribute('data-has-avatar', '0');
                });
            }
            return safeUrl;
        })
        .catch(() => {
            avatarCache.set(cleanKey, null);
            return null;
        })
        .finally(() => {
            avatarPendingFetches.delete(cleanKey);
        });

    avatarPendingFetches.set(cleanKey, req);
    return req;
}

function ensureLazyAvatarObserver() {
    if (lazyAvatarObserver || typeof IntersectionObserver === 'undefined') return lazyAvatarObserver;
    lazyAvatarObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const img = entry.target;
            const key = img.getAttribute('data-avatar-key');
            observer.unobserve(img);
            if (key) {
                loadAvatarByKey(key);
            }
        });
    }, { rootMargin: '180px 0px' });
    return lazyAvatarObserver;
}

function hydrateLazyAvatars(rootEl = document) {
    const imgs = rootEl.querySelectorAll('img[data-has-avatar="1"][data-avatar-key]');
    if (!imgs.length) return;
    const observer = ensureLazyAvatarObserver();
    imgs.forEach(img => {
        const key = img.getAttribute('data-avatar-key');
        if (!key) return;
        if (avatarCache.has(key)) {
            const cached = avatarCache.get(key);
            if (isSafeAvatarDataUrl(cached)) img.src = cached;
            img.setAttribute('data-has-avatar', '0');
            return;
        }
        if (observer) {
            observer.observe(img);
        } else {
            loadAvatarByKey(key);
        }
    });
}

function buildDelegateBadgeCardHtml(item) {
    const avatarSrc = getDelegateAvatarSrc(item);
    const branch = getMemberBranch(item);
    const sportsList = Array.isArray(item.sports) && item.sports.length ? item.sports.join(', ') : 'Chưa chọn';
    const busLabel = normalizeBusLabel(item.bus);
    const rels = isAdminLoggedIn ? getRelativesArray(item) : [];
    const relCount = getRelativesCount(item);

    const relativesBlock = relCount > 0
        ? `
            <div class="pt-3.5 border-t border-white/15 text-xs sm:text-sm">
                <div class="font-bold text-[#FDE047] mb-2">👨‍👩‍👧 Người thân đi kèm (${relCount})</div>
                ${rels.length > 0 ? `
                    <div class="flex flex-wrap gap-2">
                        ${rels.map(r => `
                            <span class="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white/95 font-medium">
                                ${escapeHTML(r.name || 'Người đi kèm')}${r.relation ? ` · ${escapeHTML(r.relation)}` : ''}${r.dob ? ` · NS ${escapeHTML(formatDobDisplay(r.dob))}` : ''}
                            </span>
                        `).join('')}
                    </div>
                ` : `<div class="text-xs text-teal-100/90">Đã đăng ký kèm ${relCount} người thân (thông tin chi tiết được bảo mật).</div>`}
            </div>
        `
        : '';

    const busRowHtml = busLabel
        ? `
            <div class="px-4 py-3 rounded-2xl bg-black/20 border border-white/10 flex items-center justify-between gap-3">
                <span class="text-teal-100/80 shrink-0">Xe di chuyển resort</span>
                <strong class="text-[#FDE047] text-right">🚌 ${escapeHTML(busLabel)}</strong>
            </div>
        `
        : '';

    return `
        <div class="relative rounded-[32px] overflow-hidden border-2 border-[#E5C158] shadow-[0_24px_65px_rgba(0,0,0,0.6)] text-white"
             style="background: radial-gradient(circle at 90% 12%, rgba(253, 224, 71, 0.24), transparent 42%), radial-gradient(circle at 12% 88%, rgba(255, 107, 53, 0.22), transparent 45%), linear-gradient(145deg, #003E41 0%, #00686B 55%, #00898E 100%);">

            <div class="px-4 sm:px-8 py-3 sm:py-3.5 bg-[#00282A]/80 border-b border-[#E5C158]/35 flex items-center justify-between gap-2 pr-12 sm:pr-14">
                <div class="flex items-center gap-2 min-w-0">
                    ${buildFast30CardLogoHtml()}
                    <span class="text-[11px] sm:text-sm font-extrabold uppercase tracking-wider sm:tracking-[0.14em] text-[#FDE047] truncate">
                        FAST 30 NĂM<br>1997–2027
                    </span>
                </div>
                <span class="px-3 py-1 rounded-full bg-[#FF6B35] text-white font-mono text-xs sm:text-sm font-extrabold shadow whitespace-nowrap shrink-0">
                    ${escapeHTML(item.code || 'FAST30-XXXX')}
                </span>
            </div>

            <div class="p-5 sm:p-8 space-y-5">
                <div class="flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
                    <div class="relative shrink-0">
                        <div class="w-28 h-28 sm:w-32 sm:h-32 rounded-3xl p-1.5 bg-gradient-to-br from-[#FDE047] via-amber-300 to-[#FF6B35] shadow-xl">
                            <img src="${avatarSrc}" ${getAvatarImgAttrs(item)} alt="${escapeHTML(item.name || 'CBNV')}" class="w-full h-full object-cover rounded-[20px] bg-white">
                        </div>
                    </div>

                    <div class="min-w-0 flex-1 w-full text-center sm:text-left space-y-1.5">
                        <span class="inline-block px-3 py-1 rounded-xl bg-white/15 border border-[#FDE047]/40 text-[11px] font-extrabold uppercase tracking-wider text-[#FDE047]">
                            CHI NHÁNH ${escapeHTML(branch)}
                        </span>

                        <div class="flex items-center justify-center sm:justify-between gap-2.5 flex-wrap">
                            <h4 class="font-display font-extrabold text-2xl sm:text-3xl text-white leading-snug break-words">
                                ${escapeHTML(item.name || '')}
                            </h4>
                        </div>

                        <p class="text-sm text-teal-100 font-semibold">
                            ${escapeHTML(item.role || item.group || 'CBNV FAST')}
                        </p>
                        <p class="text-xs sm:text-sm text-amber-200/95 font-medium">
                            FLC Quảng Bình · 09–12/07/2027 (4N3Đ)
                        </p>
                    </div>
                </div>

                <div class="grid grid-cols-1 gap-2.5 pt-4 border-t border-white/15 text-xs sm:text-sm">
                    <div class="px-4 py-3 rounded-2xl bg-black/20 border border-white/10 flex items-center justify-between gap-3">
                        <span class="text-teal-100/80 shrink-0">Chương trình</span>
                        <strong class="text-white text-right">${escapeHTML(item.activity || '—')}</strong>
                    </div>
                    <div class="px-4 py-3 rounded-2xl bg-black/20 border border-white/10 flex items-center justify-between gap-3">
                        <span class="text-teal-100/80 shrink-0">Môn thể thao</span>
                        <strong class="text-[#FDE047] text-right">${escapeHTML(sportsList)}</strong>
                    </div>
                    ${busRowHtml}
                </div>

                ${relativesBlock}

                <div class="pt-3 border-t border-white/15 text-center text-xs sm:text-sm text-amber-100/95 italic">
                    “Am hiểu nghiệp vụ, Tận tâm đồng hành”
                </div>
            </div>
        </div>
    `;
}

function openDelegateCardModal(codeOrId) {
    const found = allDelegatesData.find(d => d.code === codeOrId || d.id === codeOrId || d.firebaseKey === codeOrId)
        || winningHistory.find(w => w.code === codeOrId || w.id === codeOrId);
    if (!found) return;
    const bodyEl = document.getElementById('delegate-card-modal-body');
    if (bodyEl) bodyEl.innerHTML = buildDelegateBadgeCardHtml(found);
    document.getElementById('delegate-card-modal')?.classList.remove('hidden');
    if (delegateHasRemoteAvatar(found)) loadAvatarByKey(getDelegateAvatarKey(found));
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeDelegateCardModal() {
    document.getElementById('delegate-card-modal')?.classList.add('hidden');
}

// ==================== 8. ĐĂNG KÝ (TRANG RIÊNG & MODAL) ====================
function toggleRelativeDobField(selectEl, dobWrapperClass) {
    const row = selectEl?.closest('div[id]');
    if (!row) return;
    const dobBox = row.querySelector(`.${dobWrapperClass}`);
    if (!dobBox) return;
    const isChild = String(selectEl.value || '').startsWith('Trẻ em');
    if (isChild) {
        dobBox.classList.remove('hidden');
    } else {
        dobBox.classList.add('hidden');
        const inp = dobBox.querySelector('input[type="date"]');
        if (inp) inp.value = '';
    }
}

function formatDobDisplay(rawDob) {
    const clean = String(rawDob || '').trim();
    if (!clean) return '';
    const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    return clean;
}

function buildRelativeAgeOptionsHtml(selectedType) {
    const val = String(selectedType || 'Người lớn (Từ 12 tuổi)');
    const isAdult = val === 'Người lớn (Từ 12 tuổi)' || val === 'Người lớn';
    const isSenior = val === 'Người cao tuổi (Từ 60 tuổi)';
    const isChild2to12 = val === 'Trẻ em (2 - 12 tuổi)' || val === 'Trẻ em (> 6 tuổi)';
    const isInfantUnder2 = val === 'Trẻ em (Dưới 2 tuổi)' || val === 'Trẻ em (< 6 tuổi)';
    return `
        <option value="Người lớn (Từ 12 tuổi)" ${isAdult ? 'selected' : ''}>Người lớn (Từ 12 tuổi)</option>
        <option value="Người cao tuổi (Từ 60 tuổi)" ${isSenior ? 'selected' : ''}>Người cao tuổi (Từ 60 tuổi)</option>
        <option value="Trẻ em (2 - 12 tuổi)" ${isChild2to12 ? 'selected' : ''}>Trẻ em (2 - 12 tuổi)</option>
        <option value="Trẻ em (Dưới 2 tuổi)" ${isInfantUnder2 ? 'selected' : ''}>Trẻ em (Dưới 2 tuổi)</option>
    `;
}

function addPageRelativeRow(name = '', relation = 'Vợ/Chồng', type = 'Người lớn (Từ 12 tuổi)', dob = '') {
    const container = document.getElementById('p-relatives-container');
    if (!container) return;

    const rowId = 'p-rel-row-' + Date.now() + Math.floor(Math.random() * 1000);
    const isChild = String(type || '').startsWith('Trẻ em');
    container.insertAdjacentHTML('beforeend', `
        <div id="${rowId}" class="p-3.5 rounded-2xl bg-fast-body border border-fast-border space-y-2.5 text-xs">
            <div class="flex items-center justify-between">
                <span class="font-extrabold text-fast-dark">Người thân đi kèm</span>
                <button type="button" onclick="document.getElementById('${rowId}').remove()" class="text-red-500 hover:text-red-600 font-bold">Xóa dòng</button>
            </div>
            <input type="text" value="${escapeHTML(name)}" maxlength="80" placeholder="Họ và tên người thân..." class="p-rel-name-input w-full px-3 py-2 rounded-xl border border-fast-border bg-white outline-none">
            <div class="grid grid-cols-2 gap-2">
                <select class="p-rel-relation-input px-3 py-2 rounded-xl border border-fast-border bg-white outline-none">
                    <option value="Vợ/Chồng" ${relation === 'Vợ/Chồng' ? 'selected' : ''}>Vợ / Chồng</option>
                    <option value="Con cái" ${relation === 'Con cái' ? 'selected' : ''}>Con cái</option>
                    <option value="Bố/Mẹ" ${relation === 'Bố/Mẹ' ? 'selected' : ''}>Bố / Mẹ</option>
                </select>
                <select onchange="toggleRelativeDobField(this, 'p-rel-dob-wrap')" class="p-rel-type-input px-3 py-2 rounded-xl border border-fast-border bg-white outline-none">
                    ${buildRelativeAgeOptionsHtml(type)}
                </select>
            </div>
            <div class="p-rel-dob-wrap ${isChild ? '' : 'hidden'} pt-1">
                <label class="block text-[11px] font-bold text-fast-dark mb-1">Ngày tháng năm sinh của trẻ *</label>
                <input type="date" value="${escapeHTML(dob)}" max="2027-07-12" class="p-rel-dob-input w-full px-3 py-2 rounded-xl border border-fast-border bg-white outline-none">
            </div>
        </div>
    `);
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function handlePageRegistrationSubmit(event) {
    event.preventDefault();

    const selectedSports = Array.from(
        document.querySelectorAll('input[name="p-reg-sports"]:checked')
    ).map(cb => cb.value);

    const rawRelatives = [];
    document.querySelectorAll('#p-relatives-container > div').forEach(row => {
        const relNameInput = row.querySelector('.p-rel-name-input');
        rawRelatives.push({
            name: relNameInput ? relNameInput.value : '',
            relation: row.querySelector('.p-rel-relation-input')?.value,
            type: row.querySelector('.p-rel-type-input')?.value,
            dob: row.querySelector('.p-rel-dob-input')?.value || ''
        });
    });

    const validation = normalizeAndValidateDelegateInput({
        name: document.getElementById('p-reg-name').value,
        group: document.getElementById('p-reg-group').value,
        role: document.getElementById('p-reg-role').value,
        phone: document.getElementById('p-reg-phone').value,
        email: document.getElementById('p-reg-email').value,
        travel: document.getElementById('p-reg-travel').value,
        activity: document.getElementById('p-reg-activity').value,
        sports: selectedSports,
        relatives: rawRelatives
    });

    if (validation.error) {
        alert(validation.error);
        return;
    }

    const note = normalizeShortText(document.getElementById('p-reg-note')?.value || '', 300);
    const clean = validation.data;

    const phoneHash = await hashPhoneForLookup(clean.phone);
    const duplicate = allDelegatesData.find(d =>
        (phoneHash && d.phoneHash === phoneHash) ||
        (d.phone && normalizeVietnamPhone(d.phone) === clean.phone)
    );
    if (duplicate) {
        const proceed = confirm(
            `SĐT này đã tồn tại trong danh sách (${duplicate.name} - ${duplicate.code}). Bạn vẫn muốn tạo đăng ký mới chứ?`
        );
        if (!proceed) return;
    }

    const submitBtn = document.getElementById('btn-p-reg-submit');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Đang lưu đăng ký...';
    }

    try {
        const usedCodes = new Set(allDelegatesData.map(d => String(d.code || '').toUpperCase()));
        let regCode = '';
        let guard = 0;
        do {
            regCode = `FAST30-${Math.floor(1000 + Math.random() * 9000)}`;
            guard++;
        } while (usedCodes.has(regCode) && guard < 10000);

        lastCreatedCode = regCode;
        const resolvedAvatar = resolveAvatarForDatabase(pendingAvatarData['p-reg']);

        const relCount = Array.isArray(clean.relatives) ? clean.relatives.length : 0;
        const newSeatsCount = 1 + relCount;
        const suggestedBus = suggestBusForNewRegistration(clean.branch, clean.role, newSeatsCount);
        const newKey = db.ref('delegates').push().key;

        // 1. Nhánh công khai (KHÔNG chứa SĐT, Email, Ngày sinh trẻ em, hay chuỗi base64 ảnh)
        const publicRecord = {
            code: regCode,
            name: clean.name,
            company: clean.company,
            group: clean.group,
            branch: clean.branch,
            role: clean.role,
            phoneHash,
            travel: clean.travel,
            activity: clean.activity,
            bus: suggestedBus,
            hasAvatar: Boolean(resolvedAvatar),
            sports: clean.sports.length > 0 ? clean.sports : null,
            relativesCount: relCount,
            createdAt: firebase.database.ServerValue.TIMESTAMP
        };

        // 2. Nhánh bảo mật PII (chỉ BTC có quyền đọc)
        const privateRecord = {
            code: regCode,
            phone: clean.phone,
            email: clean.email || null,
            note: note || null,
            relatives: clean.relatives,
            createdAt: firebase.database.ServerValue.TIMESTAMP
        };

        const writes = [
            db.ref('delegates/' + newKey).set(publicRecord),
            db.ref('delegates_private/' + newKey).set(privateRecord)
        ];
        if (resolvedAvatar) {
            writes.push(db.ref('avatars/' + newKey).set(resolvedAvatar));
            avatarCache.set(newKey, resolvedAvatar);
        }
        await Promise.all(writes);

        document.getElementById('p-succ-name').textContent = clean.name;
        document.getElementById('p-succ-code').textContent = regCode;
        const badgeEl = document.getElementById('p-succ-badge-card');
        if (badgeEl) badgeEl.innerHTML = buildDelegateBadgeCardHtml({ ...publicRecord, id: newKey, firebaseKey: newKey, avatar: resolvedAvatar });
        document.getElementById('page-register-form-view').classList.add('hidden');
        document.getElementById('page-register-success-view').classList.remove('hidden');
        if (typeof lucide !== 'undefined') lucide.createIcons();
        showToast(`Đăng ký thành công! Mã: ${regCode} · Dự kiến: ${suggestedBus}`);
    } catch (error) {
        console.error("Lỗi lưu đăng ký trang riêng:", error);
        alert("Có lỗi xảy ra khi lưu thông tin lên Firebase, vui lòng kiểm tra lại.");
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Xác nhận đăng ký';
        }
    }
}

function resetPageRegisterForm() {
    const form = document.getElementById('page-registration-form');
    if (form) form.reset();
    populateDepartmentDropdownForForm('p-reg', '');
    clearAvatarSelection('p-reg');
    const relContainer = document.getElementById('p-relatives-container');
    if (relContainer) relContainer.innerHTML = '';
    const succView = document.getElementById('page-register-success-view');
    const formView = document.getElementById('page-register-form-view');
    if (succView) succView.classList.add('hidden');
    if (formView) formView.classList.remove('hidden');
}

function openRegisterModal() {
    const formView = document.getElementById('register-form-view');
    const succView = document.getElementById('register-success-view');
    const modal = document.getElementById('register-modal');
    if (formView) formView.classList.remove('hidden');
    if (succView) succView.classList.add('hidden');
    if (modal) modal.classList.remove('hidden');
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeRegisterModal() {
    document.getElementById('register-modal')?.classList.add('hidden');
}

function copyRegCode() {
    if (lastCreatedCode) {
        copyTextFallback(lastCreatedCode);
        showToast(`Đã sao chép mã: ${lastCreatedCode}`);
    }
}

function switchToLookupFromSuccess() {
    closeRegisterModal();
    openLookupModal();
    if (lastCreatedCode) {
        document.getElementById('lookup-query').value = lastCreatedCode;
        performLookup(lastCreatedCode);
    }
}

// ==================== 9. TAB THỂ THAO THEO MÔN & CHI NHÁNH ====================
function getMemberBranch(item) {
    const code = extractBranchCode(`${item.branch || ''} ${item.group || ''} ${item.company || ''}`);
    return code || 'KHÁC';
}

function selectSportTab(sportName) {
    currentSportTab = sportName;
    currentSportPage = 1;
    SPORTS_LIST.forEach(s => {
        const btn = document.getElementById(`sport-tab-${s}`);
        if (!btn) return;
        if (s === sportName) {
            btn.className = 'sport-tab-btn px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold bg-fast-dark text-white shadow transition';
        } else {
            btn.className = 'sport-tab-btn px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold bg-fast-card text-fast-textMain border border-fast-border hover:border-fast-primary transition';
        }
    });
    renderSportsView();
}

function setSportBranchFilter(branch) {
    currentSportBranch = branch;
    currentSportPage = 1;
    ['ALL', 'FHN', 'FDN', 'FSG'].forEach(b => {
        const btn = document.getElementById(`sport-branch-${b}`);
        if (!btn) return;
        btn.className = (b === branch)
            ? 'px-3.5 py-2 rounded-xl text-xs font-bold bg-fast-primary text-white'
            : 'px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200';
    });
    renderSportsView();
}

function handleSportSearchInput(event) {
    currentSportSearch = String(event.target.value || '').trim();
    currentSportPage = 1;
    renderSportsView();
}

function goToSportPage(pageNum) {
    currentSportPage = pageNum;
    renderSportsView();
    const sec = document.getElementById('explore-sub-sports');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderSportsPagination(totalItems) {
    const paginationBox = document.getElementById('sports-pagination');
    const infoEl = document.getElementById('sports-page-info');
    const buttonsEl = document.getElementById('sports-page-buttons');
    if (!paginationBox || !infoEl || !buttonsEl) return;

    if (totalItems <= SPORTS_PAGE_SIZE) {
        paginationBox.classList.add('hidden');
        buttonsEl.innerHTML = '';
        infoEl.textContent = '';
        return;
    }

    const totalPages = Math.ceil(totalItems / SPORTS_PAGE_SIZE);
    if (currentSportPage > totalPages) currentSportPage = totalPages;
    if (currentSportPage < 1) currentSportPage = 1;

    const startIdx = (currentSportPage - 1) * SPORTS_PAGE_SIZE + 1;
    const endIdx = Math.min(currentSportPage * SPORTS_PAGE_SIZE, totalItems);

    paginationBox.classList.remove('hidden');
    infoEl.innerHTML = `Hiển thị <b>${startIdx}–${endIdx}</b> / <b>${totalItems}</b> bản ghi (Trang ${currentSportPage}/${totalPages})`;

    let btnsHtml = `
        <button type="button" onclick="goToSportPage(${currentSportPage - 1})" ${currentSportPage === 1 ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl border border-fast-border font-bold text-xs ${currentSportPage === 1 ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400' : 'bg-white hover:bg-slate-50 text-fast-dark cursor-pointer'}">
            ← Trước
        </button>
    `;

    for (let p = 1; p <= totalPages; p++) {
        const isActive = p === currentSportPage;
        btnsHtml += `
            <button type="button" onclick="goToSportPage(${p})" class="w-8 h-8 rounded-xl font-bold text-xs transition cursor-pointer ${isActive ? 'bg-fast-dark text-white shadow-xs' : 'bg-white border border-fast-border text-slate-600 hover:bg-slate-50'}">
                ${p}
            </button>
        `;
    }

    btnsHtml += `
        <button type="button" onclick="goToSportPage(${currentSportPage + 1})" ${currentSportPage === totalPages ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl border border-fast-border font-bold text-xs ${currentSportPage === totalPages ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400' : 'bg-white hover:bg-slate-50 text-fast-dark cursor-pointer'}">
            Sau →
        </button>
    `;

    buttonsEl.innerHTML = btnsHtml;
}

function buildPortraitMemberCardHtml(item, badgeLabel, badgeClass = 'bg-[#00686B] text-white') {
    const avatarSrc = getDelegateAvatarSrc(item);
    const branch = getMemberBranch(item);
    const deptOrSub = item.role || item.group || branch || 'CBNV FAST';
    const busLabel = normalizeBusLabel(item.bus);
    const adminBtns = (isAdminLoggedIn && currentPageView === 'delegates') ? `
        <div class="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1 text-[11px]">
            <button type="button" onclick="event.stopPropagation(); openEditModal('${item.firebaseKey || item.id}')" class="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold">Sửa</button>
            <button type="button" onclick="event.stopPropagation(); deleteDelegateRecord('${item.firebaseKey || item.id}')" class="px-2 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 font-bold">Xóa</button>
        </div>
    ` : '';

    return `
        <div onclick="openDelegateCardModal('${escapeHTML(item.code || item.id)}')" class="cursor-pointer bg-fast-card rounded-2xl overflow-hidden border border-fast-border hover:border-fast-primary shadow-xs hover:shadow-md transition-all flex flex-col justify-between group">
            <div>
                <div class="aspect-square w-full bg-slate-100 relative overflow-hidden">
                    <img src="${avatarSrc}" ${getAvatarImgAttrs(item)} alt="${escapeHTML(item.name || '')}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                    <span class="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shadow-xs ${badgeClass}">
                        ${escapeHTML(badgeLabel)}
                    </span>
                    ${busLabel ? `<span class="absolute top-2 right-2 px-2 py-0.5 rounded-lg bg-[#00282A]/85 text-[#FDE047] font-mono text-[10px] font-bold">${escapeHTML(busLabel)}</span>` : ''}
                </div>
                <div class="p-3 space-y-0.5">
                    <h3 class="font-display font-extrabold text-sm text-fast-dark leading-snug line-clamp-1">${escapeHTML(item.name || '')}</h3>
                    <p class="text-[11px] text-fast-textMuted line-clamp-1">${escapeHTML(deptOrSub)}</p>
                </div>
            </div>
            ${adminBtns ? `<div class="px-3 pb-2.5">${adminBtns}</div>` : ''}
        </div>
    `;
}

function renderSportsView() {
    SPORTS_LIST.forEach(sport => {
        const countEl = document.getElementById(`sport-count-${sport}`);
        if (!countEl) return;
        const count = allDelegatesData.filter(d => Array.isArray(d.sports) && d.sports.includes(sport)).length;
        countEl.textContent = count;
    });

    const exportSportBtn = document.getElementById('admin-export-sport-btn');
    if (exportSportBtn) {
        if (isAdminLoggedIn) exportSportBtn.classList.remove('hidden');
        else exportSportBtn.classList.add('hidden');
    }

    const allSportAthletes = allDelegatesData.filter(d => Array.isArray(d.sports) && d.sports.includes(currentSportTab));
    const fhnSportCount = allSportAthletes.filter(d => getMemberBranch(d) === 'FHN').length;
    const fdnSportCount = allSportAthletes.filter(d => getMemberBranch(d) === 'FDN').length;
    const fsgSportCount = allSportAthletes.filter(d => getMemberBranch(d) === 'FSG').length;

    const eyebrowEl = document.getElementById('sport-hero-eyebrow');
    if (eyebrowEl) eyebrowEl.textContent = `● ${currentSportTab.toUpperCase()} · HỘI THAO FAST 30 NĂM`;
    const heroTotEl = document.getElementById('sport-hero-total');
    if (heroTotEl) heroTotEl.textContent = allSportAthletes.length;

    const heroStatsEl = document.getElementById('sport-hero-group-stats');
    if (heroStatsEl) {
        heroStatsEl.innerHTML = `
            <div class="p-2.5 rounded-2xl bg-white/10">
                <span class="block text-[11px] font-bold text-amber-200">Hà Nội (FHN)</span>
                <span class="text-lg font-black text-white">${fhnSportCount}</span>
            </div>
            <div class="p-2.5 rounded-2xl bg-white/10">
                <span class="block text-[11px] font-bold text-amber-200">Đà Nẵng (FDN)</span>
                <span class="text-lg font-black text-white">${fdnSportCount}</span>
            </div>
            <div class="p-2.5 rounded-2xl bg-white/10">
                <span class="block text-[11px] font-bold text-amber-200">Sài Gòn (FSG)</span>
                <span class="text-lg font-black text-white">${fsgSportCount}</span>
            </div>
        `;
    }

    const cFhn = document.getElementById('sport-branch-count-FHN');
    if (cFhn) cFhn.textContent = fhnSportCount;
    const cFdn = document.getElementById('sport-branch-count-FDN');
    if (cFdn) cFdn.textContent = fdnSportCount;
    const cFsg = document.getElementById('sport-branch-count-FSG');
    if (cFsg) cFsg.textContent = fsgSportCount;

    let list = allSportAthletes;
    if (currentSportBranch !== 'ALL') {
        list = list.filter(d => getMemberBranch(d) === currentSportBranch);
    }
    if (currentSportSearch) {
        list = list.filter(d => {
            const searchable = [d.name, d.code, getMemberBranch(d), d.group, d.role, d.company].join(' ');
            return matchesSearch(searchable, currentSportSearch);
        });
    }

    const totalEl = document.getElementById('sport-filtered-total');
    if (totalEl) totalEl.textContent = list.length;

    const groupedBox = document.getElementById('sports-grouped-cards');
    if (!groupedBox) return;

    if (list.length === 0) {
        groupedBox.innerHTML = `<div class="p-10 text-center text-slate-400 italic text-sm bg-fast-card rounded-3xl border border-fast-border">Chưa có vận động viên nào phù hợp ở môn ${escapeHTML(currentSportTab)}.</div>`;
        renderSportsPagination(0);
        return;
    }

    const totalFiltered = list.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / SPORTS_PAGE_SIZE));
    if (currentSportPage > totalPages) currentSportPage = totalPages;
    const startOffset = (currentSportPage - 1) * SPORTS_PAGE_SIZE;
    const pagedList = list.slice(startOffset, startOffset + SPORTS_PAGE_SIZE);

    const branchGroups = [
        { code: 'FHN', label: 'Đoàn Hà Nội (FHN)' },
        { code: 'FDN', label: 'Đoàn Đà Nẵng (FDN)' },
        { code: 'FSG', label: 'Đoàn Sài Gòn (FSG)' },
        { code: 'KHÁC', label: 'Đơn vị khác' }
    ];

    const sectionsHtml = branchGroups
        .map(bg => {
            const items = pagedList.filter(d => getMemberBranch(d) === bg.code);
            if (!items.length) return '';
            return `
                <div class="space-y-4">
                    <div class="flex items-center justify-between gap-2">
                        <h2 class="font-display font-extrabold text-xl sm:text-2xl text-fast-dark flex items-center gap-2">
                            <span class="w-2.5 h-2.5 rounded-full bg-fast-primary"></span>
                            <span>${escapeHTML(bg.label)}</span>
                        </h2>
                        <span class="px-3 py-1 rounded-full bg-fast-card border border-fast-border text-xs font-extrabold text-fast-dark">${items.length} VĐV</span>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                        ${items.map(it => buildPortraitMemberCardHtml(it, bg.code)).join('')}
                    </div>
                </div>
            `;
        })
        .filter(Boolean)
        .join('');

    groupedBox.innerHTML = sectionsHtml;
    renderSportDisciplinePanel(currentSportTab, allSportAthletes);
    renderSportsPagination(totalFiltered);
    hydrateLazyAvatars(groupedBox);
}

let badmintonSeedOffset = 0;

function buildStandingsTableHtml(sportTitle, athletes) {
    const branches = [
        { code: 'FHN', name: 'Đoàn Hà Nội (FHN)' },
        { code: 'FDN', name: 'Đoàn Đà Nẵng (FDN)' },
        { code: 'FSG', name: 'Đoàn Sài Gòn (FSG)' }
    ].map(b => {
        const count = athletes.filter(a => getMemberBranch(a) === b.code).length;
        return { ...b, count };
    }).sort((a, b) => b.count - a.count);

    return `
        <div class="bg-fast-card rounded-3xl p-5 sm:p-6 border border-fast-border shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <span class="text-[11px] font-extrabold uppercase tracking-wider text-fast-primary">BẢNG XẾP HẠNG · ${escapeHTML(sportTitle.toUpperCase())}</span>
                    <h3 class="font-display font-extrabold text-lg sm:text-xl text-fast-dark">Xếp Hạng Theo Đoàn & VĐV</h3>
                </div>
                <span class="text-xs font-bold text-fast-textMuted">Tổng: ${athletes.length} VĐV</span>
            </div>
            <div class="grid sm:grid-cols-3 gap-3 text-xs">
                ${branches.map((br, i) => `
                    <div class="p-3.5 rounded-2xl bg-fast-body border border-fast-border flex items-center justify-between">
                        <div>
                            <span class="text-[10px] font-extrabold uppercase text-fast-primary">#${i + 1}</span>
                            <div class="font-bold text-fast-dark">${escapeHTML(br.name)}</div>
                        </div>
                        <span class="px-2.5 py-1 rounded-xl bg-fast-dark text-white font-mono font-extrabold">${br.count} VĐV</span>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
}

function buildBadmintonBracketAndScheduleHtml(athletes) {
    if (!athletes.length) {
        return `
            <div class="bg-fast-card rounded-3xl p-6 border border-fast-border text-xs text-fast-textMuted">
                Chưa có VĐV Cầu lông để bắt cặp và sinh lịch thi đấu tự động.
            </div>
        `;
    }

    const pool = [...athletes];
    const n = pool.length;
    const shift = n > 0 ? (badmintonSeedOffset % n) : 0;
    const ordered = pool.slice(shift).concat(pool.slice(0, shift));

    const pairs = [];
    for (let i = 0; i < ordered.length; i += 2) {
        if (i + 1 < ordered.length) {
            pairs.push({ type: 'Đôi', p1: ordered[i], p2: ordered[i + 1] });
        } else {
            pairs.push({ type: 'Đơn / Dự bị', p1: ordered[i], p2: null });
        }
    }

    const startTimeMinutes = 8 * 60; // 08:00
    const slotDuration = 20; // 20 phút / trận
    const matches = [];
    for (let m = 0; m < pairs.length; m += 2) {
        const matchIdx = Math.floor(m / 2) + 1;
        const mins = startTimeMinutes + (matchIdx - 1) * slotDuration;
        const hh = String(Math.floor(mins / 60)).padStart(2, '0');
        const mm = String(mins % 60).padStart(2, '0');
        const a = pairs[m];
        const b = pairs[m + 1] || null;
        matches.push({
            matchNo: matchIdx,
            timeSlot: `${hh}:${mm}`,
            court: `Sân ${(matchIdx % 2) + 1}`,
            sideA: a.p2 ? `${a.p1.name} (${getMemberBranch(a.p1)}) & ${a.p2.name} (${getMemberBranch(a.p2)})` : `${a.p1.name} (${getMemberBranch(a.p1)})`,
            sideB: b ? (b.p2 ? `${b.p1.name} (${getMemberBranch(b.p1)}) & ${b.p2.name} (${getMemberBranch(b.p2)})` : `${b.p1.name} (${getMemberBranch(b.p1)})`) : 'Miễn đấu / Chờ vòng sau'
        });
    }

    return `
        <div class="bg-fast-card rounded-3xl p-5 sm:p-6 border border-fast-border shadow-xs space-y-5">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                    <span class="text-[11px] font-extrabold uppercase tracking-wider text-fast-orange">CẦU LÔNG · TỰ ĐỘNG BẮT CẶP & SINH LỊCH</span>
                    <h3 class="font-display font-extrabold text-lg sm:text-xl text-fast-dark">Danh Sách Cặp Đấu & Lịch Thi Đấu Dự Kiến</h3>
                </div>
                <button type="button" onclick="regenerateBadmintonSchedule()" class="px-4 py-2 rounded-xl btn-fast-orange text-xs font-extrabold shadow-xs">
                    🔄 Bắt cặp & Sinh lịch lại
                </button>
            </div>

            <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                ${pairs.map((pr, idx) => `
                    <div class="p-3.5 rounded-2xl bg-fast-body border border-fast-border space-y-1">
                        <div class="flex items-center justify-between font-extrabold text-fast-dark">
                            <span>Cặp #${idx + 1}</span>
                            <span class="px-2 py-0.5 rounded-lg bg-fast-primary/10 text-fast-primary text-[10px]">${escapeHTML(pr.type)}</span>
                        </div>
                        <div class="font-semibold text-fast-textMain">${escapeHTML(pr.p1.name)} <span class="text-[11px] text-fast-textMuted">(${getMemberBranch(pr.p1)})</span></div>
                        ${pr.p2 ? `<div class="font-semibold text-fast-textMain">${escapeHTML(pr.p2.name)} <span class="text-[11px] text-fast-textMuted">(${getMemberBranch(pr.p2)})</span></div>` : `<div class="italic text-slate-400">Chờ ghép / Dự bị</div>`}
                    </div>
                `).join('')}
            </div>

            <div class="overflow-x-auto rounded-2xl border border-slate-200">
                <table class="w-full text-left border-collapse text-xs">
                    <thead>
                        <tr class="bg-slate-50 text-slate-500 uppercase text-[11px] font-bold border-b border-slate-200">
                            <th class="p-3">Trận</th>
                            <th class="p-3">Giờ</th>
                            <th class="p-3">Sân</th>
                            <th class="p-3">Bên A</th>
                            <th class="p-3">Bên B</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${matches.map(mt => `
                            <tr class="border-b border-slate-100 last:border-none">
                                <td class="p-3 font-mono font-bold text-fast-dark">#${mt.matchNo}</td>
                                <td class="p-3 font-mono font-bold text-fast-primary">${escapeHTML(mt.timeSlot)}</td>
                                <td class="p-3 font-semibold">${escapeHTML(mt.court)}</td>
                                <td class="p-3 font-medium text-fast-textMain">${escapeHTML(mt.sideA)}</td>
                                <td class="p-3 font-medium text-fast-textMain">${escapeHTML(mt.sideB)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function regenerateBadmintonSchedule() {
    badmintonSeedOffset += 1;
    renderSportsView();
    showToast("Đã bắt cặp và sinh lịch thi đấu Cầu lông mới!");
}

function renderSportDisciplinePanel(sportName, athletes) {
    const panel = document.getElementById('sport-discipline-panel');
    if (!panel) return;

    if (sportName === 'Pickleball') {
        panel.innerHTML = `
            <div class="rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#004A4D] to-[#007D81] text-white border border-fast-gold/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                <div class="space-y-1">
                    <span class="text-[11px] font-extrabold uppercase tracking-wider text-[#FDE047]">GIẢI PICKLEBALL FAST 30</span>
                    <h3 class="font-display font-extrabold text-lg sm:text-xl">Cổng Giải Đấu Pickleball FAST 30</h3>
                    <p class="text-xs text-teal-50/90">Xem chi tiết giải đấu, thể thức & bảng đấu Pickleball tại trang riêng của môn.</p>
                </div>
                <a href="${PICKLEBALL_EXTERNAL_URL}" target="_blank" rel="noopener noreferrer" class="px-5 py-3 rounded-2xl btn-fast-orange text-xs sm:text-sm font-extrabold shadow-md shrink-0 text-center">
                    Mở trang Pickleball FAST 30 ↗
                </a>
            </div>
            ${buildStandingsTableHtml('Pickleball', athletes)}
        `;
        return;
    }

    if (sportName === 'Bóng đá') {
        panel.innerHTML = buildStandingsTableHtml('Bóng đá', athletes);
        return;
    }

    if (sportName === 'Cầu lông') {
        panel.innerHTML = buildBadmintonBracketAndScheduleHtml(athletes);
        return;
    }

    panel.innerHTML = '';
}

// ==================== 10. DANH SÁCH ĐẠI BIỂU, LỌC XE / NGƯỜI THÂN / PHÒNG BAN & PHÂN TRANG ====================
const DELEGATES_PAGE_SIZE = 20;
let currentDelegatePage = 1;

function getRelativesArray(item) {
    const key = item?.firebaseKey || item?.id;
    const priv = (isAdminLoggedIn && key && privateDelegatesMap[key]) ? privateDelegatesMap[key] : null;
    if (priv && Array.isArray(priv.relatives)) {
        return priv.relatives.filter(r => r && (r.name || r.relation || r.type));
    }
    if (Array.isArray(item?.relatives)) {
        return item.relatives.filter(r => r && (r.name || r.relation || r.type));
    }
    if (item?.relative && typeof item.relative === 'object' && (item.relative.name || item.relative.relation || item.relative.type)) {
        return [item.relative];
    }
    return [];
}

function getRelativesCount(item) {
    const detailed = getRelativesArray(item);
    if (detailed.length > 0) return detailed.length;
    if (typeof item?.relativesCount === 'number' && item.relativesCount > 0) {
        return item.relativesCount;
    }
    if (Array.isArray(item?.relativesPublic)) {
        return item.relativesPublic.length;
    }
    return 0;
}

function renderRelativesDetailHtml(item) {
    const count = getRelativesCount(item);
    if (count === 0) return '';

    const rels = isAdminLoggedIn ? getRelativesArray(item) : [];
    if (isAdminLoggedIn && rels.length > 0) {
        const itemsHtml = rels.map(r => {
            const relName = escapeHTML(r.name || 'Người đi kèm');
            const dobText = r.dob ? `NS: ${formatDobDisplay(r.dob)}` : '';
            const metaParts = [r.relation, r.type, dobText].filter(Boolean).map(escapeHTML);
            const metaText = metaParts.length > 0 ? ` (${metaParts.join(' · ')})` : '';
            return `<li>• <strong class="text-slate-700">${relName}</strong>${metaText}</li>`;
        }).join('');

        return `
            <div class="mt-2 pt-2 border-t border-slate-100 text-[11px]">
                <span class="font-bold text-amber-800 inline-flex items-center gap-1">
                    <span>👨‍👩‍👧 Người thân đi kèm (${rels.length}):</span>
                </span>
                <ul class="mt-1 space-y-0.5 text-slate-600">${itemsHtml}</ul>
            </div>
        `;
    }

    // Chế độ khách: chỉ hiển thị số lượng người thân (ẩn họ tên & ngày sinh trẻ em để bảo mật PII)
    return `
        <div class="mt-2 pt-2 border-t border-slate-100 text-[11px]">
            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                👨‍👩‍👧 Đi cùng ${count} người thân
            </span>
        </div>
    `;
}

function setFilter(filterType) {
    currentFilter = filterType;
    currentDelegatePage = 1;
    const buttons = ['all', 'khach', 'fhn', 'fdn', 'fsg'];
    buttons.forEach(btn => {
        const el = document.getElementById(`btn-${btn}`);
        if (el) {
            el.className = (btn === filterType)
                ? "px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition bg-fast-dark text-white shadow-2xs"
                : "px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition bg-transparent text-slate-600 hover:bg-slate-100";
        }
    });
    updateDelegatesUI();
}

function toggleRelativesFilter() {
    onlyWithRelatives = !onlyWithRelatives;
    currentDelegatePage = 1;
    const btn = document.getElementById('btn-relatives');
    if (btn) {
        btn.className = onlyWithRelatives
            ? "px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition bg-amber-500 text-white border border-amber-500 shadow-2xs inline-flex items-center justify-center gap-1.5 shrink-0"
            : "px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 inline-flex items-center justify-center gap-1.5 shrink-0";
    }
    updateDelegatesUI();
}

function handleDepartmentFilterChange(event) {
    currentDepartmentFilter = event.target?.value || 'ALL';
    currentDelegatePage = 1;
    updateDelegatesUI();
}

function handleTravelFilterChange(event) {
    currentTravelFilter = event.target?.value || 'ALL';
    currentDelegatePage = 1;
    updateDelegatesUI();
}

function handleBusFilterChange(event) {
    currentBusFilter = event.target?.value || 'ALL';
    currentDelegatePage = 1;
    updateDelegatesUI();
}

function populateTravelFilterOptions() {
    const selectEl = document.getElementById('travel-filter-select');
    if (!selectEl) return;

    const travelCounts = new Map([
        ['Máy bay', 0],
        ['Tàu hỏa', 0],
        ['Tự túc', 0]
    ]);

    allDelegatesData.forEach(item => {
        const t = normalizeTravelMethod(item.travel);
        const seats = getDelegateSeatCount(item);
        travelCounts.set(t, (travelCounts.get(t) || 0) + seats);
    });

    const prev = currentTravelFilter;
    const icons = { 'Máy bay': '✈️', 'Tàu hỏa': '🚆', 'Tự túc': '🚗' };
    const optionsHtml = Array.from(travelCounts.entries())
        .map(([label, count]) => `<option value="${escapeHTML(label)}">${icons[label] || ''} ${escapeHTML(label)} (${count} người)</option>`)
        .join('');

    selectEl.innerHTML = `<option value="ALL">Tất cả phương tiện di chuyển</option>${optionsHtml}`;

    if (prev !== 'ALL' && travelCounts.has(prev)) {
        selectEl.value = prev;
    } else {
        currentTravelFilter = 'ALL';
        selectEl.value = 'ALL';
    }
}

function populateDepartmentOptions() {
    const selectEl = document.getElementById('department-filter-select');
    if (!selectEl) return;

    const deptSet = new Set();
    allDelegatesData.forEach(item => {
        const dept = String(item.role || item.department || '').trim();
        if (dept) deptSet.add(dept);
    });

    const sortedDepts = Array.from(deptSet).sort((a, b) => a.localeCompare(b, 'vi'));
    const prevValue = currentDepartmentFilter;

    selectEl.innerHTML = `<option value="ALL">Tất cả phòng ban / đơn vị (${deptSet.size})</option>` +
        sortedDepts.map(d => `<option value="${escapeHTML(d)}">${escapeHTML(d)}</option>`).join('');

    if (prevValue !== 'ALL' && deptSet.has(prevValue)) {
        selectEl.value = prevValue;
    } else {
        currentDepartmentFilter = 'ALL';
        selectEl.value = 'ALL';
    }
}

function populateBusFilterOptions() {
    const selectEl = document.getElementById('bus-filter-select');
    if (!selectEl) return;

    const busCounts = new Map();
    allDelegatesData.forEach(item => {
        const busName = normalizeBusLabel(item.bus);
        if (!busName) return;
        const seats = getDelegateSeatCount(item);
        busCounts.set(busName, (busCounts.get(busName) || 0) + seats);
    });

    const sortedBuses = Array.from(busCounts.keys()).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    const prev = currentBusFilter;

    selectEl.innerHTML = `<option value="ALL">Tất cả xe 45 chỗ (${sortedBuses.length})</option>` +
        sortedBuses.map(b => `<option value="${escapeHTML(b)}">${escapeHTML(b)} (${busCounts.get(b)}/${BUS_CAPACITY} ghế)</option>`).join('');

    if (prev !== 'ALL' && busCounts.has(prev)) {
        selectEl.value = prev;
    } else {
        currentBusFilter = 'ALL';
        selectEl.value = 'ALL';
    }
}

function toggleLogisticsSummary() {
    const panel = document.getElementById('logistics-summary-panel');
    const label = document.getElementById('logistics-toggle-label');
    if (!panel) return;
    panel.classList.toggle('hidden');
    const isOpen = !panel.classList.contains('hidden');
    if (label) label.textContent = isOpen ? 'Ẩn thống kê phân xe' : 'Thống kê chi nhánh & phòng ban';
    if (isOpen) renderLogisticsSummary();
}

function renderLogisticsSummary() {
    const branchCardsEl = document.getElementById('logistics-branch-cards');
    const deptBodyEl = document.getElementById('logistics-dept-table-body');
    const grandTotalEl = document.getElementById('logistics-grand-total');
    if (!branchCardsEl || !deptBodyEl) return;

    const branchStats = {
        FHN: { cbnv: 0, rels: 0, buses: new Set(), plane: 0, train: 0, selfTravel: 0 },
        FDN: { cbnv: 0, rels: 0, buses: new Set(), plane: 0, train: 0, selfTravel: 0 },
        FSG: { cbnv: 0, rels: 0, buses: new Set(), plane: 0, train: 0, selfTravel: 0 }
    };

    const deptMap = new Map();

    allDelegatesData.forEach(item => {
        const branch = getMemberBranch(item);
        const rels = getRelativesCount(item);
        const dept = String(item.role || item.department || 'Chưa phân phòng ban').trim();
        const busLabel = normalizeBusLabel(item.bus);

        if (branchStats[branch]) {
            const seats = 1 + rels;
            const method = normalizeTravelMethod(item.travel);
            branchStats[branch].cbnv += 1;
            branchStats[branch].rels += rels;
            if (busLabel) branchStats[branch].buses.add(busLabel);
            if (method === 'Máy bay') {
                branchStats[branch].plane += seats;
            } else if (method === 'Tàu hỏa') {
                branchStats[branch].train += seats;
            } else {
                branchStats[branch].selfTravel += seats;
            }
        }

        if (!deptMap.has(dept)) {
            deptMap.set(dept, { dept, FHN: 0, FDN: 0, FSG: 0, rels: 0, total: 0 });
        }
        const row = deptMap.get(dept);
        if (branch === 'FHN' || branch === 'FDN' || branch === 'FSG') {
            row[branch] += 1;
        }
        row.rels += rels;
        row.total += 1 + rels;
    });

    const totalCbnv = branchStats.FHN.cbnv + branchStats.FDN.cbnv + branchStats.FSG.cbnv;
    const totalRels = branchStats.FHN.rels + branchStats.FDN.rels + branchStats.FSG.rels;
    if (grandTotalEl) {
        grandTotalEl.textContent = `Tổng: ${totalCbnv + totalRels} người (${totalCbnv} CBNV + ${totalRels} người thân)`;
    }

    const branchLabels = [
        { code: 'FHN', title: 'Chi nhánh Hà Nội (FHN)', startHint: 'Đầu số từ Xe 01' },
        { code: 'FDN', title: 'Chi nhánh Đà Nẵng (FDN)', startHint: 'Đầu số từ Xe 20' },
        { code: 'FSG', title: 'Chi nhánh Sài Gòn (FSG)', startHint: 'Đầu số từ Xe 30' }
    ];

    branchCardsEl.innerHTML = branchLabels.map(b => {
        const st = branchStats[b.code];
        const sum = st.cbnv + st.rels;
        const estBuses = st.buses.size || Math.ceil(sum / BUS_CAPACITY);
        return `
            <div class="p-3.5 rounded-2xl bg-fast-body border border-fast-border space-y-1">
                <div class="flex items-center justify-between gap-1">
                    <span class="text-xs font-extrabold text-fast-dark">${b.title}</span>
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800">${estBuses} xe 45 chỗ</span>
                </div>
                <div class="text-lg font-black text-fast-primary">${sum} người</div>
                <div class="text-[11px] text-slate-600">${st.cbnv} CBNV · ${st.rels} người thân · ${b.startHint}</div>
                <div class="text-[11px] text-emerald-700 font-semibold">✈️ Máy bay: ${st.plane} · 🚆 Tàu hỏa: ${st.train} · 🚗 Tự túc: ${st.selfTravel}</div>
            </div>
        `;
    }).join('');

    const rows = Array.from(deptMap.values()).sort((a, b) => b.total - a.total);
    deptBodyEl.innerHTML = rows.length === 0
        ? `<tr><td colspan="6" class="p-5 text-center text-slate-400 italic">Chưa có dữ liệu phòng ban.</td></tr>`
        : rows.map(r => `
            <tr class="border-b border-slate-100 last:border-none hover:bg-fast-body/70">
                <td class="p-3 pl-4 font-bold text-fast-textMain">${escapeHTML(r.dept)}</td>
                <td class="p-3 text-center font-mono">${r.FHN}</td>
                <td class="p-3 text-center font-mono">${r.FDN}</td>
                <td class="p-3 text-center font-mono">${r.FSG}</td>
                <td class="p-3 text-center font-mono text-amber-700 font-bold">${r.rels}</td>
                <td class="p-3 pr-4 text-right font-mono font-extrabold text-fast-dark">${r.total}</td>
            </tr>
        `).join('');
}

function handleSearchInput(event) {
    currentSearchQuery = String(event.target.value || '').trim();
    currentDelegatePage = 1;
    updateDelegatesUI();
}

function goToDelegatePage(pageNum) {
    currentDelegatePage = pageNum;
    updateDelegatesUI();
    const sec = document.getElementById('explore-sub-delegates');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderDelegatesPagination(totalItems) {
    const paginationBox = document.getElementById('delegates-pagination');
    const infoEl = document.getElementById('delegates-page-info');
    const buttonsEl = document.getElementById('delegates-page-buttons');
    if (!paginationBox || !infoEl || !buttonsEl) return;

    if (totalItems <= DELEGATES_PAGE_SIZE) {
        paginationBox.classList.add('hidden');
        buttonsEl.innerHTML = '';
        infoEl.textContent = '';
        return;
    }

    const totalPages = Math.ceil(totalItems / DELEGATES_PAGE_SIZE);
    if (currentDelegatePage > totalPages) currentDelegatePage = totalPages;
    if (currentDelegatePage < 1) currentDelegatePage = 1;

    const startIdx = (currentDelegatePage - 1) * DELEGATES_PAGE_SIZE + 1;
    const endIdx = Math.min(currentDelegatePage * DELEGATES_PAGE_SIZE, totalItems);

    paginationBox.classList.remove('hidden');
    infoEl.innerHTML = `Hiển thị <b>${startIdx}–${endIdx}</b> / <b>${totalItems}</b> bản ghi (Trang ${currentDelegatePage}/${totalPages})`;

    let btnsHtml = `
        <button type="button" onclick="goToDelegatePage(${currentDelegatePage - 1})" ${currentDelegatePage === 1 ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl border border-fast-border font-bold text-xs ${currentDelegatePage === 1 ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400' : 'bg-white hover:bg-slate-50 text-fast-dark cursor-pointer'}">
            ← Trước
        </button>
    `;

    for (let p = 1; p <= totalPages; p++) {
        const isActive = p === currentDelegatePage;
        btnsHtml += `
            <button type="button" onclick="goToDelegatePage(${p})" class="w-8 h-8 rounded-xl font-bold text-xs transition cursor-pointer ${isActive ? 'bg-fast-dark text-white shadow-xs' : 'bg-white border border-fast-border text-slate-600 hover:bg-slate-50'}">
                ${p}
            </button>
        `;
    }

    btnsHtml += `
        <button type="button" onclick="goToDelegatePage(${currentDelegatePage + 1})" ${currentDelegatePage === totalPages ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl border border-fast-border font-bold text-xs ${currentDelegatePage === totalPages ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400' : 'bg-white hover:bg-slate-50 text-fast-dark cursor-pointer'}">
            Sau →
        </button>
    `;

    buttonsEl.innerHTML = btnsHtml;
}

function updateDelegatesUI() {
    const khachList = allDelegatesData.filter(item => item.group && (item.group.toLowerCase().includes('khách') || item.group.toLowerCase().includes('đối tác')));
    const fhnList = allDelegatesData.filter(item => getMemberBranch(item) === 'FHN');
    const fdnList = allDelegatesData.filter(item => getMemberBranch(item) === 'FDN');
    const fsgList = allDelegatesData.filter(item => getMemberBranch(item) === 'FSG');
    const withRelativesList = allDelegatesData.filter(item => getRelativesCount(item) > 0);

    const countAll = document.getElementById('count-all');
    const countKhach = document.getElementById('count-khach');
    const countFhn = document.getElementById('count-fhn');
    const countFdn = document.getElementById('count-fdn');
    const countFsg = document.getElementById('count-fsg');
    const countRelatives = document.getElementById('count-relatives');

    const exportDelBar = document.getElementById('admin-export-delegates-bar');
    if (exportDelBar) {
        if (isAdminLoggedIn) exportDelBar.classList.remove('hidden');
        else exportDelBar.classList.add('hidden');
    }
    const devMockBtn = document.getElementById('btn-gen-mock-delegates');
    const devClearBtn = document.getElementById('btn-clear-all-delegates');
    if (devMockBtn) devMockBtn.classList.toggle('hidden', !(isAdminLoggedIn && ENABLE_DEV_TOOLS));
    if (devClearBtn) devClearBtn.classList.toggle('hidden', !(isAdminLoggedIn && ENABLE_DEV_TOOLS));

    if (countAll) countAll.textContent = allDelegatesData.length;
    if (countKhach) countKhach.textContent = khachList.length;
    if (countFhn) countFhn.textContent = fhnList.length;
    if (countFdn) countFdn.textContent = fdnList.length;
    if (countFsg) countFsg.textContent = fsgList.length;
    if (countRelatives) countRelatives.textContent = withRelativesList.length;

    populateDepartmentOptions();
    populateTravelFilterOptions();
    populateBusFilterOptions();

    const displayList = getFilteredDelegatesList();

    let totalRelativesCount = 0;
    allDelegatesData.forEach(item => {
        totalRelativesCount += getRelativesCount(item);
    });

    const statsTextEl = document.getElementById('stats-text');
    const statsDetailEl = document.getElementById('stats-detail');
    if (statsTextEl) statsTextEl.innerHTML = `Tổng số lượng tham dự thực tế: <b>${allDelegatesData.length + totalRelativesCount} người</b>`;
    if (statsDetailEl) statsDetailEl.innerHTML = `(Gồm <b>${allDelegatesData.length}</b> đại biểu chính thức và <b>${totalRelativesCount}</b> người thân đi kèm)`;

    const summaryPanel = document.getElementById('logistics-summary-panel');
    if (summaryPanel && !summaryPanel.classList.contains('hidden')) {
        renderLogisticsSummary();
    }

    const totalFiltered = displayList.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / DELEGATES_PAGE_SIZE));
    if (currentDelegatePage > totalPages) currentDelegatePage = totalPages;
    if (currentDelegatePage < 1) currentDelegatePage = 1;
    const startOffset = (currentDelegatePage - 1) * DELEGATES_PAGE_SIZE;
    const pagedList = displayList.slice(startOffset, startOffset + DELEGATES_PAGE_SIZE);

    const groupedCardsEl = document.getElementById('delegates-grouped-cards');
    const summaryEl = document.getElementById('delegates-filter-summary');
    if (summaryEl) {
        const branchName = currentFilter === 'fhn' ? 'Hà Nội (FHN)' : (currentFilter === 'fdn' ? 'Đà Nẵng (FDN)' : (currentFilter === 'fsg' ? 'Sài Gòn (FSG)' : 'Tất cả 3 miền'));
        summaryEl.textContent = `Đang xem ${pagedList.length} / ${totalFiltered} CBNV · ${branchName}`;
    }

    if (groupedCardsEl) {
        const branchGroups = [
            { code: 'FHN', label: 'Chi nhánh Hà Nội (FHN)' },
            { code: 'FDN', label: 'Chi nhánh Đà Nẵng (FDN)' },
            { code: 'FSG', label: 'Chi nhánh Sài Gòn (FSG)' },
            { code: 'KHÁC', label: 'Đơn vị khác' }
        ];
        groupedCardsEl.innerHTML = branchGroups
            .map(bg => {
                const items = pagedList.filter(d => getMemberBranch(d) === bg.code);
                if (!items.length) return '';
                return `
                    <div class="space-y-4">
                        <div class="flex items-center justify-between gap-2">
                            <h2 class="font-display font-extrabold text-xl sm:text-2xl text-fast-dark flex items-center gap-2">
                                <span class="w-2.5 h-2.5 rounded-full bg-fast-primary"></span>
                                <span>${escapeHTML(bg.label)}</span>
                            </h2>
                            <span class="px-3 py-1 rounded-full bg-fast-card border border-fast-border text-xs font-extrabold text-fast-dark">${items.length} CBNV</span>
                        </div>
                        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                            ${items.map(it => buildPortraitMemberCardHtml(it, bg.code)).join('')}
                        </div>
                    </div>
                `;
            })
            .filter(Boolean)
            .join('');
    }

    renderDelegatesPagination(totalFiltered);
    hydrateLazyAvatars();
}

// ==================== 11. TRA CỨU, FIREBASE AUTH ADMIN & CHỈNH SỬA ====================
function openLookupModal() {
    document.getElementById('lookup-modal').classList.remove('hidden');
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeLookupModal() {
    document.getElementById('lookup-modal').classList.add('hidden');
}

function handleLookupSubmit(event) {
    event.preventDefault();
    performLookup(document.getElementById('lookup-query').value.trim());
}

async function performLookup(query) {
    const resultDiv = document.getElementById('lookup-result');
    const cleanQuery = query.trim().toUpperCase();
    const digitsQuery = normalizeVietnamPhone(query);
    const queryPhoneHash = isValidVietnamPhone(digitsQuery) ? await hashPhoneForLookup(digitsQuery) : '';
    resultDiv.classList.remove('hidden');

    const found = allDelegatesData.find(item => {
        const code = (item.code || '').trim().toUpperCase();
        if (code === cleanQuery) return true;
        if (queryPhoneHash && item.phoneHash === queryPhoneHash) return true;
        const priv = getDelegatePrivateData(item);
        const phone = normalizeVietnamPhone(priv.phone);
        return Boolean(digitsQuery.length >= 4 && phone && phone.includes(digitsQuery));
    });

    if (found) {
        resultDiv.innerHTML = buildDelegateBadgeCardHtml(found);
        if (delegateHasRemoteAvatar(found)) {
            loadAvatarByKey(getDelegateAvatarKey(found));
        }
    } else {
        resultDiv.innerHTML = `<div class="p-4 rounded-2xl bg-fast-body border border-fast-border text-center text-xs text-slate-600">Không tìm thấy thông tin đăng ký. Vui lòng nhập chính xác mã FAST30-XXXX hoặc đủ 10 số điện thoại đã đăng ký.</div>`;
    }
}

function requireAdminAuth(actionLabel = 'thực hiện thao tác này') {
    if (isAdminLoggedIn && auth.currentUser) return true;
    showToast(`Vui lòng đăng nhập tài khoản BTC để ${actionLabel}.`);
    openAdminModal();
    return false;
}

function openAdminModal() {
    const modal = document.getElementById('admin-login-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    const passInput = document.getElementById('admin-password-input');
    if (passInput) passInput.value = '';
    const emailInput = document.getElementById('admin-email-input');
    if (emailInput && !emailInput.value) {
        emailInput.focus();
    }
}

function closeAdminModal() {
    const modal = document.getElementById('admin-login-modal');
    if (modal) modal.classList.add('hidden');
}

function handleAdminAuthLogin(event) {
    event.preventDefault();
    const email = normalizeEmailAddress(document.getElementById('admin-email-input')?.value);
    const password = document.getElementById('admin-password-input')?.value || '';
    const submitBtn = document.getElementById('btn-admin-auth-submit');

    if (!isValidEmailAddress(email) || !password) {
        alert("Vui lòng nhập đúng định dạng Email và Mật khẩu BTC.");
        return;
    }

    if (submitBtn) submitBtn.disabled = true;
    auth.signInWithEmailAndPassword(email, password)
        .then(() => {
            closeAdminModal();
            showToast("Đăng nhập BTC thành công!");
        })
        .catch((err) => {
            console.error("Firebase Auth signIn error:", err);
            alert("Đăng nhập thất bại: vui lòng kiểm tra lại Email và Mật khẩu BTC.");
        })
        .finally(() => {
            if (submitBtn) submitBtn.disabled = false;
        });
}

function handleAdminAuthLogout() {
    auth.signOut()
        .then(() => {
            closeAdminModal();
            showToast("Đã đăng xuất quyền BTC.");
        })
        .catch((err) => {
            console.error("Firebase Auth signOut error:", err);
        });
}

function deleteDelegateRecord(firebaseKey) {
    if (!requireAdminAuth('xóa đại biểu')) return;
    if (confirm("Bạn có chắc chắn muốn xóa đại biểu này không?")) {
        Promise.all([
            db.ref('delegates/' + firebaseKey).remove(),
            db.ref('delegates_private/' + firebaseKey).remove().catch(() => {}),
            db.ref('avatars/' + firebaseKey).remove().catch(() => {})
        ])
            .then(() => {
                avatarCache.delete(firebaseKey);
                showToast("Đã xóa đại biểu thành công!");
            })
            .catch(err => {
                console.error(err);
                alert("Không thể xóa bản ghi. Vui lòng kiểm tra quyền BTC.");
            });
    }
}

function openEditModal(firebaseKey) {
    if (!requireAdminAuth('chỉnh sửa thông tin đại biểu')) return;
    const delegate = allDelegatesData.find(item => (item.firebaseKey === firebaseKey || item.id === firebaseKey));
    if (!delegate) return;

    const groupVal = delegate.group || 'CBNV FAST Hà Nội (FHN)';
    document.getElementById('edit-firebase-key').value = firebaseKey;
    document.getElementById('edit-name').value = delegate.name || '';
    const editCompEl = document.getElementById('edit-company');
    if (editCompEl) editCompEl.value = delegate.company || '';
    document.getElementById('edit-group').value = groupVal;
    populateDepartmentDropdownForForm('edit', groupVal, delegate.role || '');
    const privData = getDelegatePrivateData(delegate);
    document.getElementById('edit-phone').value = privData.phone || '';
    document.getElementById('edit-email').value = privData.email || '';
    document.getElementById('edit-travel').value = normalizeTravelMethod(delegate.travel);
    const editActEl = document.getElementById('edit-activity');
    if (editActEl) {
        const actVal = delegate.activity || 'Tham dự trọn gói (Gala, Hội thao & Tham quan Phong Nha)';
        if (!Array.from(editActEl.options).some(o => o.value === actVal)) {
            const opt = document.createElement('option');
            opt.value = actVal;
            opt.textContent = actVal;
            editActEl.appendChild(opt);
        }
        editActEl.value = actVal;
    }
    const editBusEl = document.getElementById('edit-bus');
    if (editBusEl) editBusEl.value = normalizeBusLabel(delegate.bus);

    const cachedAv = avatarCache.get(firebaseKey);
    if (isSafeAvatarDataUrl(cachedAv)) {
        setAvatarPreviewUI('edit', cachedAv);
    } else if (isSafeAvatarDataUrl(delegate.avatar)) {
        setAvatarPreviewUI('edit', delegate.avatar);
    } else {
        setAvatarPreviewUI('edit', '');
        if (delegate.hasAvatar) {
            loadAvatarByKey(firebaseKey).then(url => {
                if (url && document.getElementById('edit-firebase-key')?.value === firebaseKey) {
                    setAvatarPreviewUI('edit', url);
                }
            });
        }
    }

    const currentSports = Array.isArray(delegate.sports) ? delegate.sports : [];
    document.querySelectorAll('input[name="edit-sports"]').forEach(cb => {
        cb.checked = currentSports.includes(cb.value);
    });

    const container = document.getElementById('edit-relatives-container');
    container.innerHTML = '';
    const rels = getRelativesArray(delegate);
    rels.forEach(r => addEditRelativeRow(r.name, r.relation, r.type, r.dob || ''));

    const modal = document.getElementById('edit-modal');
    const content = document.getElementById('edit-modal-content');
    modal.classList.remove('hidden');
    if (typeof lucide !== 'undefined') lucide.createIcons();
    setTimeout(() => {
        modal.classList.add('opacity-100');
        content.classList.remove('scale-95');
        content.classList.add('scale-100');
    }, 10);
}

function addEditRelativeRow(name = '', relation = 'Vợ/Chồng', type = 'Người lớn (Từ 12 tuổi)', dob = '') {
    const container = document.getElementById('edit-relatives-container');
    const rowId = 'edit-rel-' + Date.now() + Math.floor(Math.random() * 1000);
    const isChild = String(type || '').startsWith('Trẻ em');
    container.insertAdjacentHTML('beforeend', `
        <div id="${rowId}" class="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <div class="flex justify-between items-center">
                <span class="font-bold text-fast-dark">Người thân đi kèm</span>
                <button type="button" onclick="document.getElementById('${rowId}').remove()" class="text-red-500 font-bold">Xóa</button>
            </div>
            <input type="text" value="${escapeHTML(name)}" maxlength="80" placeholder="Họ và tên..." class="edit-rel-name w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white">
            <div class="grid grid-cols-2 gap-2">
                <select class="edit-rel-relation px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white">
                    <option value="Vợ/Chồng" ${relation === 'Vợ/Chồng' ? 'selected' : ''}>Vợ / Chồng</option>
                    <option value="Con cái" ${relation === 'Con cái' ? 'selected' : ''}>Con cái</option>
                    <option value="Bố/Mẹ" ${relation === 'Bố/Mẹ' ? 'selected' : ''}>Bố / Mẹ</option>
                </select>
                <select onchange="toggleRelativeDobField(this, 'edit-rel-dob-wrap')" class="edit-rel-type px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white">
                    ${buildRelativeAgeOptionsHtml(type)}
                </select>
            </div>
            <div class="edit-rel-dob-wrap ${isChild ? '' : 'hidden'} pt-1">
                <label class="block text-[11px] font-bold text-fast-dark mb-1">Ngày tháng năm sinh của trẻ *</label>
                <input type="date" value="${escapeHTML(dob)}" max="2027-07-12" class="edit-rel-dob w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white">
            </div>
        </div>
    `);
}

function closeEditModal() {
    const modal = document.getElementById('edit-modal');
    const content = document.getElementById('edit-modal-content');
    if (!modal || !content) return;
    modal.classList.remove('opacity-100');
    content.classList.remove('scale-100');
    content.classList.add('scale-95');
    setTimeout(() => modal.classList.add('hidden'), 250);
}

async function handleEditSubmit(event) {
    event.preventDefault();
    if (!requireAdminAuth('lưu chỉnh sửa')) return;

    const firebaseKey = document.getElementById('edit-firebase-key').value;
    if (!firebaseKey) return;

    const existingDelegate = allDelegatesData.find(item => (item.firebaseKey === firebaseKey || item.id === firebaseKey));

    const selectedSports = Array.from(
        document.querySelectorAll('input[name="edit-sports"]:checked')
    ).map(cb => cb.value);

    const rawRelatives = [];
    document.querySelectorAll('#edit-relatives-container > div').forEach(row => {
        rawRelatives.push({
            name: row.querySelector('.edit-rel-name')?.value || '',
            relation: row.querySelector('.edit-rel-relation')?.value,
            type: row.querySelector('.edit-rel-type')?.value,
            dob: row.querySelector('.edit-rel-dob')?.value || ''
        });
    });

    const editBusInput = document.getElementById('edit-bus');
    const rawBusValue = editBusInput ? editBusInput.value : (existingDelegate?.bus || '');

    const validation = normalizeAndValidateDelegateInput({
        name: document.getElementById('edit-name').value,
        group: document.getElementById('edit-group').value,
        company: document.getElementById('edit-company')?.value || existingDelegate?.company || document.getElementById('edit-group').value,
        role: document.getElementById('edit-role').value,
        phone: document.getElementById('edit-phone').value,
        email: document.getElementById('edit-email').value,
        travel: document.getElementById('edit-travel').value,
        activity: document.getElementById('edit-activity').value,
        bus: rawBusValue,
        sports: selectedSports,
        relatives: rawRelatives
    });

    if (validation.error) {
        alert(validation.error);
        return;
    }

    const clean = validation.data;
    const submitBtn = document.getElementById('btn-edit-submit');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Đang lưu...';
    }

    try {
        const resolvedAvatar = resolveAvatarForDatabase(pendingAvatarData['edit']);
        const phoneHash = await hashPhoneForLookup(clean.phone);
        const relCount = Array.isArray(clean.relatives) ? clean.relatives.length : 0;

        const updatedPublicFields = {
            name: clean.name,
            company: clean.company,
            group: clean.group,
            branch: clean.branch,
            role: clean.role,
            phoneHash,
            phone: null,
            email: null,
            avatar: null,
            relatives: null,
            travel: clean.travel,
            activity: clean.activity,
            bus: clean.bus || null,
            hasAvatar: Boolean(resolvedAvatar),
            sports: clean.sports.length > 0 ? clean.sports : null,
            relativesCount: relCount,
            updatedAt: firebase.database.ServerValue.TIMESTAMP,
            updatedBy: auth.currentUser?.email || ''
        };

        const updatedPrivateFields = {
            code: existingDelegate?.code || '',
            phone: clean.phone,
            email: clean.email || null,
            relatives: clean.relatives,
            updatedAt: firebase.database.ServerValue.TIMESTAMP,
            updatedBy: auth.currentUser?.email || ''
        };

        const ops = [
            db.ref('delegates/' + firebaseKey).update(updatedPublicFields),
            db.ref('delegates_private/' + firebaseKey).update(updatedPrivateFields)
        ];
        if (resolvedAvatar) {
            ops.push(db.ref('avatars/' + firebaseKey).set(resolvedAvatar));
            avatarCache.set(firebaseKey, resolvedAvatar);
        } else {
            ops.push(db.ref('avatars/' + firebaseKey).remove().catch(() => {}));
            avatarCache.set(firebaseKey, null);
        }

        await Promise.all(ops);
        closeEditModal();
        showToast("Cập nhật thông tin thành công!");
    } catch (err) {
        console.error(err);
        alert("Không thể cập nhật dữ liệu. Vui lòng kiểm tra quyền BTC.");
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Lưu thay đổi';
        }
    }
}

function addRelativeRow() {
    const container = document.getElementById('relatives-container');
    if (!container) return;
    const rowId = 'rel-row-' + Date.now() + Math.floor(Math.random() * 1000);
    container.insertAdjacentHTML('beforeend', `
        <div id="${rowId}" class="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
            <div class="flex items-center justify-between">
                <span class="font-extrabold text-fast-dark">Người thân đi kèm</span>
                <button type="button" onclick="document.getElementById('${rowId}').remove()" class="text-red-500 font-bold">Xóa dòng</button>
            </div>
            <input type="text" maxlength="80" placeholder="Họ và tên người thân..." class="rel-name-input w-full px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none">
            <div class="grid grid-cols-2 gap-2">
                <select class="rel-relation-input px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none">
                    <option value="Vợ/Chồng">Vợ / Chồng</option>
                    <option value="Con cái">Con cái</option>
                    <option value="Bố/Mẹ">Bố / Mẹ</option>
                </select>
                <select class="rel-type-input px-3 py-2 rounded-xl border border-slate-200 bg-white outline-none">
                    <option value="Người lớn (Từ 12 tuổi)">Người lớn (Từ 12 tuổi)</option>
                    <option value="Người cao tuổi (Từ 60 tuổi)">Người cao tuổi (Từ 60 tuổi)</option>
                    <option value="Trẻ em (2 - 12 tuổi)">Trẻ em (2 - 12 tuổi)</option>
                    <option value="Trẻ em (Dưới 2 tuổi)">Trẻ em (Dưới 2 tuổi)</option>
                </select>
            </div>
        </div>
    `);
}

// ==================== 12. CLIP CHÀO MỪNG CHẠY LẦN LƯỢT TỪNG CBNV ====================
let reelMusicEnabled = true;
let reelAudioCtx = null;
let reelSynthTimer = null;
let reelCustomAudio = null;
let reelCustomObjectUrl = '';

const DEFAULT_REEL_MUSIC_URL = './welcome-music.mp3';

const NCS_MUSIC_CREDIT_TEXT = [
    "Song: Jim Yosef - Firefly",
    "Music provided by NoCopyrightSounds",
    "Free Download/Stream: https://ncs.io/jyfirefly"
].join("\n");

function copyNcsMusicCredit() {
    copyTextFallback(NCS_MUSIC_CREDIT_TEXT);
    showToast("Đã sao chép ghi nguồn nhạc NCS!");
}

function ensureReelAudioElement(srcUrl) {
    if (!srcUrl) return null;
    if (!reelCustomAudio) {
        reelCustomAudio = new Audio();
        reelCustomAudio.loop = true;
        reelCustomAudio.volume = 0.65;
        reelCustomAudio.preload = 'auto';
    }
    if (reelCustomAudio.src !== new URL(srcUrl, window.location.href).href) {
        reelCustomAudio.src = srcUrl;
    }
    return reelCustomAudio;
}

function updateReelMusicUI() {
    const labelEl = document.getElementById('reel-music-label');
    if (labelEl) {
        labelEl.textContent = reelMusicEnabled ? 'Nhạc nền: Bật' : 'Nhạc nền: Tắt';
    }
}

async function playCelebrationChord() {
    if (!reelMusicEnabled || !reelPlaying) return;

    const sourceUrl = reelCustomObjectUrl || DEFAULT_REEL_MUSIC_URL;
    if (sourceUrl) {
        try {
            const audioEl = ensureReelAudioElement(sourceUrl);
            if (audioEl && audioEl.paused) {
                await audioEl.play();
            }
            return;
        } catch (_) {}
    }

    try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        if (!reelAudioCtx) {
            reelAudioCtx = new AudioContextClass();
        }
        if (reelAudioCtx.state === 'suspended') {
            await reelAudioCtx.resume();
        }

        const chordProgression = [
            [523.25, 659.25, 783.99],
            [698.46, 880.00, 1046.50],
            [783.99, 987.77, 1174.66],
            [523.25, 783.99, 1046.50]
        ];
        const chord = chordProgression[Math.abs(reelIndex) % chordProgression.length];
        const now = reelAudioCtx.currentTime;

        chord.forEach((freq, idx) => {
            const osc = reelAudioCtx.createOscillator();
            const gain = reelAudioCtx.createGain();
            osc.type = idx === 0 ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.06);

            const peakGain = idx === 0 ? 0.06 : 0.035;
            gain.gain.setValueAtTime(0.0001, now + idx * 0.06);
            gain.gain.exponentialRampToValueAtTime(peakGain, now + idx * 0.06 + 0.14);
            gain.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.06 + 1.9);

            osc.connect(gain);
            gain.connect(reelAudioCtx.destination);
            osc.start(now + idx * 0.06);
            osc.stop(now + idx * 0.06 + 2.0);
        });
    } catch (_) {}
}

function startReelMusic() {
    stopReelMusic();
    if (!reelMusicEnabled || !reelPlaying) return;

    playCelebrationChord();

    if (!reelCustomObjectUrl && !DEFAULT_REEL_MUSIC_URL) {
        reelSynthTimer = setInterval(() => {
            if (reelMusicEnabled && reelPlaying) {
                playCelebrationChord();
            }
        }, 2100);
    }
}

function stopReelMusic() {
    if (reelSynthTimer) {
        clearInterval(reelSynthTimer);
        reelSynthTimer = null;
    }
    if (reelCustomAudio) {
        try {
            reelCustomAudio.pause();
        } catch (_) {}
    }
}

function toggleReelMusic() {
    reelMusicEnabled = !reelMusicEnabled;
    updateReelMusicUI();
    if (reelMusicEnabled) {
        startReelMusic();
        showToast("Đã bật nhạc nền clip chào mừng");
    } else {
        stopReelMusic();
        showToast("Đã tắt nhạc nền");
    }
}

function handleReelMusicUpload(event) {
    const file = event.target?.files?.[0];
    if (!file) return;

    stopReelMusic();
    if (reelCustomObjectUrl) {
        URL.revokeObjectURL(reelCustomObjectUrl);
        reelCustomObjectUrl = '';
    }

    reelCustomObjectUrl = URL.createObjectURL(file);
    reelMusicEnabled = true;
    updateReelMusicUI();

    if (reelPlaying) {
        playCelebrationChord();
    }
    showToast(`Đã tải nhạc nền: ${file.name}`);
}

function syncReelFullscreenLabel() {
    const labelEl = document.getElementById('reel-fs-label');
    const isFs = Boolean(document.fullscreenElement);
    if (labelEl) {
        labelEl.textContent = isFs ? 'Thoát Full' : 'Full màn hình';
    }
}

function enterReelFullscreen() {
    const target = document.getElementById('welcome-reel-wrapper') || document.getElementById('welcome-reel-modal');
    if (target && target.requestFullscreen && !document.fullscreenElement) {
        target.requestFullscreen().catch(() => {}).finally(syncReelFullscreenLabel);
    }
}

function toggleReelFullscreen() {
    const target = document.getElementById('welcome-reel-wrapper') || document.getElementById('welcome-reel-modal');
    if (!document.fullscreenElement) {
        if (target && target.requestFullscreen) {
            target.requestFullscreen().catch(() => {}).finally(syncReelFullscreenLabel);
        }
    } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {}).finally(syncReelFullscreenLabel);
    }
}

document.addEventListener('fullscreenchange', syncReelFullscreenLabel);

function getReelEligibleDelegates() {
    return allDelegatesData.filter(d => {
        if (reelBranchFilter !== 'ALL' && getMemberBranch(d) !== reelBranchFilter) {
            return false;
        }
        return true;
    });
}

function setReelBranch(branch) {
    reelBranchFilter = branch;
    ['ALL', 'FHN', 'FDN', 'FSG'].forEach(b => {
        const btn = document.getElementById(`reel-branch-${b}`);
        if (!btn) return;
        btn.className = (b === branch)
            ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-[#FDE047] text-fast-dark'
            : 'px-3 py-1.5 rounded-xl text-xs font-bold bg-white/15 text-white hover:bg-white/25';
    });
    reelList = getReelEligibleDelegates();
    reelIndex = 0;
    renderCurrentReelSlide(true);
}

function renderCurrentReelSlide(restartTimer = true) {
    reelList = getReelEligibleDelegates();
    const slideEl = document.getElementById('welcome-reel-slide');
    const counterEl = document.getElementById('welcome-reel-counter');
    if (!slideEl) return;

    if (reelList.length === 0) {
        if (counterEl) counterEl.textContent = '0 / 0';
        slideEl.innerHTML = `
            <div class="text-center py-12 space-y-2">
                <div class="text-2xl font-extrabold text-[#FDE047]">Chưa có CBNV nào trong danh sách chào mừng</div>
                <p class="text-sm text-white/80">Hãy đăng ký hoặc chọn chi nhánh khác để chạy clip chào mừng.</p>
            </div>
        `;
        stopReelTimers();
        return;
    }

    if (reelIndex >= reelList.length) reelIndex = 0;
    if (reelIndex < 0) reelIndex = reelList.length - 1;

    const person = reelList[reelIndex];
    const avatarSrc = getDelegateAvatarSrc(person);
    const branch = getMemberBranch(person);
    const sportsText = Array.isArray(person.sports) && person.sports.length ? person.sports.join(' · ') : '';

    if (counterEl) {
        counterEl.textContent = `${reelIndex + 1} / ${reelList.length}`;
    }

    slideEl.innerHTML = `
        <div class="flex flex-col md:flex-row items-center justify-center gap-4 sm:gap-8 md:gap-12 transition-all duration-500 max-h-full">
            <div class="relative shrink-0 flex items-center justify-center">
                <div class="pointer-events-none absolute -inset-6 sm:-inset-9 rounded-full blur-2xl opacity-90 animate-pulse"
                     style="background: radial-gradient(circle, rgba(253, 224, 71, 0.58) 0%, rgba(0, 181, 188, 0.30) 48%, rgba(255, 107, 53, 0.16) 70%, transparent 82%);"></div>
                <div class="pointer-events-none absolute -inset-2.5 sm:-inset-3.5 rounded-[30px] sm:rounded-[40px] border border-[#FDE047]/50 shadow-[0_0_40px_rgba(253,224,71,0.38)]"></div>
                <div class="relative z-10 w-44 h-44 sm:w-64 sm:h-64 lg:w-80 lg:h-80 rounded-[26px] sm:rounded-[34px] p-1.5 sm:p-2 bg-gradient-to-br from-[#FDE047] via-amber-300 to-[#FF6B35] shadow-[0_18px_48px_rgba(0,0,0,0.6)]">
                    <img src="${avatarSrc}" ${getAvatarImgAttrs(person)} alt="${escapeHTML(person.name || '')}" class="w-full h-full object-cover rounded-[20px] sm:rounded-[26px] bg-white">
                </div>
                <span class="z-20 absolute -bottom-3 sm:-bottom-4 left-1/2 -translate-x-1/2 px-3 sm:px-4 py-0.5 sm:py-1 rounded-full bg-[#00282A] border border-[#FDE047] text-[#FDE047] font-mono text-[11px] sm:text-sm font-extrabold shadow-lg whitespace-nowrap">
                    ${escapeHTML(person.code || 'FAST30-XXXX')}
                </span>
            </div>

            <div class="relative z-10 text-center md:text-left max-w-2xl space-y-1.5 sm:space-y-3 pt-2 md:pt-0">
                <span class="inline-block px-3 sm:px-4 py-0.5 sm:py-1 rounded-full bg-white/15 border border-[#FDE047]/50 text-[#FDE047] text-[10px] sm:text-xs font-extrabold uppercase tracking-wider">
                    CHÀO MỪNG FASTer · CHI NHÁNH ${escapeHTML(branch)}
                </span>
                <h2 class="font-display font-extrabold text-2xl sm:text-4xl lg:text-6xl text-white leading-tight drop-shadow-[0_4px_16px_rgba(0,0,0,0.45)]">
                    ${escapeHTML(person.name || '')}
                </h2>
                <p class="text-xs sm:text-lg text-teal-100 font-medium truncate">
                    ${escapeHTML(person.role || person.group || 'CBNV FAST')}
                </p>
                ${sportsText ? `<div class="inline-block px-3 sm:px-4 py-1 sm:py-1.5 rounded-xl bg-black/30 border border-white/15 text-[11px] sm:text-sm font-bold text-[#FDE047]">🏅 Tham gia: ${escapeHTML(sportsText)}</div>` : ''}
            </div>
        </div>
    `;

    if (delegateHasRemoteAvatar(person)) loadAvatarByKey(getDelegateAvatarKey(person));
    if (restartTimer && reelPlaying) {
        startReelCycle();
    }
}

function stopReelTimers() {
    if (reelIntervalId) {
        clearTimeout(reelIntervalId);
        reelIntervalId = null;
    }
    if (reelProgressRafId) {
        cancelAnimationFrame(reelProgressRafId);
        reelProgressRafId = null;
    }
}

function startReelCycle() {
    stopReelTimers();
    if (!reelPlaying || reelList.length === 0) return;

    reelSlideStartTime = performance.now();
    const progEl = document.getElementById('welcome-reel-progress');

    const stepProgress = (now) => {
        if (!reelPlaying) return;
        const elapsed = now - reelSlideStartTime;
        const pct = Math.min(100, (elapsed / reelDurationMs) * 100);
        if (progEl) progEl.style.width = `${pct}%`;
        if (elapsed < reelDurationMs) {
            reelProgressRafId = requestAnimationFrame(stepProgress);
        }
    };

    if (progEl) progEl.style.width = '0%';
    reelProgressRafId = requestAnimationFrame(stepProgress);

    reelIntervalId = setTimeout(() => {
        if (!reelPlaying) return;
        reelIndex = (reelIndex + 1) % reelList.length;
        renderCurrentReelSlide(true);
    }, reelDurationMs);
}

function toggleReelPlayPause() {
    reelPlaying = !reelPlaying;
    const btn = document.getElementById('btn-reel-toggle');
    if (btn) {
        btn.textContent = reelPlaying ? '⏸ Tạm dừng' : '▶ Tiếp tục chạy';
    }
    if (reelPlaying) {
        startReelCycle();
        startReelMusic();
    } else {
        stopReelTimers();
        stopReelMusic();
    }
}

function nextReelSlide() {
    if (reelList.length === 0) return;
    reelIndex = (reelIndex + 1) % reelList.length;
    renderCurrentReelSlide(true);
}

function prevReelSlide() {
    if (reelList.length === 0) return;
    reelIndex = (reelIndex - 1 + reelList.length) % reelList.length;
    renderCurrentReelSlide(true);
}

function changeReelSpeed(msVal) {
    reelDurationMs = Number(msVal) || 3500;
    if (reelPlaying) startReelCycle();
}

function openWelcomeReelModal() {
    reelBranchFilter = 'ALL';
    reelIndex = 0;
    reelPlaying = true;
    const toggleBtn = document.getElementById('btn-reel-toggle');
    if (toggleBtn) toggleBtn.textContent = '⏸ Tạm dừng';

    document.getElementById('welcome-reel-modal')?.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setReelBranch('ALL');
    updateReelMusicUI();
    startReelMusic();
    enterReelFullscreen();
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeWelcomeReelModal() {
    reelPlaying = false;
    stopReelTimers();
    stopReelMusic();
    if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
    }
    document.getElementById('welcome-reel-modal')?.classList.add('hidden');
    document.body.style.overflow = '';
    syncReelFullscreenLabel();
}

// ==================== 13. COUNTDOWN, LỊCH TRÌNH, ẤN PHẨM & LIGHTBOX ====================
const eventTargetDate = new Date('2027-07-09T08:00:00+07:00');
function updateCountdown() {
    const distance = eventTargetDate.getTime() - Date.now();
    if (distance <= 0) return;
    document.getElementById('cd-days').textContent = String(Math.floor(distance / (1000 * 60 * 60 * 24))).padStart(2, '0');
    document.getElementById('cd-hours').textContent = String(Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))).padStart(2, '0');
    document.getElementById('cd-minutes').textContent = String(Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60))).padStart(2, '0');
    document.getElementById('cd-seconds').textContent = String(Math.floor((distance % (1000 * 60)) / 1000)).padStart(2, '0');
}
updateCountdown();
setInterval(updateCountdown, 1000);

function selectDetailedDay(dayNum) {
    currentDetailedDay = dayNum;
    document.querySelectorAll('.dp-day-tab').forEach(tab => {
        tab.classList.remove('bg-[#00979C]', 'text-white', 'shadow-sm');
        tab.classList.add('bg-transparent', 'hover:bg-[#FAF9F6]', 'text-[#2D3748]');
        const titleSpan = tab.querySelector('span:first-child');
        const subSpan = tab.querySelector('span:last-child');
        if (titleSpan) { titleSpan.classList.remove('text-white'); titleSpan.classList.add('text-[#2D3748]'); }
        if (subSpan) { subSpan.classList.remove('text-white/90'); subSpan.classList.add('text-[#64748B]'); }
    });

    const activeTab = document.getElementById(`dp-tab-${dayNum}`);
    if (activeTab) {
        activeTab.classList.remove('bg-transparent', 'hover:bg-[#FAF9F6]', 'text-[#2D3748]');
        activeTab.classList.add('bg-[#00979C]', 'text-white', 'shadow-sm');
        const titleSpan = activeTab.querySelector('span:first-child');
        const subSpan = activeTab.querySelector('span:last-child');
        if (titleSpan) { titleSpan.classList.remove('text-[#2D3748]'); titleSpan.classList.add('text-white'); }
        if (subSpan) { subSpan.classList.remove('text-[#64748B]'); subSpan.classList.add('text-white/90'); }
    }

    document.querySelectorAll('.dp-day-section').forEach(sec => sec.classList.add('hidden'));
    const activeSec = document.getElementById(`dp-day-panel-${dayNum}`);
    if (activeSec) activeSec.classList.remove('hidden');
}

function downloadICS() {
    const icsContent = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//FAST Software//FAST 30 Nam//VI',
        'BEGIN:VEVENT',
        'UID:fast30-flc-quangbinh-4n3d-2027@fast.com.vn',
        'DTSTAMP:20261126T080000Z',
        'DTSTART:20270709T010000Z',
        'DTEND:20270712T100000Z',
        'SUMMARY:FAST 30 Năm (1997–2027) — FLC Quang Binh Beach & Golf Resort (4N3Đ)',
        'LOCATION:FLC Quang Binh Beach & Golf Resort, Hải Ninh, Quảng Ninh, Quảng Bình',
        'END:VEVENT',
        'END:VCALENDAR'
    ].join('\r\n');
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'FAST-30-Nam-FLC-Quang-Binh-4N3D-2027.ics';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Đã tải lịch sự kiện về thiết bị!');
}

const mockupDetails = {
    polo: { title: 'Áo Polo Đồng Phục FAST 30 Năm', desc: 'Áo polo xanh Teal thêu logo FAST 30 nền trắng viền vàng tại ngực trái.', specs: ['<strong>Chất liệu:</strong> Cá sấu thoáng mát', '<strong>Kích cỡ:</strong> S – 3XL'] },
    badge: { title: 'Thẻ Đại Biểu & Dây Đeo QR', desc: 'Thẻ định danh cá nhân tích hợp mã QR hỗ trợ check-in và kết nối.', specs: ['<strong>Kích thước:</strong> 9cm x 12cm'] },
    stage: { title: 'Backdrop Sân Khấu Chính Gala Dinner', desc: 'Màn hình LED trung tâm tại đêm Gala kỷ niệm 30 năm.', specs: ['<strong>Thời gian:</strong> 18:00 ngày 11/07/2027'] },
    flag: { title: 'Banner & Cờ Phướn Đón Khách', desc: 'Hệ thống cờ phướn và standee chào đón các đoàn 3 miền.', specs: ['<strong>Kích thước cờ:</strong> 0.8m x 2.2m'] }
};

function openMockupModal(key) {
    const info = mockupDetails[key];
    if (!info) return;
    document.getElementById('mockup-modal-title').textContent = info.title;
    document.getElementById('mockup-modal-desc').textContent = info.desc;
    document.getElementById('mockup-modal-specs').innerHTML = info.specs.map(s => `<p>• ${s}</p>`).join('');
    document.getElementById('mockup-modal').classList.remove('hidden');
}

function closeMockupModal() {
    document.getElementById('mockup-modal').classList.add('hidden');
}

const resortGallery = [
    { src: 'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1600&q=85', title: 'Hồ bơi ngoài trời & Vườn nhiệt đới', desc: 'Không gian nghỉ dưỡng và thư giãn tại FLC Quảng Bình.' },
    { src: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1600&q=85', title: 'Bãi biển cát trắng mịn', desc: 'Địa điểm Team Building & giao lưu.' },
    { src: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1600&q=85', title: 'Hệ thống Villa & Phòng nghỉ', desc: 'Lưu trú tiện nghi cho toàn thể CBNV.' },
    { src: 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1600&q=85', title: 'Trung tâm Hội nghị & Gala Dinner', desc: 'Sảnh tổ chức sự kiện chính.' },
    { src: 'https://images.unsplash.com/photo-1528127269322-539801943592?auto=format&fit=crop&w=1600&q=85', title: 'Tham Quan Vườn Quốc Gia Phong Nha – Kẻ Bàng', desc: 'Hành trình trải nghiệm kỳ quan hang động và du thuyền sông Son tại Phong Nha – Kẻ Bàng.' }
];

const mockupGallery = [
    { key: 'polo', src: 'polo-30.png', title: 'Áo Polo Đồng Phục FAST 30 Năm', desc: 'Áo polo xanh Teal (#00979C) phối viền cam (#FF6B35), logo FAST 30 Năm thêu ngực trái.' },
    { key: 'badge', src: 'badge-30.png', title: 'Thẻ Đại Biểu & Dây Đeo QR', desc: 'Thẻ định danh FAST 30 Năm tông Teal – Vàng kim kèm ảnh chân dung và mã QR.' },
    { key: 'stage', src: 'stage-30.png', title: 'Backdrop Sân Khấu Chính Gala Dinner', desc: 'Màn hình LED sân khấu Gala với logo FAST 30 Năm và thông điệp "Am hiểu nghiệp vụ, Tận tâm đồng hành".' },
    { key: 'flag', src: 'flag-30.png', title: 'Banner & Cờ Phướn Đón Khách', desc: 'Hệ thống cờ phướn và standee chào đón các đoàn 3 miền tại Quảng Bình.' }
];

let activeLightboxItems = resortGallery;
let currentLightboxIndex = 0;
let isLightboxZoomed = false;

function resetLightboxZoom() {
    isLightboxZoomed = false;
    const img = document.getElementById('lightbox-img');
    const label = document.getElementById('lightbox-zoom-label');
    if (img) img.style.transform = 'scale(1)';
    if (label) label.textContent = 'Phóng to 1.8x';
}

function toggleLightboxZoom() {
    const img = document.getElementById('lightbox-img');
    const label = document.getElementById('lightbox-zoom-label');
    if (!img) return;
    isLightboxZoomed = !isLightboxZoomed;
    img.style.transform = isLightboxZoomed ? 'scale(1.8)' : 'scale(1)';
    if (label) label.textContent = isLightboxZoomed ? 'Thu nhỏ 1.0x' : 'Phóng to 1.8x';
}

function renderLightboxSlide() {
    const item = activeLightboxItems[currentLightboxIndex];
    if (!item) return;
    resetLightboxZoom();
    document.getElementById('lightbox-img').src = item.src;
    document.getElementById('lightbox-title').textContent = item.title;
    document.getElementById('lightbox-desc').textContent = item.desc;
    document.getElementById('lightbox-counter').textContent = `${currentLightboxIndex + 1} / ${activeLightboxItems.length}`;
}

function openResortLightbox(index) {
    activeLightboxItems = resortGallery;
    const idx = Number(index);
    currentLightboxIndex = Number.isInteger(idx) && idx >= 0 && idx < resortGallery.length ? idx : 0;
    renderLightboxSlide();
    document.getElementById('resort-lightbox').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

function openMockupLightbox(key) {
    activeLightboxItems = mockupGallery;
    const foundIdx = mockupGallery.findIndex(m => m.key === key);
    currentLightboxIndex = foundIdx >= 0 ? foundIdx : 0;
    renderLightboxSlide();
    document.getElementById('resort-lightbox').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

function changeLightboxSlide(step) {
    currentLightboxIndex = (currentLightboxIndex + step + activeLightboxItems.length) % activeLightboxItems.length;
    renderLightboxSlide();
}

function closeResortLightbox() {
    resetLightboxZoom();
    document.getElementById('resort-lightbox').classList.add('hidden');
    document.body.style.overflow = '';
}

// ==================== 14. BAN CHỈ ĐẠO F30N ====================
function formatPhone(rawPhone) {
    const clean = String(rawPhone || '').replace(/\D/g, '');
    const formatted = clean.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3');
    return { raw: clean, formatted };
}

const bcdData = {
    leader: { badge: "TRƯỞNG BAN CHỈ ĐẠO F30N", name: "Anh Phan Quốc Khánh", desc: "Trưởng ban · Chỉ đạo chung toàn bộ chuỗi hoạt động Kỷ niệm 30 năm FAST", phone: formatPhone("0903406696") },
    deputies: [
        { role: "PHÓ BAN", name: "Anh Phạm Ngọc Hùng", sub: "Phó Ban Chỉ Đạo F30N", phone: formatPhone("0913057969") },
        { role: "PHÓ BAN", name: "Anh Lê Khắc Bình", sub: "Phó Ban Chỉ Đạo F30N", phone: formatPhone("0903432001") },
        { role: "PHÓ BAN", name: "Chị Ninh Thị Tố Uyên", sub: "Phó Ban Chỉ Đạo F30N", phone: formatPhone("0989006042") }
    ],
    members: [
        { name: "Chị Nguyễn Thị Mỹ Hồng", tag: "Mảng Marketing, PR", tagColor: "bg-[#00979C] text-white", badgeColor: "bg-[#E0F2F1] text-[#00686B]", desc: "Phụ trách truyền thông, nhận diện thương hiệu và quan hệ báo chí F30N.", shortTag: "Mktg, PR", phone: formatPhone("0332714417") },
        { name: "Anh Nguyễn Duy Hiển", tag: "Mảng Marketing, PR", tagColor: "bg-[#00979C] text-white", badgeColor: "bg-[#E0F2F1] text-[#00686B]", desc: "Phụ trách truyền thông số và ấn phẩm sự kiện F30N.", shortTag: "Mktg, PR", phone: formatPhone("0972973999") },
        { name: "Chị Nguyễn Thị Minh Nguyệt", tag: "Kỷ yếu, PR nội bộ", tagColor: "bg-[#9A6B16] text-white", badgeColor: "bg-[#FEF3C7] text-[#92400E]", desc: "Phụ trách biên tập Kỷ yếu 30 năm FAST và truyền thông nội bộ 3 miền.", shortTag: "Kỷ yếu, PR nội bộ", phone: formatPhone("0912000114") },
        { name: "Anh Nguyễn Thành Đồng", tag: "Kỷ yếu, Nghỉ mát, Văn thể", tagColor: "bg-[#FF6B35] text-white", badgeColor: "bg-[#FFEDD5] text-[#C2410C]", desc: "Phụ trách nội dung kỷ yếu, điều phối hậu cần nghỉ mát và các giải văn thể.", shortTag: "Kỷ yếu, Nghỉ mát, Văn thể", phone: formatPhone("0903400131") },
        { name: "Anh Hoàng Minh Quang", tag: "Kỷ yếu, Nghỉ mát, Văn thể", tagColor: "bg-[#FF6B35] text-white", badgeColor: "bg-[#FFEDD5] text-[#C2410C]", desc: "Phụ trách tư liệu kỷ yếu, hành trình nghỉ mát 3 miền và hội thao – văn nghệ.", shortTag: "Kỷ yếu, Nghỉ mát, Văn thể", phone: formatPhone("0903664886") },
        { name: "Anh Bùi Quang Thành", tag: "Kỷ yếu, Nghỉ mát, Văn thể", tagColor: "bg-[#FF6B35] text-white", badgeColor: "bg-[#FFEDD5] text-[#C2410C]", desc: "Phụ trách nội dung kỷ yếu, tổ chức nghỉ mát và phong trào văn thể.", shortTag: "Kỷ yếu, Nghỉ mát, Văn thể", phone: formatPhone("0913391403") }
    ]
};

function renderBCD() {
    const leaderEl = document.getElementById("bcd-leader-card");
    if (leaderEl) {
        const l = bcdData.leader;
        leaderEl.innerHTML = `
            <div class="bg-gradient-to-br from-[#00686B] via-[#00898E] to-[#00979C] text-white rounded-2xl p-6 shadow-md border border-[#E5C158]/50 space-y-4">
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-[#E5C158]/60 text-[#FDE047] text-[11px] font-bold tracking-wider uppercase">${l.badge}</span>
                <div>
                    <h3 class="text-2xl md:text-3xl font-extrabold tracking-tight">${l.name}</h3>
                    <p class="text-teal-50 text-sm mt-1.5 leading-relaxed">${l.desc}</p>
                </div>
                <div class="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-2">
                    <a href="tel:${l.phone.raw}" class="text-sm font-bold text-[#FDE047] hover:underline">${l.phone.formatted}</a>
                    <a href="https://zalo.me/${l.phone.raw}" target="_blank" rel="noopener noreferrer" class="px-3.5 py-1.5 rounded-full bg-[#0068FF] text-white text-xs font-bold">Zalo</a>
                </div>
            </div>
        `;
    }

    const depEl = document.getElementById("bcd-deputies-grid");
    if (depEl) {
        depEl.innerHTML = bcdData.deputies.map(d => `
            <div class="bg-white rounded-2xl p-4 border border-[#E2E8F0] shadow-xs flex flex-col justify-between space-y-3">
                <div>
                    <span class="inline-block px-2.5 py-0.5 rounded-full bg-[#E0F2F1] text-[#00686B] text-[10px] font-extrabold uppercase">${d.role}</span>
                    <h4 class="font-extrabold text-[#1E293B] text-base mt-1">${d.name}</h4>
                    <p class="text-xs text-[#64748B]">${d.sub}</p>
                </div>
                <div class="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <a href="tel:${d.phone.raw}" class="text-xs font-bold text-[#00686B]">${d.phone.formatted}</a>
                    <a href="https://zalo.me/${d.phone.raw}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1 rounded-full bg-[#0068FF] text-white text-[11px] font-bold">Zalo</a>
                </div>
            </div>
        `).join("");
    }

    const memEl = document.getElementById("bcd-members-grid");
    if (memEl) {
        memEl.innerHTML = bcdData.members.map(m => `
            <div class="bg-white rounded-2xl p-6 border border-[#E2E8F0] shadow-xs flex flex-col justify-between space-y-4">
                <div class="space-y-3">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <span class="px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${m.badgeColor}">THÀNH VIÊN BCĐ</span>
                        <span class="px-3 py-1 rounded-full text-[11px] font-bold ${m.tagColor}">${m.tag}</span>
                    </div>
                    <h4 class="text-lg font-extrabold text-[#00686B]">${m.name}</h4>
                    <p class="text-sm text-[#475569] leading-relaxed">${m.desc}</p>
                </div>
                <div class="pt-3.5 border-t border-slate-100 flex items-center justify-between bg-[#F8FAFC] px-3 py-2 rounded-xl">
                    <span class="text-xs font-extrabold text-[#00686B]">${m.phone.formatted}</span>
                    <a href="https://zalo.me/${m.phone.raw}" target="_blank" rel="noopener noreferrer" class="px-3.5 py-1 rounded-full bg-[#0068FF] text-white text-xs font-bold">Zalo</a>
                </div>
            </div>
        `).join("");
    }
}

// ==================== 15. LUCKY DRAW (HIỂN THỊ THẺ CBNV + XÓA RIÊNG TỪNG KẾT QUẢ + AUTH) ====================
function setDrawGroup(groupKey, btnEl) {
    currentDrawGroup = groupKey || 'all';
    document.querySelectorAll('.draw-filter-btn').forEach(btn => {
        btn.classList.remove('bg-white', 'text-[#00686B]', 'shadow-sm');
        btn.classList.add('bg-white/15', 'text-white');
    });
    if (btnEl) {
        btnEl.classList.remove('bg-white/15', 'text-white');
        btnEl.classList.add('bg-white', 'text-[#00686B]', 'shadow-sm');
    }
}

function syncSelectedPrizePill() {
    const pillEl = document.getElementById('ld-selected-prize-pill');
    if (!pillEl) return;
    const drawn = prizeCounts[currentPrize] || 0;
    const max = prizeConfig[currentPrize]?.max || 0;
    pillEl.textContent = `${currentPrize} (${drawn}/${max})`;
}

function selectPrizeCard(prizeName) {
    if (isDrawing) return;
    currentPrize = prizeName;
    document.querySelectorAll('.prize-card').forEach(card => {
        card.classList.remove('ring-4', 'ring-[#FDE047]', 'scale-[1.03]', 'shadow-2xl', 'border-white');
        card.classList.add('border-white/15');
    });
    const activeCard = document.getElementById(`prize-card-${prizeName}`);
    if (activeCard) {
        activeCard.classList.remove('border-white/15');
        activeCard.classList.add('ring-4', 'ring-[#FDE047]', 'scale-[1.03]', 'shadow-2xl', 'border-white');
    }
    syncSelectedPrizePill();
}

function renderLuckyDrawCardInSlot(person, prizeName, slotText, isWinner = false) {
    const slot = document.getElementById('draw-winner-card-slot');
    if (!slot) return;
    slot.innerHTML = buildLuckyDrawCardHtml(person, prizeName, slotText, isWinner);
    if (delegateHasRemoteAvatar(person)) loadAvatarByKey(getDelegateAvatarKey(person));
}

function startLuckyDraw() {
    if (isDrawing) return;
    if (!requireAdminAuth('quay số Lucky Draw')) return;

    const currentDrawn = prizeCounts[currentPrize] || 0;
    const maxAllowed = prizeConfig[currentPrize].max;

    if (currentDrawn >= maxAllowed) {
        alert(`${currentPrize} đã quay đủ số lượng (${maxAllowed}/${maxAllowed} suất)!`);
        return;
    }

    const eligibleList = allDelegatesData.filter(item => {
        if (winningHistory.some(w => w.code === item.code)) return false;
        const branch = getMemberBranch(item);
        if (currentDrawGroup === 'all') return true;
        if (currentDrawGroup === 'fhn') return branch === 'FHN';
        if (currentDrawGroup === 'fdn') return branch === 'FDN';
        if (currentDrawGroup === 'fsg') return branch === 'FSG';
        if (currentDrawGroup === 'khach') return (item.group || '').toLowerCase().includes('khách') || (item.group || '').toLowerCase().includes('đối tác');
        return true;
    });

    if (eligibleList.length === 0) {
        alert("Không còn đại biểu hợp lệ chưa trúng giải trong nhóm này!");
        return;
    }

    isDrawing = true;
    const btnStart = document.getElementById('btn-start-draw');
    if (btnStart) btnStart.disabled = true;

    let counter = 0;
    const nextSlotNumber = currentDrawn + 1;

    const interval = setInterval(() => {
        const rand = eligibleList[Math.floor(Math.random() * eligibleList.length)];
        renderLuckyDrawCardInSlot(
            rand,
            currentPrize,
            `Suất ${nextSlotNumber}/${maxAllowed}`,
            false
        );
        counter++;
        if (counter > 25) {
            clearInterval(interval);
            const winner = eligibleList[Math.floor(Math.random() * eligibleList.length)];
            const slotNum = currentDrawn + 1;

            const wonRecord = {
                code: winner.code || '',
                name: winner.name || '',
                group: winner.group || '',
                company: winner.company || '',
                role: winner.role || '',
                branch: getMemberBranch(winner),
                delegateKey: winner.firebaseKey || winner.id || '',
                hasAvatar: Boolean(winner.hasAvatar || isSafeAvatarDataUrl(winner.avatar)),
                prizeWon: currentPrize,
                slotNumber: slotNum,
                quota: maxAllowed,
                drawnBy: auth.currentUser?.email || '',
                drawnAt: firebase.database.ServerValue.TIMESTAMP
            };

            db.ref('luckyDrawWinners').push(wonRecord)
                .then(() => {
                    renderLuckyDrawCardInSlot(
                        winner,
                        currentPrize,
                        `Suất ${slotNum}/${maxAllowed}`,
                        true
                    );
                    showToast(`Chúc mừng ${winner.name} trúng ${currentPrize}!`);
                })
                .catch((err) => {
                    console.error("Lỗi lưu kết quả Lucky Draw:", err);
                    prizeCounts[currentPrize] = slotNum;
                    winningHistory.unshift({ ...winner, prizeWon: currentPrize, slotNumber: slotNum, quota: maxAllowed });
                    renderLuckyDrawCardInSlot(winner, currentPrize, `Suất ${slotNum}/${maxAllowed}`, true);
                    updatePrizeCardsUI();
                    updateWinnerHistoryUI();
                })
                .finally(() => {
                    isDrawing = false;
                    if (btnStart) btnStart.disabled = false;
                });
        }
    }, 85);
}

async function deleteLuckyDrawWinner(identifier) {
    if (isDrawing) return;
    if (!requireAdminAuth('xóa kết quả quay thưởng')) return;

    const target = winningHistory.find(
        w => (w.firebaseKey && w.firebaseKey === identifier) ||
             (w.id && w.id === identifier) ||
             (w.code && w.code === identifier)
    );
    if (!target) {
        showToast("Không tìm thấy kết quả trúng giải cần xóa.");
        return;
    }

    const ok = confirm(
        `Xóa riêng kết quả trúng ${target.prizeWon || 'giải thưởng'} của "${target.name || target.code}"? (Danh sách đại biểu vẫn được giữ nguyên)`
    );
    if (!ok) return;

    try {
        if (target.firebaseKey) {
            await db.ref('luckyDrawWinners/' + target.firebaseKey).remove();
        } else {
            winningHistory = winningHistory.filter(w => w !== target);
            const counts = {
                'Giải Bảy': 0, 'Giải Sáu': 0, 'Giải Năm': 0,
                'Giải Tư': 0, 'Giải Ba': 0, 'Giải Nhì': 0, 'Giải Nhất': 0
            };
            winningHistory.forEach(w => {
                if (w.prizeWon && Object.prototype.hasOwnProperty.call(counts, w.prizeWon)) {
                    counts[w.prizeWon]++;
                }
            });
            prizeCounts = counts;
            updatePrizeCardsUI();
            updateWinnerHistoryUI();
        }
        showToast(`Đã xóa kết quả của ${target.name || target.code} (${target.prizeWon || ''}).`);
    } catch (err) {
        console.error("Lỗi xóa kết quả quay thưởng:", err);
        alert("Không thể xóa kết quả này. Vui lòng kiểm tra quyền BTC và Firebase Rules.");
    }
}

function updatePrizeCardsUI() {
    let total = 0;
    Object.keys(prizeConfig).forEach(prize => {
        const count = prizeCounts[prize] || 0;
        total += count;
        const card = document.getElementById(`prize-card-${prize}`);
        if (card) {
            const span = card.querySelector('.drawn-count');
            if (span) span.textContent = count;
        }
    });
    const totalEl = document.getElementById('total-drawn-counter');
    if (totalEl) totalEl.textContent = `Đã trao: ${total} / 28 giải`;
    syncSelectedPrizePill();
}

function updateWinnerHistoryUI() {
    let total = 0;
    Object.keys(prizeConfig).forEach(prizeName => {
        const winners = winningHistory.filter(w => w.prizeWon === prizeName);
        total += winners.length;
        const card = document.getElementById(`history-card-${prizeName}`);
        if (!card) return;
        const badge = card.querySelector('.slot-badge');
        const listEl = card.querySelector('.winners-list-container');
        if (badge) badge.textContent = `${winners.length}/${prizeConfig[prizeName].max} suất`;
        if (listEl) {
            listEl.innerHTML = winners.length === 0
                ? `<div class="text-xs text-teal-100/70 italic text-center py-4">Chưa có người trúng</div>`
                : winners.map(w => {
                    const keyOrCode = escapeHTML(w.firebaseKey || w.id || w.code || '');
                    const removeBtn = isAdminLoggedIn
                        ? `<button type="button" onclick="event.stopPropagation(); deleteLuckyDrawWinner('${keyOrCode}')" title="Xóa riêng kết quả này" class="px-2 py-1 rounded-lg bg-white/10 hover:bg-rose-600 text-white/80 hover:text-white text-xs font-bold shrink-0 transition">✕</button>`
                        : '';
                    return `
                        <div onclick="openDelegateCardModal('${escapeHTML(w.code || w.id || '')}')" class="cursor-pointer p-2.5 rounded-2xl bg-[#00282A]/75 hover:bg-[#00282A] border border-[#FDE047]/35 flex items-center justify-between gap-2 text-xs transition">
                            <div class="flex items-center gap-2.5 min-w-0 flex-1">
                                <img src="${getDelegateAvatarSrc(w)}" ${getAvatarImgAttrs(w)} alt="${escapeHTML(w.name)}" class="w-9 h-9 rounded-xl object-cover border border-[#FDE047]/60 bg-white shrink-0">
                                <div class="min-w-0 flex-1">
                                    <div class="font-bold text-white truncate">${escapeHTML(w.name)}</div>
                                    <div class="font-mono text-[11px] text-[#FDE047] truncate">${escapeHTML(w.code || '—')} · ${escapeHTML(getMemberBranch(w))}</div>
                                </div>
                            </div>
                            ${removeBtn}
                        </div>
                    `;
                }).join('');
        }
    });
    const overall = document.getElementById('overall-winner-count');
    if (overall) overall.textContent = `Tổng đã trao: ${total} / 28 giải`;
    hydrateLazyAvatars();
}

function resetLuckyDraw() {
    if (isDrawing) return;
    if (!requireAdminAuth('làm mới khung quay')) return;

    const slot = document.getElementById('draw-winner-card-slot');
    if (slot) {
        slot.innerHTML = `
            <div class="rounded-[32px] bg-[#002426]/85 border-2 border-[#FDE047]/45 px-6 py-14 sm:px-12 sm:py-20 lg:py-24 text-center space-y-4 shadow-[inset_0_0_60px_rgba(0,0,0,0.45)]">
                <span class="inline-block px-4 py-1.5 rounded-full bg-[#FDE047]/15 border border-[#FDE047]/50 text-[#FDE047] text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em]">
                    SÂN KHẤU QUAY SỐ MAY MẮN
                </span>
                <div id="draw-display-code" class="font-mono text-5xl sm:text-7xl lg:text-[88px] font-black text-[#FDE047] tracking-[0.14em] leading-none drop-shadow-[0_6px_24px_rgba(253,224,71,0.3)] py-2">
                    FAST30-XXXX
                </div>
                <h3 id="draw-winner-name" class="font-display text-2xl sm:text-4xl lg:text-5xl font-extrabold text-white">Sẵn sàng quay số</h3>
                <p id="draw-winner-company" class="text-sm sm:text-base lg:text-lg text-teal-100/85">Chọn hạng giải phía trên rồi bấm "Bắt đầu quay số"</p>
            </div>
        `;
    }
}

// ==================== 16. TIỆN ÍCH CHUNG, XUẤT CSV & DỮ LIỆU MẪU ====================
let toastTimeout;
function showToast(msg) {
    const box = document.getElementById('toast-box');
    const textEl = document.getElementById('toast-message');
    if (!box || !textEl) return;
    textEl.textContent = msg;
    box.classList.remove('translate-y-20', 'opacity-0');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        box.classList.add('translate-y-20', 'opacity-0');
    }, 3000);
}

function copyTextFallback(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
        return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
}

function escapeHTML(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

document.addEventListener("DOMContentLoaded", () => {
    renderBCD();
    renderHonorView();
    renderStoriesList();
    startHonorShowcaseRotation();
    selectPrizeCard('Giải Bảy');
    populateDepartmentDropdownForForm('p-reg', '');
    if (typeof lucide !== 'undefined') lucide.createIcons();
});

function normalizeSearchText(str) {
    return String(str || '')
        .normalize('NFC')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, ' ')
        .trim();
}

function matchesSearch(targetText, rawQuery) {
    const qRaw = String(rawQuery || '').normalize('NFC').toLowerCase().trim();
    if (!qRaw) return true;

    const tRaw = String(targetText || '').normalize('NFC').toLowerCase();
    if (tRaw.includes(qRaw)) return true;

    const qNorm = normalizeSearchText(qRaw);
    const tNorm = normalizeSearchText(tRaw);
    if (!qNorm) return true;
    if (tNorm.includes(qNorm)) return true;

    const qBusNum = qNorm.replace(/\b0+(\d+)\b/g, '$1');
    const tBusNum = tNorm.replace(/\b0+(\d+)\b/g, '$1');
    return tBusNum.includes(qBusNum);
}

function escapeCsvCell(val) {
    const str = String(val ?? '').replace(/\r?\n/g, ' ').trim();
    if (/[",\n;]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

function downloadCsvFile(filename, headers, rows) {
    const lines = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map(r => r.map(escapeCsvCell).join(','))
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
        type: 'text/csv;charset=utf-8;'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function getFilteredDelegatesList() {
    const khachList = allDelegatesData.filter(item =>
        item.group && (item.group.toLowerCase().includes('khách') || item.group.toLowerCase().includes('đối tác'))
    );
    const fhnList = allDelegatesData.filter(item => getMemberBranch(item) === 'FHN');
    const fdnList = allDelegatesData.filter(item => getMemberBranch(item) === 'FDN');
    const fsgList = allDelegatesData.filter(item => getMemberBranch(item) === 'FSG');

    let list = allDelegatesData;
    if (currentFilter === 'khach') list = khachList;
    if (currentFilter === 'fhn') list = fhnList;
    if (currentFilter === 'fdn') list = fdnList;
    if (currentFilter === 'fsg') list = fsgList;

    if (onlyWithRelatives) {
        list = list.filter(item => getRelativesCount(item) > 0);
    }

    if (currentDepartmentFilter !== 'ALL') {
        list = list.filter(item => String(item.role || item.department || '').trim() === currentDepartmentFilter);
    }

    if (currentTravelFilter !== 'ALL') {
        list = list.filter(item => normalizeTravelMethod(item.travel) === currentTravelFilter);
    }

    if (currentBusFilter !== 'ALL') {
        list = list.filter(item => normalizeBusLabel(item.bus) === currentBusFilter);
    }

    if (currentSearchQuery) {
        list = list.filter(item => {
            const relNames = getRelativesArray(item).map(r => r.name || '').join(' ');
            const searchable = [
                item.name,
                item.code,
                item.bus,
                item.travel,
                item.phone,
                item.company,
                item.group,
                item.role,
                relNames
            ].join(' ');
            return matchesSearch(searchable, currentSearchQuery);
        });
    }
    return list;
}

function exportDelegatesCSV() {
    if (!requireAdminAuth('kết xuất danh sách')) return;
    const list = getFilteredDelegatesList();
    if (!list.length) {
        showToast("Không có dữ liệu đại biểu để kết xuất.");
        return;
    }

    const headers = [
        "Số xe",
        "Mã",
        "Họ và tên",
        "Chi nhánh",
        "Đơn vị / Nhóm",
        "Phòng ban / Bộ phận",
        "Số điện thoại",
        "Email",
        "Di chuyển tới Quảng Bình",
        "Hoạt động tham gia",
        "Môn thể thao",
        "Tổng ghế (gồm người thân)",
        "Số người thân đi kèm",
        "Danh sách người thân"
    ];

    const rows = list.map(item => {
        const rels = getRelativesArray(item);
        const relText = rels
            .map(r => `${r.name || ''} (${[r.relation, r.type, r.dob ? 'NS: ' + formatDobDisplay(r.dob) : ''].filter(Boolean).join(' - ')})`)
            .join('; ');
        return [
            normalizeBusLabel(item.bus),
            item.code || '',
            item.name || '',
            getMemberBranch(item),
            item.group || item.company || '',
            item.role || '',
            getDelegatePrivateData(item).phone || '',
            getDelegatePrivateData(item).email || '',
            normalizeTravelMethod(item.travel),
            item.activity || '',
            Array.isArray(item.sports) ? item.sports.join(', ') : '',
            1 + rels.length,
            rels.length,
            relText
        ];
    });

    const dateTag = new Date().toISOString().slice(0, 10);
    const filterTags = [currentFilter];
    if (onlyWithRelatives) filterTags.push('co-nguoi-than');
    if (currentDepartmentFilter !== 'ALL') filterTags.push(normalizeSearchText(currentDepartmentFilter).replace(/\s+/g, '-'));
    if (currentTravelFilter !== 'ALL') filterTags.push(normalizeSearchText(currentTravelFilter).replace(/\s+/g, '-'));
    if (currentBusFilter !== 'ALL') filterTags.push(normalizeSearchText(currentBusFilter).replace(/\s+/g, '-'));
    downloadCsvFile(`FAST30-Danh-Sach-${filterTags.join('-')}-${dateTag}.csv`, headers, rows);
    showToast(`Đã kết xuất ${list.length} đại biểu (tổng ${list.reduce((s, i) => s + getDelegateSeatCount(i), 0)} người) ra file CSV!`);
}

function exportRelativesCSV() {
    if (!requireAdminAuth('kết xuất danh sách người thân')) return;
    const baseList = getFilteredDelegatesList();
    const rows = [];

    baseList.forEach(item => {
        const rels = getRelativesArray(item);
        rels.forEach(r => {
            rows.push([
                normalizeBusLabel(item.bus),
                item.code || '',
                item.name || '',
                getMemberBranch(item),
                item.role || item.company || '',
                getDelegatePrivateData(item).phone || '',
                r.name || '',
                r.relation || '',
                r.type || '',
                r.dob ? formatDobDisplay(r.dob) : '',
                normalizeTravelMethod(item.travel),
                item.activity || ''
            ]);
        });
    });

    if (!rows.length) {
        showToast("Không có người thân đi kèm nào trong bộ lọc hiện tại.");
        return;
    }

    const headers = [
        "Số xe",
        "Mã CBNV",
        "Họ tên CBNV",
        "Chi nhánh",
        "Phòng ban / Đơn vị",
        "SĐT CBNV",
        "Họ tên người thân",
        "Mối quan hệ",
        "Đối tượng",
        "Ngày sinh (Trẻ em)",
        "Di chuyển tới Quảng Bình",
        "Hoạt động tham gia"
    ];

    const dateTag = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`FAST30-Danh-Sach-Nguoi-Than-${dateTag}.csv`, headers, rows);
    showToast(`Đã kết xuất ${rows.length} người thân ra file CSV!`);
}

function getFilteredSportList() {
    let list = allDelegatesData.filter(d => Array.isArray(d.sports) && d.sports.includes(currentSportTab));
    if (currentSportBranch !== 'ALL') {
        list = list.filter(d => getMemberBranch(d) === currentSportBranch);
    }
    if (currentSportSearch) {
        list = list.filter(d => {
            const searchable = [
                d.name,
                d.code,
                getMemberBranch(d),
                d.group,
                d.role,
                d.company
            ].join(' ');
            return matchesSearch(searchable, currentSportSearch);
        });
    }
    return list;
}

function exportCurrentSportCSV() {
    if (!requireAdminAuth('kết xuất danh sách thể thao')) return;
    const list = getFilteredSportList();
    if (!list.length) {
        showToast(`Không có FASTer nào ở môn ${currentSportTab} để kết xuất.`);
        return;
    }

    const headers = [
        "Môn thi đấu",
        "Mã",
        "Họ và tên",
        "Chi nhánh",
        "Đơn vị / Nhóm",
        "Phòng ban",
        "Số điện thoại",
        "Tất cả môn đã đăng ký"
    ];

    const rows = list.map(item => [
        currentSportTab,
        item.code || '',
        item.name || '',
        getMemberBranch(item),
        item.group || item.company || '',
        item.role || '',
        getDelegatePrivateData(item).phone || '',
        Array.isArray(item.sports) ? item.sports.join(', ') : ''
    ]);

    const slugSport = normalizeSearchText(currentSportTab).replace(/\s+/g, '-');
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`FAST30-The-Thao-${slugSport}-${currentSportBranch}-${dateTag}.csv`, headers, rows);
    showToast(`Đã kết xuất ${list.length} VĐV môn ${currentSportTab}!`);
}

async function generateMockDelegates(totalCount = 215) {
    if (!ENABLE_DEV_TOOLS) { alert('Tính năng tạo dữ liệu mẫu đã khóa ở chế độ chạy thật.'); return; }
    if (!requireAdminAuth(`tạo ${totalCount} CBNV mẫu`)) return;

    const ok = confirm(
        `Bạn có chắc muốn tạo tự động ${totalCount} CBNV mẫu cho 3 miền (FHN, FDN, FSG) theo cây phòng ban và đề xuất xe 45 chỗ lên Firebase không?`
    );
    if (!ok) return;

    const btn = document.getElementById('btn-gen-mock-delegates');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Đang tạo ${totalCount} CBNV...</span>`;
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    try {
        const lastNames = [
            'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ',
            'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Trịnh', 'Đào'
        ];
        const middleNames = [
            'Văn', 'Thị', 'Minh', 'Hoàng', 'Thanh', 'Quốc', 'Anh', 'Đức', 'Ngọc',
            'Thu', 'Hữu', 'Gia', 'Bảo', 'Phương', 'Khánh', 'Tuấn', 'Hải', 'Kim'
        ];
        const firstNames = [
            'An', 'Bình', 'Châu', 'Cường', 'Dũng', 'Duy', 'Giang', 'Hà', 'Hải',
            'Hằng', 'Hiếu', 'Hoa', 'Hùng', 'Huy', 'Hương', 'Khang', 'Khánh', 'Khoa',
            'Lan', 'Linh', 'Long', 'Mai', 'Minh', 'My', 'Nam', 'Nga', 'Ngân', 'Nghĩa',
            'Nguyên', 'Nhung', 'Phong', 'Phúc', 'Phương', 'Quân', 'Quang', 'Quỳnh',
            'Sơn', 'Tâm', 'Tân', 'Thảo', 'Thắng', 'Thành', 'Thịnh', 'Thu', 'Thủy',
            'Trang', 'Trung', 'Tú', 'Tuấn', 'Tùng', 'Uyên', 'Vân', 'Việt', 'Vinh', 'Yến'
        ];

        const branches = [
            { code: 'FHN', group: 'CBNV FAST Hà Nội (FHN)', weight: 0.45 },
            { code: 'FSG', group: 'CBNV FAST TP.HCM (FSG)', weight: 0.35 },
            { code: 'FDN', group: 'CBNV FAST Đà Nẵng (FDN)', weight: 0.20 }
        ];

        const travels = [
            'Máy bay',
            'Tàu hỏa',
            'Tự túc'
        ];

        const activities = [
            'Tham dự trọn gói',
            'Gala Dinner & Hội thao 30 Năm',
            'Gala Dinner & Team Building Bãi Biển'
        ];

        const sportsPool = ['Pickleball', 'Bóng đá', 'Cầu lông'];
        const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];
        const pickBranch = () => {
            const r = Math.random();
            if (r < branches[0].weight) return branches[0];
            if (r < branches[0].weight + branches[1].weight) return branches[1];
            return branches[2];
        };

        // Ghép mối quan hệ đúng với nhóm tuổi hợp lý (không sinh Bố/Mẹ có tuổi 2-12)
        const pickValidRelationAndAge = () => {
            const roll = Math.random();
            if (roll < 0.38) {
                return {
                    relation: 'Vợ/Chồng',
                    type: 'Người lớn (Từ 12 tuổi)',
                    dob: null
                };
            }
            if (roll < 0.56) {
                return {
                    relation: 'Bố/Mẹ',
                    type: Math.random() < 0.75 ? 'Người cao tuổi (Từ 60 tuổi)' : 'Người lớn (Từ 12 tuổi)',
                    dob: null
                };
            }
            const childRoll = Math.random();
            if (childRoll < 0.55) {
                const yr = 2015 + Math.floor(Math.random() * 10);
                const mo = String(1 + Math.floor(Math.random() * 12)).padStart(2, '0');
                const dy = String(1 + Math.floor(Math.random() * 28)).padStart(2, '0');
                return {
                    relation: 'Con cái',
                    type: 'Trẻ em (2 - 12 tuổi)',
                    dob: `${yr}-${mo}-${dy}`
                };
            }
            if (childRoll < 0.80) {
                const yr = 2025 + Math.floor(Math.random() * 2);
                const mo = String(1 + Math.floor(Math.random() * 12)).padStart(2, '0');
                const dy = String(1 + Math.floor(Math.random() * 28)).padStart(2, '0');
                return {
                    relation: 'Con cái',
                    type: 'Trẻ em (Dưới 2 tuổi)',
                    dob: `${yr}-${mo}-${dy}`
                };
            }
            return {
                relation: 'Con cái',
                type: 'Người lớn (Từ 12 tuổi)',
                dob: null
            };
        };

        const usedCodes = new Set(
            allDelegatesData.map(d => String(d.code || '').toUpperCase())
        );

        const generateUniqueCode = () => {
            let code = '';
            let guard = 0;
            do {
                code = `FAST30-${Math.floor(1000 + Math.random() * 9000)}`;
                guard++;
            } while (usedCodes.has(code) && guard < 20000);
            usedCodes.add(code);
            return code;
        };

        const generatedRecords = [];
        const baseTime = Date.now();

        for (let i = 0; i < totalCount; i++) {
            const branchObj = pickBranch();
            const deptList = (BRANCH_DEPARTMENTS[branchObj.code] || ['Khác']).filter(d => d !== 'Khác');
            const fullName = normalizePersonName(`${pickRandom(lastNames)} ${pickRandom(middleNames)} ${pickRandom(firstNames)}`);
            const code = generateUniqueCode();
            const phone = `09${Math.floor(10000000 + Math.random() * 89999999)}`;
            const slugEmail = normalizeSearchText(fullName).replace(/\s+/g, '.') + `.${i + 1}@fast.com.vn`;

            const shuffledSports = [...sportsPool].sort(() => Math.random() - 0.5);
            const sportCount = Math.random() < 0.35 ? 0 : (Math.random() < 0.7 ? 1 : 2);
            const chosenSports = shuffledSports.slice(0, sportCount);

            let relatives = null;
            if (Math.random() < 0.22) {
                const relCount = Math.random() < 0.65 ? 1 : 2;
                relatives = [];
                for (let r = 0; r < relCount; r++) {
                    const pickedRel = pickValidRelationAndAge();
                    relatives.push({
                        name: normalizePersonName(`${pickRandom(lastNames)} ${pickRandom(middleNames)} ${pickRandom(firstNames)}`),
                        relation: pickedRel.relation,
                        type: pickedRel.type,
                        dob: pickedRel.dob
                    });
                }
            }

            const newKey = db.ref('delegates').push().key;
            generatedRecords.push({
                firebaseKey: newKey,
                id: newKey,
                code,
                name: fullName,
                company: branchObj.group,
                group: branchObj.group,
                branch: branchObj.code,
                role: pickRandom(deptList),
                phone,
                email: slugEmail,
                travel: pickRandom(travels),
                activity: pickRandom(activities),
                avatar: null,
                sports: chosenSports,
                relatives,
                isMockData: true,
                createdAt: baseTime - i * 1000
            });
        }

        const { assignments } = computeAutoBusPlan([...allDelegatesData, ...generatedRecords]);
        const updates = {};

        allDelegatesData.forEach(existing => {
            const key = existing.firebaseKey || existing.id;
            const assigned = assignments.get(key);
            if (key && assigned && existing.bus !== assigned.busLabel) {
                updates[`${key}/bus`] = assigned.busLabel;
            }
        });

        generatedRecords.forEach(rec => {
            const assigned = assignments.get(rec.firebaseKey);
            const { firebaseKey, id, ...payload } = rec;
            payload.bus = assigned ? assigned.busLabel : null;
            updates[firebaseKey] = payload;
        });

        await db.ref('delegates').update(updates);
        showToast(`Đã tạo thành công ${totalCount} CBNV mẫu kèm đề xuất xe 45 chỗ!`);
    } catch (err) {
        console.error("Lỗi tạo dữ liệu mẫu:", err);
        alert("Không thể tạo dữ liệu mẫu. Vui lòng kiểm tra quyền đăng nhập BTC và Firebase Rules.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i data-lucide="wand-2" class="w-4 h-4"></i><span>Tạo ${totalCount} CBNV mẫu</span>`;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    }
}

async function clearAllDelegatesData() {
    if (!ENABLE_DEV_TOOLS) { alert('Tính năng xóa toàn bộ dữ liệu đã khóa ở chế độ chạy thật.'); return; }
    if (!requireAdminAuth('xóa toàn bộ dữ liệu')) return;

    const totalRecords = allDelegatesData.length;
    if (totalRecords === 0 && winningHistory.length === 0) {
        showToast("Danh sách hiện tại đang trống, không có dữ liệu để xóa.");
        return;
    }

    const confirmText = prompt(
        `CẢNH BÁO: Thao tác này sẽ XÓA TOÀN BỘ ${totalRecords} bản ghi đại biểu (và dữ liệu quay thưởng liên quan) trên Firebase và không thể hoàn tác.\n\nNhập chính xác chữ "XOA" để xác nhận:`
    );

    if (confirmText === null) return;
    if (confirmText.trim().toUpperCase() !== 'XOA') {
        alert('Chuỗi xác nhận không khớp. Đã hủy thao tác xóa.');
        return;
    }

    const btn = document.getElementById('btn-clear-all-delegates');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Đang xóa...</span>`;
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    try {
        await Promise.all([
            db.ref('delegates').remove(),
            db.ref('luckyDrawWinners').remove().catch(() => {})
        ]);

        currentDelegatePage = 1;
        currentSportPage = 1;
        showToast("Đã xóa toàn bộ dữ liệu đại biểu và kết quả quay thưởng!");
    } catch (err) {
        console.error("Lỗi xóa toàn bộ dữ liệu:", err);
        alert("Không thể xóa toàn bộ dữ liệu. Vui lòng kiểm tra quyền đăng nhập BTC và Firebase Rules.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i data-lucide="trash-2" class="w-4 h-4"></i><span>Xóa toàn bộ</span>`;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    }
}

function buildLuckyDrawCardHtml(person, prizeName, slotText, isWinner = false) {
    const avatarSrc = getDelegateAvatarSrc(person);
    const branch = getMemberBranch(person);
    const frameRing = isWinner
        ? 'border-[#FDE047] ring-4 ring-[#FDE047]/55 shadow-[0_28px_80px_rgba(0,40,42,0.65)]'
        : 'border-[#E5C158] shadow-[0_20px_55px_rgba(0,40,42,0.45)]';

    return `
        <div class="relative rounded-[32px] overflow-hidden border-2 ${frameRing} text-white text-left transition-all duration-200"
             style="background: radial-gradient(circle at 88% 12%, rgba(253, 224, 71, 0.26), transparent 44%), radial-gradient(circle at 12% 88%, rgba(255, 107, 53, 0.24), transparent 46%), linear-gradient(145deg, #003639 0%, #00686B 55%, #00898E 100%);">

            <div class="px-6 sm:px-10 py-4 bg-[#00282A]/85 border-b border-[#E5C158]/40 flex items-center justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                    ${buildFast30CardLogoHtml()}
                    <span class="text-xs sm:text-base font-extrabold uppercase tracking-wider sm:tracking-[0.14em] text-[#FDE047] truncate">
                        FAST 30 NĂM · 1997–2027
                    </span>
                </div>
                <span class="px-4 sm:px-6 py-1.5 sm:py-2 rounded-full bg-[#FF6B35] text-white font-mono text-base sm:text-2xl lg:text-3xl font-black tracking-wider shadow-lg whitespace-nowrap shrink-0">
                    ${escapeHTML(person.code || 'FAST30-XXXX')}
                </span>
            </div>

            <div class="p-6 sm:p-10 lg:p-12 space-y-6">
                <div class="px-5 py-3.5 rounded-2xl bg-[#00282A]/80 border border-[#FDE047]/65 flex items-center justify-between gap-3 text-sm sm:text-xl lg:text-2xl">
                    <span class="font-display font-extrabold uppercase tracking-wider text-[#FDE047]">
                        ${isWinner ? `🏆 CHÚC MỪNG TRÚNG ${escapeHTML(prizeName)}` : `🎰 ĐANG QUAY ${escapeHTML(prizeName)}`}
                    </span>
                    <span class="font-mono font-extrabold text-amber-200 shrink-0">
                        ${escapeHTML(slotText)}
                    </span>
                </div>

                <div class="flex flex-col md:flex-row items-center gap-6 sm:gap-10">
                    <div class="relative shrink-0">
                        <div class="w-40 h-40 sm:w-52 sm:h-52 lg:w-60 lg:h-60 rounded-[32px] p-2 bg-gradient-to-br from-[#FDE047] via-amber-300 to-[#FF6B35] shadow-2xl">
                            <img src="${avatarSrc}" ${getAvatarImgAttrs(person)} alt="${escapeHTML(person.name || 'CBNV')}" class="w-full h-full object-cover rounded-[24px] bg-white">
                        </div>
                    </div>

                    <div class="min-w-0 flex-1 w-full text-center md:text-left space-y-2.5 sm:space-y-3">
                        <span class="inline-block px-4 py-1.5 rounded-xl bg-white/15 border border-[#FDE047]/50 text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#FDE047]">
                            CHI NHÁNH ${escapeHTML(branch)}
                        </span>
                        <h4 class="font-display font-extrabold text-3xl sm:text-5xl lg:text-6xl text-white leading-tight break-words drop-shadow-[0_4px_16px_rgba(0,0,0,0.4)]">
                            ${escapeHTML(person.name || '')}
                        </h4>
                        <p class="text-base sm:text-xl lg:text-2xl text-teal-100 font-semibold">
                            ${escapeHTML(person.role || person.group || 'CBNV FAST')}
                        </p>
                        <p class="text-xs sm:text-base text-amber-200/95 font-medium">
                            FLC Quảng Bình · 09–12/07/2027
                        </p>
                    </div>
                </div>

                <div class="pt-4 border-t border-white/15 text-center text-sm sm:text-base text-amber-100/95 italic">
                    “Am hiểu nghiệp vụ, Tận tâm đồng hành”
                </div>
            </div>
        </div>
    `;
}

function buildFast30CardLogoHtml() {
    const uid = Math.random().toString(36).slice(2, 7);
    return `
        <div class="px-2 py-1 rounded-xl bg-white border border-[#D4AF37] shadow-sm inline-flex items-center justify-center shrink-0">
            <svg viewBox="0 0 320 225" class="h-8 sm:h-10 w-auto" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Logo FAST 30 Năm">
                <defs>
                    <linearGradient id="tealCardLogo-${uid}" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#00B5BC"/>
                        <stop offset="55%" stop-color="#00898E"/>
                        <stop offset="100%" stop-color="#005F63"/>
                    </linearGradient>
                    <linearGradient id="goldCardLogo-${uid}" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#F7E08B"/>
                        <stop offset="45%" stop-color="#D4AF37"/>
                        <stop offset="100%" stop-color="#A67C1E"/>
                    </linearGradient>
                </defs>
                <text x="28" y="32" font-family="Plus Jakarta Sans, sans-serif" font-weight="800" font-size="25" letter-spacing="4" fill="#00898E">FAST</text>
                <polygon points="54.5,19.5 57.5,25 51.5,25" fill="#E53E3E"/>
                <path d="M32,42 H126 L104,84 H114 C136,84 148,98 148,120 C148,148 126,166 90,166 C60,166 36,154 24,134 L48,118 C56,130 70,138 88,138 C106,138 118,129 118,116 C118,104 108,97 90,97 H72 L94,64 H32 Z" fill="url(#tealCardLogo-${uid})" stroke="#D4AF37" stroke-width="3.5" stroke-linejoin="round"/>
                <g transform="translate(216, 103)">
                    <ellipse cx="0" cy="0" rx="64" ry="62" fill="url(#tealCardLogo-${uid})" stroke="#D4AF37" stroke-width="3.5"/>
                    <ellipse cx="4" cy="2" rx="46" ry="45" fill="url(#goldCardLogo-${uid})"/>
                    <ellipse cx="-5" cy="0" rx="34" ry="35" fill="#FFFFFF"/>
                </g>
                <path d="M44,183 C112,163 202,155 292,158 C296,158 297,163 292,164 C206,169 118,179 50,195 C42,197 38,185 44,183 Z" fill="#00979C" stroke="#D4AF37" stroke-width="2.2"/>
                <text x="288" y="185" text-anchor="end" font-family="Plus Jakarta Sans, sans-serif" font-weight="800" font-size="18" letter-spacing="1" fill="#E53E3E">1997 - 2027</text>
                <text x="160" y="213" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-weight="800" font-size="13.2" letter-spacing="0.4" fill="#007A7E">AM HIỂU NGHIỆP VỤ, TẬN TÂM ĐỒNG HÀNH</text>
            </svg>
        </div>
    `;
}

// ==================== 17. VINH DANH THÂM NIÊN (6 Ô TRANG CHỦ TỰ ĐỔI 5S + SLIDE) ====================
const HONOR_SHOWCASE_META = {
    '5 năm':  { badge: 'THÂM NIÊN 5 NĂM',  title: 'Thâm Niên 5 Năm',  desc: 'Ghi nhận 5 năm nhiệt huyết đồng hành cùng đại gia đình FAST.', badgeBg: 'bg-fast-primary text-white', ring: 'from-[#00B5BC] to-[#00686B]' },
    '10 năm': { badge: 'THÂM NIÊN 10 NĂM', title: 'Thâm Niên 10 Năm', desc: 'Một thập kỷ gắn bó, trưởng thành và kiến tạo giá trị bền vững.', badgeBg: 'bg-fast-dark text-white', ring: 'from-[#00979C] to-[#004A4D]' },
    '15 năm': { badge: 'THÂM NIÊN 15 NĂM', title: 'Thâm Niên 15 Năm', desc: 'Mười lăm năm bền bỉ cống hiến và lan tỏa văn hóa tận tâm.', badgeBg: 'bg-sky-700 text-white', ring: 'from-sky-500 to-teal-700' },
    '20 năm': { badge: 'THÂM NIÊN 20 NĂM', title: 'Thâm Niên 20 Năm', desc: 'Hai thập kỷ vững vàng đặt nền móng cho sự phát triển của FAST.', badgeBg: 'bg-amber-600 text-white', ring: 'from-amber-400 to-orange-500' },
    '25 năm': { badge: 'THÂM NIÊN 25 NĂM', title: 'Thâm Niên 25 Năm', desc: 'Cột mốc bạc 25 năm kiên định, dẫn dắt qua nhiều thế hệ sản phẩm.', badgeBg: 'bg-fast-orange text-white', ring: 'from-[#FF6B35] to-[#D4AF37]' },
    '30 năm': { badge: 'THÂM NIÊN 30 NĂM', title: 'Thâm Niên 30 Năm', desc: 'Những người tiên phong đồng hành trọn vẹn 3 thập kỷ 1997 – 2027.', badgeBg: 'bg-[#D4AF37] text-[#00282A]', ring: 'from-[#FDE047] via-[#D4AF37] to-[#FF6B35]' }
};

let honorShowcaseIndices = {
    '5 năm': 0,
    '10 năm': 0,
    '15 năm': 0,
    '20 năm': 0,
    '25 năm': 0,
    '30 năm': 0
};
let honorShowcaseTimerId = null;

function syncHonorAdminControls() {
    const toolbar = document.getElementById('honor-admin-toolbar');
    const mapPanel = document.getElementById('honor-mapper-panel');
    const tablePanel = document.getElementById('honor-admin-table-panel');
    if (toolbar) {
        if (isAdminLoggedIn) toolbar.classList.remove('hidden');
        else toolbar.classList.add('hidden');
    }
    if (!isAdminLoggedIn) {
        if (mapPanel) mapPanel.classList.add('hidden');
        if (tablePanel) tablePanel.classList.add('hidden');
    }
}

function toggleHonorAdminTable() {
    if (!requireAdminAuth('xem bảng đối chiếu vinh danh')) return;
    const panel = document.getElementById('honor-admin-table-panel');
    const label = document.getElementById('honor-btc-table-label');
    if (!panel) return;
    panel.classList.toggle('hidden');
    const isOpen = !panel.classList.contains('hidden');
    if (label) label.textContent = isOpen ? 'Ẩn bảng đối chiếu (BTC)' : 'Xem bảng đối chiếu (BTC)';
    if (isOpen) renderHonorAdminTable();
}

function startHonorShowcaseRotation() {
    if (honorShowcaseTimerId) clearInterval(honorShowcaseTimerId);
    honorShowcaseTimerId = setInterval(() => {
        if (currentPageView !== 'home') return;
        if (document.hidden) return;
        HONOR_MILESTONES.forEach((m, i) => {
            const list = getHonorFilteredList(m, 'ALL', '');
            if (list.length > 1) {
                setTimeout(() => {
                    if (currentPageView !== 'home' || document.hidden) return;
                    honorShowcaseIndices[m] = (honorShowcaseIndices[m] + 1) % list.length;
                    smoothUpdateSingleHonorCard(m);
                }, i * 140);
            }
        });
    }, 5000);
}

function buildHonorCardContentHtml(milestone, activeIdx) {
    const meta = HONOR_SHOWCASE_META[milestone];
    const list = getHonorFilteredList(milestone, 'ALL', '');
    const total = list.length;
    const safeIdx = total > 0 ? Math.max(0, Math.min(activeIdx || 0, total - 1)) : 0;
    const activeEntry = total > 0 ? list[safeIdx] : null;

    let previewHtml = '';
    if (activeEntry) {
        if (activeEntry.attendingGala && activeEntry.matchedDelegate) {
            const avatarSrc = getDelegateAvatarSrc(activeEntry.matchedDelegate);
            const branch = activeEntry.branch && activeEntry.branch !== 'KHÁC' ? activeEntry.branch : '';
            previewHtml = `
                <img src="${avatarSrc}" ${getAvatarImgAttrs(activeEntry.matchedDelegate)} alt="${escapeHTML(activeEntry.name)}" class="w-full h-full object-cover">
                <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#00282A]/95 via-[#00282A]/65 to-transparent p-3.5 pt-10 text-white">
                    <div class="font-display font-extrabold text-sm sm:text-base leading-tight truncate">${escapeHTML(activeEntry.name)}</div>
                    <div class="text-[11px] text-amber-200 font-semibold truncate">${escapeHTML([activeEntry.role, branch].filter(Boolean).join(' · ') || 'FASTer')}</div>
                </div>
            `;
        } else {
            previewHtml = `
                <div class="w-full h-full flex flex-col items-center justify-center p-5 text-center text-white"
                     style="background: radial-gradient(circle at 85% 15%, rgba(253, 224, 71, 0.22), transparent 48%), linear-gradient(145deg, #003437 0%, #00585B 55%, #007276 100%);">
                    <span class="text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#FDE047] mb-1.5">THẺ VINH DANH</span>
                    <div class="font-display font-extrabold text-xl sm:text-2xl text-white leading-snug line-clamp-2">${escapeHTML(activeEntry.name)}</div>
                </div>
            `;
        }
    } else {
        previewHtml = `
            <div class="w-full h-full flex flex-col items-center justify-center p-5 text-center bg-gradient-to-br ${meta.ring} text-white">
                <div class="w-14 h-14 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center mb-2.5">
                    <svg viewBox="0 0 24 24" class="w-7 h-7 text-[#FDE047]" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>
                </div>
                <span class="font-display font-extrabold text-lg text-white">${escapeHTML(meta.title)}</span>
                <span class="text-[11px] text-white/85 mt-0.5">Đang cập nhật danh sách</span>
            </div>
        `;
    }

    const countChip = total > 0
        ? `<span class="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-lg bg-[#00282A]/85 border border-[#FDE047]/50 text-[#FDE047] text-[10px] font-extrabold backdrop-blur-sm">${safeIdx + 1} / ${total} FASTer</span>`
        : `<span class="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-lg bg-black/40 text-white/90 text-[10px] font-bold backdrop-blur-sm">0 FASTer</span>`;

    return `
        <div>
            <div class="h-52 rounded-2xl bg-fast-body border border-fast-border relative overflow-hidden mb-5">
                ${previewHtml}
                <span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-lg ${meta.badgeBg} text-[10px] font-extrabold shadow-xs">${meta.badge}</span>
                ${countChip}
            </div>
            <h3 class="font-display font-bold text-lg text-fast-dark mb-1">${meta.title}</h3>
            <p class="text-xs text-fast-textMuted leading-relaxed">${meta.desc}</p>
        </div>
        <div class="mt-4 pt-3 border-t border-fast-border flex items-center justify-between text-xs font-bold text-fast-primary group-hover:text-fast-orange transition-colors">
            <span>Trình chiếu vinh danh (${total})</span>
            <svg viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/></svg>
        </div>
    `;
}

function smoothUpdateSingleHonorCard(milestone) {
    const cardEl = document.getElementById(`honor-card-${milestone}`);
    if (!cardEl) return false;
    const list = getHonorFilteredList(milestone, 'ALL', '');
    if (list.length === 0) {
        honorShowcaseIndices[milestone] = 0;
    } else if (honorShowcaseIndices[milestone] >= list.length) {
        honorShowcaseIndices[milestone] = 0;
    }
    const activeIdx = honorShowcaseIndices[milestone] || 0;
    cardEl.setAttribute('onclick', `openHonorSlideModal('${escapeHTML(milestone)}', ${activeIdx})`);

    cardEl.style.transition = 'opacity 280ms ease, transform 280ms ease';
    cardEl.style.opacity = '0.25';
    cardEl.style.transform = 'scale(0.992)';

    setTimeout(() => {
        if (!document.getElementById(`honor-card-${milestone}`)) return;
        cardEl.innerHTML = buildHonorCardContentHtml(milestone, activeIdx);
        hydrateLazyAvatars(cardEl);
        requestAnimationFrame(() => {
            cardEl.style.opacity = '1';
            cardEl.style.transform = 'scale(1)';
        });
    }, 180);
    return true;
}

function renderHonorShowcaseCards() {
    const gridEl = document.getElementById('honor-showcase-grid');
    if (!gridEl) return;

    const existingCards = gridEl.querySelectorAll('[id^="honor-card-"]');
    if (existingCards.length === HONOR_MILESTONES.length) {
        HONOR_MILESTONES.forEach(milestone => {
            const list = getHonorFilteredList(milestone, 'ALL', '');
            if (list.length === 0) honorShowcaseIndices[milestone] = 0;
            else if (honorShowcaseIndices[milestone] >= list.length) honorShowcaseIndices[milestone] = 0;
            const activeIdx = honorShowcaseIndices[milestone] || 0;
            const cardEl = document.getElementById(`honor-card-${milestone}`);
            if (cardEl) {
                cardEl.setAttribute('onclick', `openHonorSlideModal('${escapeHTML(milestone)}', ${activeIdx})`);
                cardEl.innerHTML = buildHonorCardContentHtml(milestone, activeIdx);
            }
        });
        hydrateLazyAvatars(gridEl);
        return;
    }

    gridEl.innerHTML = HONOR_MILESTONES.map(milestone => {
        const list = getHonorFilteredList(milestone, 'ALL', '');
        if (list.length === 0) honorShowcaseIndices[milestone] = 0;
        else if (honorShowcaseIndices[milestone] >= list.length) honorShowcaseIndices[milestone] = 0;
        const activeIdx = honorShowcaseIndices[milestone] || 0;

        return `
            <div id="honor-card-${escapeHTML(milestone)}" onclick="openHonorSlideModal('${escapeHTML(milestone)}', ${activeIdx})" class="cursor-pointer bg-fast-card rounded-3xl p-6 border border-fast-border shadow-sm hover:border-fast-primary hover:shadow-md flex flex-col justify-between group transition-all duration-300" style="will-change: opacity, transform;">
                ${buildHonorCardContentHtml(milestone, activeIdx)}
            </div>
        `;
    }).join('');

    hydrateLazyAvatars(gridEl);
}

function canonicalNameKey(rawName) {
    return normalizeSearchText(normalizePersonName(rawName));
}

function normalizeTenureMilestone(rawVal) {
    const s = String(rawVal || '').trim().toLowerCase();
    const m = s.match(/^(5|10|15|20|25|30)(\s*năm)?$/);
    if (!m) return '';
    return `${m[1]} năm`;
}

function isAttendingGala(delegate) {
    if (!delegate) return false;
    const act = String(delegate.activity || '').toLowerCase();
    if (!act) return false;
    if (act.includes('không tham gia gala') || act.includes('chỉ thể thao') || act.includes('chỉ tham quan')) {
        return false;
    }
    return true;
}

function buildHonorSlideCardHtml(entry) {
    const item = entry?.matchedDelegate || entry || {};
    const avatarSrc = getDelegateAvatarSrc(item);
    const branch = getMemberBranch(item);
    const tenureLabel = escapeHTML(entry?.tenure || currentHonorTab || '');

    return `
        <div class="relative rounded-[32px] overflow-hidden border-2 border-[#E5C158] shadow-[0_24px_65px_rgba(0,0,0,0.6)] text-white"
             style="background: radial-gradient(circle at 90% 12%, rgba(253, 224, 71, 0.24), transparent 42%), radial-gradient(circle at 12% 88%, rgba(255, 107, 53, 0.22), transparent 45%), linear-gradient(145deg, #003E41 0%, #00686B 55%, #00898E 100%);">

            <div class="px-4 sm:px-8 py-3 sm:py-3.5 bg-[#00282A]/80 border-b border-[#E5C158]/35 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                    ${buildFast30CardLogoHtml()}
                    <span class="text-[11px] sm:text-sm font-extrabold uppercase tracking-wider sm:tracking-[0.14em] text-[#FDE047] truncate">
                        FAST 30 NĂM<br>1997–2027
                    </span>
                </div>
                <span class="px-3 py-1 rounded-full bg-[#FF6B35] text-white font-mono text-xs sm:text-sm font-extrabold shadow whitespace-nowrap shrink-0">
                    ${escapeHTML(item.code || 'FAST30-XXXX')}
                </span>
            </div>

            <div class="p-5 sm:p-8 space-y-5">
                <div class="px-4 py-3 rounded-2xl bg-gradient-to-r from-[#FDE047]/20 via-amber-400/20 to-[#FF6B35]/20 border border-[#FDE047]/60 text-center">
                    <span class="font-display font-extrabold text-sm sm:text-lg uppercase tracking-wider text-[#FDE047]">
                        🏅 Vinh danh FASTer thâm niên ${tenureLabel}
                    </span>
                </div>

                <div class="flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
                    <div class="relative shrink-0">
                        <div class="w-28 h-28 sm:w-32 sm:h-32 rounded-3xl p-1.5 bg-gradient-to-br from-[#FDE047] via-amber-300 to-[#FF6B35] shadow-xl">
                            <img src="${avatarSrc}" ${getAvatarImgAttrs(item)} alt="${escapeHTML(item.name || 'CBNV')}" class="w-full h-full object-cover rounded-[20px] bg-white">
                        </div>
                    </div>

                    <div class="min-w-0 flex-1 w-full text-center sm:text-left space-y-1.5">
                        <span class="inline-block px-3 py-1 rounded-xl bg-white/15 border border-[#FDE047]/40 text-[11px] font-extrabold uppercase tracking-wider text-[#FDE047]">
                            CHI NHÁNH ${escapeHTML(branch)}
                        </span>

                        <h4 class="font-display font-extrabold text-2xl sm:text-3xl text-white leading-snug break-words">
                            ${escapeHTML(item.name || '')}
                        </h4>

                        <p class="text-sm text-teal-100 font-semibold">
                            ${escapeHTML(item.role || item.group || 'CBNV FAST')}
                        </p>
                        <p class="text-xs sm:text-sm text-amber-200/95 font-medium">
                            FLC Quảng Bình · 09–12/07/2027
                        </p>
                    </div>
                </div>

                <div class="pt-3 border-t border-white/15 text-center text-xs sm:text-sm text-amber-100/95 italic">
                    “Am hiểu nghiệp vụ, Tận tâm đồng hành”
                </div>
            </div>
        </div>
    `;
}

function buildBlankNameHonorCardHtml(entry) {
    const displayName = escapeHTML(entry?.name || 'CBNV FAST');
    const milestoneLabel = escapeHTML(entry?.tenure || currentHonorTab || '');
    return `
        <div class="relative rounded-[32px] overflow-hidden border-2 border-[#E5C158]/80 shadow-[0_24px_65px_rgba(0,0,0,0.6)] text-white"
             style="background: radial-gradient(circle at 85% 15%, rgba(253, 224, 71, 0.18), transparent 45%), linear-gradient(145deg, #003437 0%, #00585B 55%, #007276 100%);">
            <div class="px-5 sm:px-7 py-3.5 bg-[#00282A]/85 border-b border-[#E5C158]/35 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    ${buildFast30CardLogoHtml()}
                    <span class="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#FDE047]">
                        FAST 30 NĂM · 1997–2027
                    </span>
                </div>
                <span class="px-3 py-1 rounded-full bg-white/15 border border-[#FDE047]/40 text-xs font-extrabold text-[#FDE047]">
                    ${milestoneLabel}
                </span>
            </div>

            <div class="px-6 py-14 sm:py-18 text-center space-y-4">
                <div class="inline-block px-4 py-2 rounded-2xl bg-gradient-to-r from-[#FDE047]/20 via-amber-400/20 to-[#FF6B35]/20 border border-[#FDE047]/60">
                    <span class="font-display font-extrabold text-sm sm:text-lg uppercase tracking-wider text-[#FDE047]">
                        🏅 Vinh danh FASTer thâm niên ${milestoneLabel}
                    </span>
                </div>
                <h4 class="font-display font-extrabold text-3xl sm:text-5xl text-white leading-tight break-words">
                    ${displayName}
                </h4>
            </div>
        </div>
    `;
}

function getCombinedHonorEntries() {
    const regByName = new Map();
    allDelegatesData.forEach(d => {
        const key = canonicalNameKey(d.name);
        if (!key) return;
        if (!regByName.has(key)) regByName.set(key, []);
        regByName.get(key).push(d);
    });

    const seenKeys = new Set();
    const combined = [];

    // 1. Map danh sách thâm niên có sẵn theo tên với thông tin đăng ký
    manualHonorEntries.forEach(m => {
        const key = canonicalNameKey(m.name);
        const milestone = normalizeTenureMilestone(m.tenure);
        if (!key || !milestone || seenKeys.has(key)) return;
        seenKeys.add(key);

        const matchedDelegates = regByName.get(key) || [];
        const matched = matchedDelegates[0] || null;
        const attendingGala = matched ? isAttendingGala(matched) : false;

        combined.push({
            id: matched?.id || matched?.firebaseKey || `manual-${key}`,
            code: matched?.code || '',
            name: matched?.name || normalizePersonName(m.name),
            role: matched?.role || '',
            group: matched?.group || '',
            branch: matched ? getMemberBranch(matched) : 'KHÁC',
            avatar: matched?.avatar || null,
            activity: matched?.activity || '',
            tenure: milestone,
            matchedDelegate: matched,
            attendingGala
        });
    });

    // 2. Gom thêm các đại biểu đã có trường `tenure` trực tiếp trên bản ghi đăng ký
    allDelegatesData.forEach(d => {
        const milestone = normalizeTenureMilestone(d.tenure);
        if (!milestone) return;
        const key = canonicalNameKey(d.name);
        if (!key || seenKeys.has(key)) return;
        seenKeys.add(key);

        combined.push({
            id: d.id || d.firebaseKey,
            code: d.code || '',
            name: d.name || '',
            role: d.role || '',
            group: d.group || '',
            branch: getMemberBranch(d),
            avatar: d.avatar || null,
            activity: d.activity || '',
            tenure: milestone,
            matchedDelegate: d,
            attendingGala: isAttendingGala(d)
        });
    });

    return combined;
}

function sortHonorByName(list) {
    return [...list].sort((a, b) =>
        String(a?.name || '').trim().localeCompare(String(b?.name || '').trim(), 'vi', { sensitivity: 'base' })
    );
}

function getHonorFilteredList(milestone = currentHonorTab, branch = currentHonorBranch, search = currentHonorSearch) {
    let list = getCombinedHonorEntries().filter(item => item.tenure === milestone);
    if (branch !== 'ALL') {
        list = list.filter(item => item.branch === branch);
    }
    if (search) {
        list = list.filter(item => {
            const searchable = [item.name, item.code, item.branch, item.role, item.tenure].join(' ');
            return matchesSearch(searchable, search);
        });
    }
    return sortHonorByName(list);
}

function toggleHonorMapperPanel() {
    if (!requireAdminAuth('map danh sách thâm niên có sẵn')) return;
    const panel = document.getElementById('honor-mapper-panel');
    if (!panel) return;
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) {
        const textarea = document.getElementById('honor-raw-list-input');
        if (textarea && !textarea.value.trim() && manualHonorEntries.length > 0) {
            textarea.value = manualHonorEntries.map(e => `${e.name} | ${e.tenure}`).join('\n');
        }
    }
}

function parseRawHonorLines(rawText) {
    const lines = String(rawText || '').split(/\r?\n/);
    const entries = [];
    for (const line of lines) {
        const cleanLine = line.trim();
        if (!cleanLine) continue;
        const parts = cleanLine.split(/[|\t,;]+/).map(s => s.trim()).filter(Boolean);
        if (parts.length < 2) continue;
        const name = normalizePersonName(parts[0]);
        const tenure = normalizeTenureMilestone(parts[1]);
        if (name && tenure) {
            entries.push({ name, tenure });
        }
    }
    return entries;
}

async function previewAndApplyHonorMapping(persistToFirebase = false) {
    if (!requireAdminAuth('map danh sách thâm niên có sẵn')) return;
    const textarea = document.getElementById('honor-raw-list-input');
    const summaryEl = document.getElementById('honor-map-summary');
    const rawVal = textarea ? textarea.value : '';
    const parsed = parseRawHonorLines(rawVal);

    if (parsed.length === 0) {
        alert('Vui lòng nhập ít nhất 1 dòng theo định dạng: Họ và tên | Mốc (5, 10, 15, 20, 25 hoặc 30).');
        return;
    }

    manualHonorEntries = parsed;

    const regByName = new Map();
    allDelegatesData.forEach(d => {
        const k = canonicalNameKey(d.name);
        if (k && !regByName.has(k)) regByName.set(k, d);
    });

    let matchedCount = 0;
    let blankNameCount = 0;
    const updates = {};

    parsed.forEach(entry => {
        const k = canonicalNameKey(entry.name);
        const found = regByName.get(k);
        if (found) {
            matchedCount++;
            if (!isAttendingGala(found)) blankNameCount++;
            if (persistToFirebase && (found.firebaseKey || found.id)) {
                updates[`${found.firebaseKey || found.id}/tenure`] = entry.tenure;
            }
        } else {
            blankNameCount++;
        }
    });

    if (persistToFirebase) {
        try {
            const ops = [db.ref('honorList').set(parsed)];
            if (Object.keys(updates).length > 0) {
                ops.push(db.ref('delegates').update(updates));
            }
            await Promise.all(ops);
            showToast(`Đã lưu ${parsed.length} mục vinh danh (${Object.keys(updates).length} hồ sơ khớp) lên Firebase!`);
        } catch (err) {
            console.error(err);
            alert('Không thể lưu map lên Firebase. Vui lòng kiểm tra quyền BTC.');
        }
    }

    if (summaryEl) {
        summaryEl.textContent = `Đã map ${parsed.length} dòng: khớp ${matchedCount} hồ sơ đăng ký · ${blankNameCount} trường hợp sẽ chiếu Thẻ trống chỉ có tên.`;
    }

    renderHonorView();
    showToast(`Đã cập nhật ${parsed.length} mục vinh danh (xếp theo tên).`);
}

function selectHonorTab(milestone) {
    currentHonorTab = milestone;
    HONOR_MILESTONES.forEach(m => {
        const btn = document.getElementById(`honor-tab-${m}`);
        if (!btn) return;
        if (m === milestone) {
            btn.className = 'honor-tab-btn px-3.5 py-2 rounded-2xl text-xs font-bold bg-fast-dark text-white shadow transition';
        } else {
            btn.className = 'honor-tab-btn px-3.5 py-2 rounded-2xl text-xs font-bold bg-fast-card text-fast-textMain border border-fast-border hover:border-fast-primary transition';
        }
    });
    renderHonorAdminTable();
}

function handleHonorSearchInput(event) {
    currentHonorSearch = String(event.target.value || '').trim();
    renderHonorAdminTable();
}

function renderHonorView() {
    syncHonorAdminControls();
    renderHonorShowcaseCards();
    const tablePanel = document.getElementById('honor-admin-table-panel');
    if (tablePanel && !tablePanel.classList.contains('hidden')) {
        renderHonorAdminTable();
    }
}

function renderHonorAdminTable() {
    const allHonor = getCombinedHonorEntries();
    HONOR_MILESTONES.forEach(m => {
        const countEl = document.getElementById(`honor-count-${m}`);
        if (!countEl) return;
        countEl.textContent = allHonor.filter(item => item.tenure === m).length;
    });

    const titleEl = document.getElementById('honor-current-title');
    if (titleEl) {
        titleEl.textContent = `Vinh danh FASTer thâm niên ${currentHonorTab}`;
    }

    const list = getHonorFilteredList(currentHonorTab, 'ALL', currentHonorSearch);
    const totalEl = document.getElementById('honor-filtered-total');
    if (totalEl) totalEl.textContent = `${list.length} CBNV`;

    const tbody = document.getElementById('honor-table-body');
    const mobileList = document.getElementById('honor-mobile-list');

    if (list.length === 0) {
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-slate-400 italic text-sm">Chưa có CBNV nào ở mốc ${escapeHTML(currentHonorTab)}.</td></tr>`;
        }
        if (mobileList) {
            mobileList.innerHTML = `<div class="p-6 text-center text-slate-400 italic text-sm">Chưa có CBNV nào ở mốc ${escapeHTML(currentHonorTab)}.</div>`;
        }
        if (typeof lucide !== 'undefined') lucide.createIcons();
        return;
    }

    if (tbody) {
        tbody.innerHTML = list.map((item, idx) => {
            const encodedKey = encodeURIComponent(canonicalNameKey(item.name));
            const statusBadge = item.attendingGala
                ? `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">✓ Có tham gia Gala</span>`
                : `<span class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">◻ Thẻ trống (chỉ có tên)</span>`;

            const cardBtn = item.matchedDelegate
                ? `<button type="button" onclick="openDelegateCardModal('${escapeHTML(item.code || item.id)}')" class="px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100 font-bold text-xs mr-1">Thẻ</button>`
                : '';

            const deleteBtn = isAdminLoggedIn
                ? `<button type="button" onclick="deleteHonorEntry('${encodedKey}')" title="Xóa khỏi danh sách dấu chân gắn bó" class="ml-1 px-2.5 py-1.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 font-bold text-xs align-middle">Xóa</button>`
                : '';

            return `
                <tr class="hover:bg-fast-body transition-colors border-b border-slate-100 last:border-none align-middle">
                    <td class="p-4 pl-6 font-mono font-bold text-slate-500">${idx + 1}</td>
                    <td class="p-4">
                        <div class="font-bold text-fast-textMain">${escapeHTML(item.name)}</div>
                        ${item.code ? `<div class="font-mono text-[11px] text-fast-primary">${escapeHTML(item.code)}</div>` : ''}
                    </td>
                    <td class="p-4">${statusBadge}</td>
                    <td class="p-4 text-xs text-slate-600">${escapeHTML([item.role, item.branch !== 'KHÁC' ? item.branch : ''].filter(Boolean).join(' · ') || '—')}</td>
                    <td class="p-4"><span class="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-900">🏅 ${escapeHTML(item.tenure)}</span></td>
                    <td class="p-4 pr-6 text-right whitespace-nowrap">
                        ${cardBtn}
                        <button type="button" onclick="openHonorSlideModal('${escapeHTML(item.tenure)}', ${idx})" title="Chiếu slide theo tên" aria-label="Chiếu slide theo tên" class="p-2 rounded-xl bg-fast-primary/10 text-fast-dark hover:bg-fast-primary/20 inline-flex items-center justify-center align-middle">
                            <i data-lucide="presentation" class="w-4 h-4"></i>
                        </button>
                        ${deleteBtn}
                    </td>
                </tr>
            `;
        }).join('');
    }

    if (mobileList) {
        mobileList.innerHTML = list.map((item, idx) => {
            const encodedKey = encodeURIComponent(canonicalNameKey(item.name));
            const mobileDeleteBtn = isAdminLoggedIn
                ? `<button type="button" onclick="deleteHonorEntry('${encodedKey}')" class="px-3 py-1.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 font-bold text-xs">Xóa</button>`
                : '';
            return `
                <div class="bg-fast-card rounded-2xl p-4 border border-fast-border shadow-xs space-y-2.5">
                    <div class="flex items-center justify-between gap-2">
                        <span class="font-bold text-sm text-fast-textMain">${idx + 1}. ${escapeHTML(item.name)}</span>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <button type="button" onclick="openHonorSlideModal('${escapeHTML(item.tenure)}', ${idx})" title="Chiếu slide theo tên" aria-label="Chiếu slide theo tên" class="p-2 rounded-xl bg-amber-100 text-amber-900 inline-flex items-center justify-center">
                                <i data-lucide="presentation" class="w-4 h-4"></i>
                            </button>
                            ${mobileDeleteBtn}
                        </div>
                    </div>
                    <div class="text-[11px] text-slate-500">${item.attendingGala ? '✓ Có tham gia Gala' : '◻ Không tham gia Gala · Thẻ trống chỉ có tên'}</div>
                </div>
            `;
        }).join('');
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
}


async function removeTenureFromDelegates(predicateFn) {
    for (const d of allDelegatesData) {
        if (d.tenure && predicateFn(d)) {
            const k = d.firebaseKey || d.id;
            if (k) {
                try {
                    await db.ref(`delegates/${k}/tenure`).remove();
                } catch (err) {
                    if (err && err.code === 'PERMISSION_DENIED') {
                        console.warn(`Bỏ qua xóa delegates/${k}/tenure do PERMISSION_DENIED`);
                    } else {
                        throw err;
                    }
                }
            }
        }
    }
}

async function deleteHonorEntry(encodedKey) {
    if (!requireAdminAuth('xóa nhân viên khỏi danh sách dấu chân gắn bó')) return;
    const targetKey = decodeURIComponent(encodedKey || '');
    if (!targetKey) return;

    const allEntries = getCombinedHonorEntries();
    const targetItem = allEntries.find(e => canonicalNameKey(e.name) === targetKey);
    const displayName = targetItem ? targetItem.name : targetKey;

    if (!confirm(`Bạn có chắc chắn muốn xóa "${displayName}" khỏi danh sách Dấu chân gắn bó không?`)) {
        return;
    }

    try {
        const nextManual = manualHonorEntries.filter(m => canonicalNameKey(m.name) !== targetKey);
        await db.ref('honorList').set(nextManual.length > 0 ? nextManual : null);
        await removeTenureFromDelegates(d => canonicalNameKey(d.name) === targetKey);

        manualHonorEntries = nextManual;
        renderHonorView();
        showToast(`Đã xóa "${displayName}" khỏi danh sách Dấu chân gắn bó!`);
    } catch (err) {
        console.error('Lỗi xóa mục vinh danh:', err);
        alert(`Không thể xóa trên Firebase (${err?.message || err}). Vui lòng kiểm tra đăng nhập BTC và Rule nhánh honorList.`);
    }
}

async function deleteHonorMilestone(milestone = currentHonorTab) {
    if (!requireAdminAuth('xóa danh sách dấu chân gắn bó theo mốc')) return;
    const targetMilestone = HONOR_MILESTONES.includes(milestone) ? milestone : currentHonorTab;
    const milestoneList = getHonorFilteredList(targetMilestone, 'ALL', '');
    if (milestoneList.length === 0) {
        showToast(`Mốc ${targetMilestone} hiện đang trống.`);
        return;
    }

    if (!confirm(`Bạn có chắc chắn muốn xóa toàn bộ ${milestoneList.length} CBNV thuộc mốc "${targetMilestone}" không?`)) {
        return;
    }

    try {
        const nextManual = manualHonorEntries.filter(m => normalizeTenureMilestone(m.tenure) !== targetMilestone);
        await db.ref('honorList').set(nextManual.length > 0 ? nextManual : null);
        await removeTenureFromDelegates(d => normalizeTenureMilestone(d.tenure) === targetMilestone);

        manualHonorEntries = nextManual;
        renderHonorView();
        showToast(`Đã xóa toàn bộ danh sách dấu chân gắn bó mốc ${targetMilestone}!`);
    } catch (err) {
        console.error('Lỗi xóa mốc vinh danh:', err);
        alert(`Không thể xóa mốc vinh danh (${err?.message || err}). Vui lòng kiểm tra đăng nhập BTC và Rule nhánh honorList.`);
    }
}

async function clearAllHonorEntries() {
    if (!requireAdminAuth('xóa toàn bộ danh sách dấu chân gắn bó')) return;
    const totalCount = getCombinedHonorEntries().length;
    if (totalCount === 0) {
        showToast('Danh sách vinh danh hiện đang trống.');
        return;
    }

    if (!confirm(`CẢNH BÁO: Thao tác này sẽ xóa toàn bộ ${totalCount} CBNV trong danh sách Dấu chân gắn bó (các hồ sơ đăng ký sự kiện vẫn giữ nguyên). Tiếp tục?`)) {
        return;
    }

    try {
        await db.ref('honorList').remove();
        await removeTenureFromDelegates(() => true);

        manualHonorEntries = [];
        const textarea = document.getElementById('honor-raw-list-input');
        if (textarea) textarea.value = '';
        const summaryEl = document.getElementById('honor-map-summary');
        if (summaryEl) summaryEl.textContent = '';

        renderHonorView();
        showToast('Đã xóa toàn bộ danh sách Dấu chân gắn bó!');
    } catch (err) {
        console.error('Lỗi xóa toàn bộ vinh danh:', err);
        alert(`Không thể xóa danh sách dấu chân gắn bó (${err?.message || err}). Vui lòng kiểm tra đăng nhập BTC và Rule nhánh honorList.`);
    }
}

function setHonorSlideMilestone(milestone) {
    currentHonorTab = milestone;
    HONOR_MILESTONES.forEach(m => {
        const btn = document.getElementById(`hs-mile-${m}`);
        if (!btn) return;
        btn.className = (m === milestone)
            ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-[#FDE047] text-fast-dark'
            : 'px-3 py-1.5 rounded-xl text-xs font-bold bg-white/15 text-white hover:bg-white/25';
    });
    honorSlideList = getHonorFilteredList(milestone, 'ALL', '');
    honorSlideIndex = 0;
    renderCurrentHonorSlide(true);
}

function renderCurrentHonorSlide(restartTimer = true) {
    const stageEl = document.getElementById('honor-slide-card-stage');
    const counterEl = document.getElementById('honor-slide-counter');
    if (!stageEl) return;

    if (!honorSlideList.length) {
        if (counterEl) counterEl.textContent = '0 / 0';
        stageEl.innerHTML = `
            <div class="rounded-3xl bg-[#00282A]/85 border border-[#E5C158]/40 p-8 text-center space-y-2">
                <div class="text-xl font-extrabold text-[#FDE047]">Chưa có CBNV nào ở mốc thâm niên này</div>
                <p class="text-xs text-teal-100/80">Chọn mốc thâm niên khác để tiếp tục trình chiếu.</p>
            </div>
        `;
        stopHonorSlideTimer();
        return;
    }

    if (honorSlideIndex >= honorSlideList.length) honorSlideIndex = 0;
    if (honorSlideIndex < 0) honorSlideIndex = honorSlideList.length - 1;

    const entry = honorSlideList[honorSlideIndex];
    if (counterEl) counterEl.textContent = `${honorSlideIndex + 1} / ${honorSlideList.length}`;

    if (entry.attendingGala && entry.matchedDelegate) {
        stageEl.innerHTML = buildHonorSlideCardHtml(entry);
        if (delegateHasRemoteAvatar(entry.matchedDelegate)) loadAvatarByKey(getDelegateAvatarKey(entry.matchedDelegate));
    } else {
        stageEl.innerHTML = buildBlankNameHonorCardHtml(entry);
    }

    if (restartTimer && honorSlidePlaying) {
        startHonorSlideTimer();
    }
}

function stopHonorSlideTimer() {
    if (honorSlideTimer) {
        clearTimeout(honorSlideTimer);
        honorSlideTimer = null;
    }
}

function startHonorSlideTimer() {
    stopHonorSlideTimer();
    if (!honorSlidePlaying || !honorSlideList.length) return;
    honorSlideTimer = setTimeout(() => {
        if (!honorSlidePlaying) return;
        honorSlideIndex = (honorSlideIndex + 1) % honorSlideList.length;
        renderCurrentHonorSlide(true);
    }, 3500);
}

function openHonorSlideModal(milestone = currentHonorTab, startIndex = 0) {
    const targetMilestone = HONOR_MILESTONES.includes(milestone) ? milestone : '5 năm';
    currentHonorTab = targetMilestone;
    honorSlideList = getHonorFilteredList(targetMilestone, 'ALL', '');
    honorSlideIndex = Math.max(0, Math.min(startIndex, Math.max(0, honorSlideList.length - 1)));
    honorSlidePlaying = true;
    const toggleBtn = document.getElementById('btn-honor-slide-toggle');
    if (toggleBtn) toggleBtn.textContent = '⏸ Tạm dừng';

    HONOR_MILESTONES.forEach(m => {
        const btn = document.getElementById(`hs-mile-${m}`);
        if (!btn) return;
        btn.className = (m === targetMilestone)
            ? 'px-3 py-1.5 rounded-xl text-xs font-bold bg-[#FDE047] text-fast-dark'
            : 'px-3 py-1.5 rounded-xl text-xs font-bold bg-white/15 text-white hover:bg-white/25';
    });

    document.getElementById('honor-slide-modal')?.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    renderCurrentHonorSlide(true);
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeHonorSlideModal() {
    honorSlidePlaying = false;
    stopHonorSlideTimer();
    document.getElementById('honor-slide-modal')?.classList.add('hidden');
    document.body.style.overflow = '';
}

function toggleHonorSlidePlay() {
    honorSlidePlaying = !honorSlidePlaying;
    const btn = document.getElementById('btn-honor-slide-toggle');
    if (btn) btn.textContent = honorSlidePlaying ? '⏸ Tạm dừng' : '▶ Tiếp tục';
    if (honorSlidePlaying) startHonorSlideTimer();
    else stopHonorSlideTimer();
}

function nextHonorSlide() {
    if (!honorSlideList.length) return;
    honorSlideIndex = (honorSlideIndex + 1) % honorSlideList.length;
    renderCurrentHonorSlide(true);
}

function prevHonorSlide() {
    if (!honorSlideList.length) return;
    honorSlideIndex = (honorSlideIndex - 1 + honorSlideList.length) % honorSlideList.length;
    renderCurrentHonorSlide(true);
}


// ==================== 18. CHUYÊN MỤC CON NGƯỜI FAST (E-MAGAZINE & LIGHTBOX) ====================
// Hướng dẫn chỉnh sửa ảnh:
// - Lưu 10 file ảnh vào thư mục `images/stories/` theo đúng tên story-01.jpg -> story-10.jpg
//   (hoặc đổi trực tiếp đường dẫn `src` và chú thích `caption` ngay trong mảng FAST_STORIES dưới đây).
const FAST_STORIES = [
    {
        id: 'ba-thap-ky-xoay-van',
        category: 'CON NGƯỜI FAST · KỶ YẾU 30 NĂM',
        title: 'Ba Thập Kỷ Xoay Vần: Chuyện Về Những Mái Đầu Muối Tiêu Và Ngọn Lửa Bất Biến Tại FAST',
        excerpt: 'Từ những hạt mầm gian khó năm 1997, câu chuyện về anh Nguyễn Đông Phong (anh PhongNĐ) đến sự trưởng thành của "Tứ trụ" Kinh doanh – Lập trình – Triển khai – Bảo hành.',
        coverImage: 'Nguyet - BH1.jpg',
        date: 'Kỷ niệm 30 năm FAST (1997 – 2027)',
        readTime: '6 phút đọc',
        author: 'Ban Truyền thông F30N',
        chapters: [
            {
                heading: 'Chương 1: Những Hạt Mầm Gom Góp Từ Thuở Gian Khó 1997',
                paragraphs: [
                    'Câu chuyện của chúng ta bắt đầu vào ngày 11/06/1997. Khi ấy, FAST chỉ là một văn phòng nhỏ với vài anh chị trụ cột đời đầu. Tài sản lớn nhất ngày đó không phải là công nghệ tối tân, mà là một ý chí sắt đá và tinh thần "trăm dâu đổ đầu tằm".',
                    'Chưa có quy trình chuẩn chỉnh, chưa có các khối phòng ban chuyên trách, những người lính tiên phong phải kiêm nhiệm đủ mọi vai trò: sáng bôn ba gõ cửa từng doanh nghiệp để tìm kiếm niềm tin, tối thức trọn đêm thâu bên chiếc máy tính dày cộp để viết từng dòng code, ngày mai lại lặn lội mưa gió đến tận nơi cài đặt, hướng dẫn và sửa lỗi cho khách hàng. Chính sự hy sinh, lăn lộn thực chiến của thế hệ đi trước đã đặt những viên gạch nền móng kiên cố nhất, gieo những hạt mầm đầu tiên cho triết lý sống còn của FAST sau này.'
                ],
                images: []
            },
            {
                heading: 'Chương 2: Anh PhongNĐ – "Cuốn Sử Ký Sống" Và Mái Tóc Bạc Sáng Tình Đồng Nghiệp',
                paragraphs: [
                    'Để rồi, từ những hạt mầm gian khó ấy, có những con người đã đến, ở lại và dành trọn cả thanh xuân để viết nên định nghĩa về "Ngôi nhà thứ hai". Người FAST vẫn thường rỉ tai nhau câu chuyện về anh Nguyễn Đông Phong (anh PhongNĐ) – Phó Giám đốc văn phòng FAST tại TP.HCM (FSG) như một biểu tượng sống động nhất của lòng định lực.',
                    'Bén duyên với FAST từ năm 2003 sau một lời "rủ rê" tình cờ, chàng kỹ sư tốt nghiệp trường Đại học Kinh tế TP.HCM (UEH) ngày ấy bước vào công ty với mái đầu xanh non và một trái tim đầy hoài bão. Bằng sự nhạy bén và thấu cảm nghiệp vụ sâu sắc, anh nhanh chóng trở thành thủ lĩnh, được bổ nhiệm làm Phó Giám đốc phụ trách mảng Tư vấn Ứng dụng ERP (2004) rồi chuyển sang quản lý phòng Lập trình ứng dụng (2010).',
                    'Hơn hai thập kỷ trôi qua, hình ảnh anh PhongNĐ với nước da ngăm, nụ cười hiền hậu và đặc biệt là mái tóc đã bạc trắng đã trở nên quá đỗi thân thương với các Fasters. Mái tóc ấy bạc đi vì những đêm trăn trở cùng anh em bên các dự án lớn, vì những chuyến tàu xe lặn lội đi "chinh chiến" cùng đội ngũ kinh doanh.',
                    'Nhưng bất chấp thời gian, người ta vẫn thấy một anh Phong trẻ trung, là "tay chơi" thể thao đáng gờm trên mọi mặt trận từ cầu lông, bóng bàn đến vị trí Á quân giải cờ úp. Anh chính là một "cuốn sử ký sống", minh chứng cho thấy: Ở FAST, khi bạn cống hiến bằng cả trái tim, mái tóc có thể hóa muối tiêu, nhưng nụ cười hạnh phúc dưới mái nhà chung sẽ là vĩnh cửu.'
                ],
                images: [
                    {
                        src: 'phongnd.jpg',
                        title: 'Anh Nguyễn Đông Phong (Anh PhongNĐ)',
                        caption: 'Anh Nguyễn Đông Phong – Phó Giám đốc văn phòng FAST tại TP.HCM (FSG) tại Lễ ký kết hợp tác chiến lược cùng đối tác.'
                    }
                ]
            },
            {
                heading: 'Chương 3: Khi Sự "Kiêm Nhiệm" Nở Hoa Thành "Tứ Trụ" Vững Chãi',
                intro: 'Kế thừa ngọn lửa từ những người tiền phong như anh PhongNĐ, sự "kiêm nhiệm" thô sơ của 30 năm trước nay đã chuyển mình kỳ diệu, "nở hoa" thành 4 khối chuyên trách vững mạnh, vận hành nhịp nhàng như bốn mạch đập của một cơ thể thống nhất:',
                pillars: [
                    {
                        name: 'Khối Kinh doanh (Người mở đường)',
                        text: 'Họ mang bản lĩnh của những chiến binh, đón nhận áp lực thị trường để kết nối và mang về những cơ hội hợp tác chiến lược, biến nhu cầu của khách hàng thành tiếng nói của giải pháp.',
                        images: [
                            { src: 'kinh doanh 1.jpg', title: 'Khối Kinh doanh — Người mở đường', caption: 'Tập thể Khối Kinh doanh FAST đầy nhiệt huyết và bản lĩnh.' }
                        ]
                    },
                    {
                        name: 'Khối Lập trình (Kiến trúc sư số)',
                        text: 'Những con người trầm lặng bên bàn phím, số hóa tri thức quản trị phức tạp vào từng dòng code mượt mà, chịu áp lực từng giờ để kiến tạo nên hệ sinh thái sản phẩm thông minh, đón đầu xu hướng.',
                        images: [
                            { src: 'lt3.jpg', title: 'Khối Lập trình — Kiến trúc sư số', caption: 'Đội ngũ Lập trình đứng sau hệ sinh thái giải pháp công nghệ FAST.' },
                            { src: 'fsd.jpg', title: 'Khối Lập trình — Sẵn sàng bứt phá', caption: 'Tinh thần quyết tâm và sáng tạo không ngừng của đội ngũ kỹ sư.' }
                        ]
                    },
                    {
                        name: 'Khối Triển khai (Lực lượng thực chiến)',
                        text: 'Những người sẵn sàng "nằm vùng" tại các nhà máy, kho bãi, cùng ăn, cùng ngủ và sống cùng hơi thở của doanh nghiệp đối tác để đưa công nghệ thực sự sinh lời cho khách hàng.',
                        images: [
                            { src: 'tv1.jpg', title: 'Khối Triển khai — Lực lượng thực chiến', caption: 'Đội ngũ Triển khai luôn đồng hành sát cánh cùng từng doanh nghiệp.' },
                            { src: 'tv2.jpg', title: 'Khối Triển khai — Năng lượng tuổi trẻ', caption: 'Sức trẻ và sự bền bỉ trên mọi dự án triển khai toàn quốc.' },
                            { src: 'tv3.jpg', title: 'Khối Triển khai — Chung một nhịp đập', caption: 'Tập thể Triển khai gắn bó, sẻ chia sau những ngày dự án căng thẳng.' }
                        ]
                    },
                    {
                        name: 'Khối Bảo hành (Hậu phương trọn chữ "Tâm")',
                        text: 'Điểm tựa bình yên đứng mũi chịu sào trước những lo âu của khách hàng, canh giữ sự ổn định của hệ thống bằng sự điềm tĩnh, giọng nói ân cần và lòng trắc ẩn sâu sắc.',
                        images: [
                            { src: 'bh1.jpg', title: 'Khối Bảo hành — Hậu phương trọn chữ "Tâm"', caption: 'Đội ngũ Bảo hành tận tụy đồng hành, chăm sóc khách hàng mỗi ngày.' },
                            { src: 'bh2.jpg', title: 'Khối Bảo hành — Đại gia đình gắn kết', caption: 'Nụ cười ấm áp và tinh thần tận tâm của tập thể Bảo hành FAST.' }
                        ]
                    }
                ]
            },
            {
                heading: 'Chương 4: "Quả Ngọt" Từ Lòng Tận Tụy Và Tiếng Gọi Của Kỷ Nguyên Mới',
                paragraphs: [
                    'Đi qua ba thập kỷ xoay vần, quả ngọt lớn nhất của FAST hôm nay không chỉ là hệ sinh thái giải pháp đa dạng, mạng lưới văn phòng trải dài toàn quốc, hay những chiếc cúp Sao Khuê danh giá. Quả ngọt lớn nhất chính là các bạn – những Fasters. Đó là sự gắn kết của hơn 550 con người, là niềm tin trọn vẹn của hơn 68.000 khách hàng lâu năm đã lựa chọn FAST làm người bạn đời trong kinh doanh.'
                ],
                quote: {
                    label: 'Sợi chỉ đỏ xuyên suốt 30 năm',
                    text: '“Công nghệ có thể thay đổi bằng AI, Big Data hay tự động hóa quy trình, phần mềm có thể nâng cấp từ phiên bản này sang phiên bản khác. Nhưng tinh thần trách nhiệm, sự Am hiểu nghiệp vụ sâu sắc và lòng Tận tâm đồng hành của con người FAST là giá trị độc bản, không một thuật toán nào có thể sao chép.”'
                },
                images: []
            },
            {
                heading: 'Lời Kết: Khơi Dậy Tinh Thần Faster – Vững Bước Hướng Tới Tương Lai',
                paragraphs: [
                    'Nhân cột mốc 30 năm vinh quang, FAST xin nghiêng mình tri ân tất cả các thế hệ cán bộ nhân viên – những người đã hiến dâng thanh xuân, gửi gắm cuộc đời để biến FAST thành ngôi nhà thứ hai trọn vẹn yêu thương. Cảm ơn những mái đầu xanh đã dám dấn thân, cảm ơn những mái đầu muối tiêu đã kiên cường giữ lửa!',
                    'Hỡi các chiến binh Faster! Hành trình phía trước của kỷ nguyên số đang mở ra với những đỉnh cao mới đầy thách thức. Hãy giữ vững sự kiêu hãnh trong tim, phát huy tối đa nội lực "Am hiểu nghiệp vụ" và thắp sáng hơn nữa ngọn lửa "Tận tâm đồng hành". Sát cánh bên nhau, chúng ta nhất định sẽ viết tiếp những trang sử mới còn rực rỡ và tự hào hơn nữa!',
                    'Cảm ơn các bạn, vì đã là một phần tài sản vô giá của FAST 30 năm!'
                ],
                images: []
            }
        ]
    }
];

let currentStoriesSearch = '';

function getStoryAllImages(story) {
    const imgs = [];
    if (!story || !Array.isArray(story.chapters)) return imgs;
    story.chapters.forEach(ch => {
        if (Array.isArray(ch.images)) {
            ch.images.forEach(img => imgs.push({
                src: img.src,
                title: img.title || story.title,
                desc: img.caption || ''
            }));
        }
        if (Array.isArray(ch.pillars)) {
            ch.pillars.forEach(p => {
                if (Array.isArray(p.images)) {
                    p.images.forEach(img => imgs.push({
                        src: img.src,
                        title: img.title || p.name,
                        desc: img.caption || ''
                    }));
                }
            });
        }
    });
    return imgs;
}

function handleStoriesSearchInput(event) {
    currentStoriesSearch = String(event.target.value || '').trim();
    renderStoriesList();
}

function renderStoriesList() {
    const gridEl = document.getElementById('stories-grid');
    if (!gridEl) return;

    const list = FAST_STORIES.filter(st => {
        if (!currentStoriesSearch) return true;
        const searchable = [st.title, st.excerpt, st.category, st.author].join(' ');
        return matchesSearch(searchable, currentStoriesSearch);
    });

    if (!list.length) {
        gridEl.innerHTML = `<div class="col-span-full p-10 text-center text-slate-400 italic bg-fast-card rounded-3xl border border-fast-border">Không tìm thấy bài viết phù hợp.</div>`;
        return;
    }

    gridEl.innerHTML = list.map(st => {
        const imgCount = getStoryAllImages(st).length;
        return `
            <article onclick="openStoryReader('${escapeHTML(st.id)}')" class="cursor-pointer bg-fast-card rounded-3xl overflow-hidden border border-fast-border shadow-sm hover:border-fast-primary hover:shadow-md transition-all flex flex-col justify-between group">
                <div>
                    <div class="h-52 bg-fast-body relative overflow-hidden border-b border-fast-border">
                        <img loading="lazy" decoding="async" src="${escapeHTML(st.coverImage)}" onerror="this.onerror=null;this.src='https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=900&q=80';" alt="${escapeHTML(st.title)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">
                        <span class="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-fast-dark/90 text-[#FDE047] text-[10px] font-extrabold uppercase tracking-wider">
                            ${escapeHTML(st.category)}
                        </span>
                        <span class="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-black/60 text-white text-[10px] font-bold backdrop-blur-sm">
                            📷 ${imgCount} ảnh · ${escapeHTML(st.readTime)}
                        </span>
                    </div>
                    <div class="p-6 space-y-2.5">
                        <div class="text-[11px] font-semibold text-fast-primary">${escapeHTML(st.date)}</div>
                        <h3 class="font-display font-extrabold text-lg text-fast-dark leading-snug group-hover:text-fast-primary transition-colors">
                            ${escapeHTML(st.title)}
                        </h3>
                        <p class="text-xs text-fast-textMuted leading-relaxed line-clamp-3">
                            ${escapeHTML(st.excerpt)}
                        </p>
                    </div>
                </div>
                <div class="px-6 py-4 border-t border-fast-border flex items-center justify-between text-xs font-extrabold text-fast-primary group-hover:text-fast-orange transition-colors">
                    <span>Đọc bài viết</span>
                    <i data-lucide="arrow-right" class="w-4 h-4"></i>
                </div>
            </article>
        `;
    }).join('');

    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function openStoryLightbox(storyId, imageIndex = 0) {
    const story = FAST_STORIES.find(s => s.id === storyId);
    if (!story) return;
    const allImgs = getStoryAllImages(story);
    if (!allImgs.length) return;
    activeLightboxItems = allImgs;
    currentLightboxIndex = Math.max(0, Math.min(Number(imageIndex) || 0, allImgs.length - 1));
    renderLightboxSlide();
    document.getElementById('resort-lightbox')?.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

function openStoryReader(storyId) {
    const story = FAST_STORIES.find(s => s.id === storyId);
    if (!story) return;

    const topTitleEl = document.getElementById('story-reader-top-title');
    const bodyEl = document.getElementById('story-reader-body');
    if (topTitleEl) topTitleEl.textContent = story.title;

    let runningImgIdx = 0;

    const renderImageCard = (img, isSingle = false) => {
        const idx = runningImgIdx++;
        const heightCls = isSingle ? 'max-h-[460px]' : 'h-56 sm:h-64';
        return `
            <figure onclick="openStoryLightbox('${escapeHTML(story.id)}', ${idx})" class="cursor-pointer group rounded-2xl overflow-hidden border border-fast-border bg-fast-body shadow-xs hover:border-fast-primary transition-all">
                <div class="overflow-hidden relative bg-slate-100">
                    <img loading="lazy" decoding="async" src="${escapeHTML(img.src)}" onerror="this.onerror=null;this.src='https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1000&q=80';" alt="${escapeHTML(img.title || story.title)}" class="w-full ${heightCls} object-cover group-hover:scale-[1.03] transition-transform duration-500">
                    <span class="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-[#00282A]/80 text-white text-[10px] font-bold backdrop-blur-sm opacity-90 group-hover:opacity-100">
                        🔍 Phóng to
                    </span>
                </div>
                ${img.caption ? `<figcaption class="px-4 py-2.5 text-xs text-fast-textMuted italic">${escapeHTML(img.caption)}</figcaption>` : ''}
            </figure>
        `;
    };

    const chaptersHtml = story.chapters.map(ch => {
        const parasHtml = Array.isArray(ch.paragraphs)
            ? ch.paragraphs.map(p => `<p class="text-sm sm:text-base text-fast-textMain leading-[1.85]">${escapeHTML(p)}</p>`).join('')
            : '';

        const chImgsHtml = Array.isArray(ch.images) && ch.images.length > 0
            ? `<div class="grid ${ch.images.length === 1 ? 'grid-cols-1' : 'sm:grid-cols-2'} gap-4 pt-2">
                    ${ch.images.map(im => renderImageCard(im, ch.images.length === 1)).join('')}
               </div>`
            : '';

        const pillarsHtml = Array.isArray(ch.pillars) && ch.pillars.length > 0
            ? `<div class="space-y-6 pt-2">
                    ${ch.pillars.map(p => {
                        const gridCols = p.images.length === 3 ? 'sm:grid-cols-3' : (p.images.length === 1 ? 'grid-cols-1' : 'sm:grid-cols-2');
                        return `
                            <div class="p-5 sm:p-6 rounded-3xl bg-fast-body border border-fast-border space-y-4">
                                <div class="space-y-2">
                                    <h4 class="font-display font-extrabold text-lg text-fast-dark flex items-center gap-2">
                                        <span class="w-2.5 h-2.5 rounded-full bg-fast-orange shrink-0"></span>
                                        <span>${escapeHTML(p.name)}</span>
                                    </h4>
                                    <p class="text-sm sm:text-base text-fast-textMain leading-relaxed">${escapeHTML(p.text)}</p>
                                </div>
                                ${p.images && p.images.length ? `
                                    <div class="grid ${gridCols} gap-3.5">
                                        ${p.images.map(im => renderImageCard(im, p.images.length === 1)).join('')}
                                    </div>
                                ` : ''}
                            </div>
                        `;
                    }).join('')}
               </div>`
            : '';

        const quoteHtml = ch.quote
            ? `
                <blockquote class="my-4 p-6 sm:p-8 rounded-3xl text-white border-2 border-[#E5C158] shadow-lg space-y-2.5"
                            style="background: linear-gradient(135deg, #004A4D 0%, #00686B 55%, #00898E 100%);">
                    <span class="inline-block px-3 py-1 rounded-full bg-white/15 border border-[#FDE047]/50 text-[#FDE047] text-[11px] font-extrabold uppercase tracking-wider">
                        ✨ ${escapeHTML(ch.quote.label)}
                    </span>
                    <p class="font-display font-bold text-base sm:text-xl text-amber-50 leading-relaxed italic">
                        ${escapeHTML(ch.quote.text)}
                    </p>
                </blockquote>
            `
            : '';

        return `
            <section class="space-y-4">
                <h3 class="font-display font-extrabold text-xl sm:text-2xl text-fast-dark border-l-4 border-fast-orange pl-3.5 leading-snug">
                    ${escapeHTML(ch.heading)}
                </h3>
                ${ch.intro ? `<p class="text-sm sm:text-base text-fast-textMain leading-[1.85]">${escapeHTML(ch.intro)}</p>` : ''}
                ${parasHtml}
                ${chImgsHtml}
                ${pillarsHtml}
                ${quoteHtml}
            </section>
        `;
    }).join('<hr class="border-fast-border/80">');

    if (bodyEl) {
        bodyEl.innerHTML = `
            <header class="space-y-4 pb-6 border-b border-fast-border">
                <span class="inline-block px-3.5 py-1 rounded-full bg-amber-500/15 text-amber-900 border border-amber-300 text-xs font-extrabold uppercase tracking-wider">
                    ${escapeHTML(story.category)}
                </span>
                <h2 class="font-display font-extrabold text-2xl sm:text-4xl text-fast-dark leading-tight">
                    ${escapeHTML(story.title)}
                </h2>
                <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fast-textMuted font-semibold">
                    <span>✍️ ${escapeHTML(story.author)}</span>
                    <span>•</span>
                    <span>📅 ${escapeHTML(story.date)}</span>
                    <span>•</span>
                    <span>⏱️ ${escapeHTML(story.readTime)}</span>
                </div>
            </header>
            ${chaptersHtml}
        `;
    }

    const modal = document.getElementById('story-reader-modal');
    if (modal) {
        modal.classList.remove('hidden');
        modal.scrollTop = 0;
    }
    document.body.style.overflow = 'hidden';
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

function closeStoryReader() {
    document.getElementById('story-reader-modal')?.classList.add('hidden');
    document.body.style.overflow = '';
}


// ==================== 19. TRANG ĐIỀU HÀNH PICKLEBALL TÍCH HỢP F30N ====================
let pbRefereeMode = false;
let pbBtcEditMode = false;
let pbTournamentState = {
    meta: {
        title: 'Giải Pickleball FAST 30 Năm',
        venue: 'Sân Pickleball FLC Quảng Bình',
        schedule: 'Sáng 10/07/2027'
    },
    matches: [
        { id: 'pb-m1', round: 'Vòng bảng A', court: 'Sân 1', teamA: 'Liên quân FHN 1', teamB: 'Liên quân FSG 1', scoreA: 11, scoreB: 7 },
        { id: 'pb-m2', round: 'Vòng bảng B', court: 'Sân 2', teamA: 'Liên quân FDN 1', teamB: 'Liên quân FHN 2', scoreA: 9, scoreB: 11 }
    ]
};

db.ref('pickleballTournament').on('value', (snap) => {
    const val = snap.val();
    if (val && typeof val === 'object') {
        pbTournamentState = {
            meta: {
                title: val.meta?.title || 'Giải Pickleball FAST 30 Năm',
                venue: val.meta?.venue || 'Sân Pickleball FLC Quảng Bình',
                schedule: val.meta?.schedule || 'Sáng 10/07/2027'
            },
            matches: Array.isArray(val.matches)
                ? val.matches.filter(Boolean)
                : (val.matches && typeof val.matches === 'object' ? Object.values(val.matches).filter(Boolean) : pbTournamentState.matches)
        };
    }
    if (currentPageView === 'pickleball') {
        renderPickleballPage();
    }
}, () => {});

function persistPickleballState() {
    if (!isAdminLoggedIn) return;
    db.ref('pickleballTournament').set(pbTournamentState).catch(() => {});
}

function togglePickleballRefereeMode() {
    pbRefereeMode = !pbRefereeMode;
    const btn = document.getElementById('pb-referee-toggle-btn');
    if (btn) {
        btn.className = pbRefereeMode
            ? 'px-4 py-2 rounded-xl bg-emerald-400 text-[#00282A] text-xs font-extrabold transition shadow-xs'
            : 'px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-extrabold transition';
        btn.textContent = pbRefereeMode ? '⚖️ Trọng tài: Đang bật cập nhật điểm' : '⚖️ Chế độ Trọng tài: Bật cập nhật điểm';
    }
    renderPickleballPage();
    showToast(pbRefereeMode ? 'Đã bật chế độ Trọng tài — bấm +/- để cập nhật điểm.' : 'Đã tắt chế độ cập nhật điểm của Trọng tài.');
}

function togglePickleballBtcEdit() {
    if (!requireAdminAuth('chỉnh sửa giải Pickleball')) return;
    pbBtcEditMode = !pbBtcEditMode;
    const panel = document.getElementById('pb-btc-editor-panel');
    if (panel) {
        panel.classList.toggle('hidden', !pbBtcEditMode);
    }
    if (pbBtcEditMode) {
        const tEl = document.getElementById('pb-meta-title-input');
        const vEl = document.getElementById('pb-meta-venue-input');
        const sEl = document.getElementById('pb-meta-time-input');
        if (tEl) tEl.value = pbTournamentState.meta.title;
        if (vEl) vEl.value = pbTournamentState.meta.venue;
        if (sEl) sEl.value = pbTournamentState.meta.schedule;
    }
    renderPickleballPage();
}

function savePickleballMeta() {
    if (!requireAdminAuth('lưu thông tin giải Pickleball')) return;
    const tEl = document.getElementById('pb-meta-title-input');
    const vEl = document.getElementById('pb-meta-venue-input');
    const sEl = document.getElementById('pb-meta-time-input');
    pbTournamentState.meta = {
        title: normalizeShortText(tEl?.value || 'Giải Pickleball FAST 30 Năm', 120),
        venue: normalizeShortText(vEl?.value || 'Sân Pickleball FLC Quảng Bình', 120),
        schedule: normalizeShortText(sEl?.value || 'Sáng 10/07/2027', 80)
    };
    persistPickleballState();
    renderPickleballPage();
    showToast('Đã cập nhật thông tin giải Pickleball!');
}

function changePickleballMatchScore(matchId, side, delta) {
    if (!pbRefereeMode && !isAdminLoggedIn) {
        showToast('Hãy bật Chế độ Trọng tài hoặc đăng nhập BTC để đổi điểm.');
        return;
    }
    const m = pbTournamentState.matches.find(x => x.id === matchId);
    if (!m) return;
    if (side === 'A') {
        m.scoreA = Math.max(0, (Number(m.scoreA) || 0) + delta);
    } else {
        m.scoreB = Math.max(0, (Number(m.scoreB) || 0) + delta);
    }
    persistPickleballState();
    renderPickleballPage();
}

function addPickleballMatchRow() {
    if (!requireAdminAuth('thêm trận đấu Pickleball')) return;
    const idx = pbTournamentState.matches.length + 1;
    pbTournamentState.matches.push({
        id: 'pb-m-' + Date.now(),
        round: `Trận #${idx}`,
        court: `Sân ${(idx % 2) + 1}`,
        teamA: `Đội A #${idx}`,
        teamB: `Đội B #${idx}`,
        scoreA: 0,
        scoreB: 0
    });
    persistPickleballState();
    renderPickleballPage();
}

function updatePickleballMatchField(matchId, field, rawVal) {
    if (!requireAdminAuth('chỉnh sửa trận đấu Pickleball')) return;
    const m = pbTournamentState.matches.find(x => x.id === matchId);
    if (!m) return;
    m[field] = normalizeShortText(rawVal, 80);
    persistPickleballState();
}

function deletePickleballMatchRow(matchId) {
    if (!requireAdminAuth('xóa trận đấu Pickleball')) return;
    pbTournamentState.matches = pbTournamentState.matches.filter(x => x.id !== matchId);
    persistPickleballState();
    renderPickleballPage();
}

function renderPickleballPage() {
    const athletes = allDelegatesData.filter(d => Array.isArray(d.sports) && d.sports.includes('Pickleball'));
    const fhnList = athletes.filter(d => getMemberBranch(d) === 'FHN');
    const fdnList = athletes.filter(d => getMemberBranch(d) === 'FDN');
    const fsgList = athletes.filter(d => getMemberBranch(d) === 'FSG');

    const totEl = document.getElementById('pb-total-athletes');
    if (totEl) totEl.textContent = athletes.length;
    const fhnEl = document.getElementById('pb-count-fhn');
    if (fhnEl) fhnEl.textContent = fhnList.length;
    const fdnEl = document.getElementById('pb-count-fdn');
    if (fdnEl) fdnEl.textContent = fdnList.length;
    const fsgEl = document.getElementById('pb-count-fsg');
    if (fsgEl) fsgEl.textContent = fsgList.length;

    const btcBtn = document.getElementById('pb-btc-edit-btn');
    if (btcBtn) btcBtn.classList.toggle('hidden', !isAdminLoggedIn);

    const btcPanel = document.getElementById('pb-btc-editor-panel');
    if (btcPanel && !isAdminLoggedIn) btcPanel.classList.add('hidden');

    const roleBadge = document.getElementById('pb-role-badge');
    if (roleBadge) {
        if (isAdminLoggedIn) roleBadge.textContent = '🔓 BTC (Chỉnh sửa & Trọng tài)';
        else if (pbRefereeMode) roleBadge.textContent = '⚖️ Trọng tài (Đang cập nhật điểm)';
        else roleBadge.textContent = '👁️ Chế độ xem';
    }

    const titleEl = document.getElementById('pb-display-title');
    if (titleEl) titleEl.textContent = pbTournamentState.meta.title || 'Giải Pickleball FAST 30 Năm';
    const subEl = document.getElementById('pb-display-subtitle');
    if (subEl) subEl.textContent = `${pbTournamentState.meta.venue || 'Sân Pickleball FLC Quảng Bình'} · ${pbTournamentState.meta.schedule || 'Sáng 10/07/2027'}`;

    // Bảng xếp hạng đoàn & điểm theo trận
    const branchPoints = { FHN: 0, FDN: 0, FSG: 0 };
    const branchWins = { FHN: 0, FDN: 0, FSG: 0 };
    const branchGames = { FHN: 0, FDN: 0, FSG: 0 };

    pbTournamentState.matches.forEach(m => {
        const bA = extractBranchCode(m.teamA);
        const bB = extractBranchCode(m.teamB);
        const sA = Number(m.scoreA) || 0;
        const sB = Number(m.scoreB) || 0;
        if (branchPoints[bA] !== undefined) {
            branchPoints[bA] += sA;
            branchGames[bA] += 1;
            if (sA > sB) branchWins[bA] += 1;
        }
        if (branchPoints[bB] !== undefined) {
            branchPoints[bB] += sB;
            branchGames[bB] += 1;
            if (sB > sA) branchWins[bB] += 1;
        }
    });

    const rankedBranches = [
        { code: 'FHN', name: 'Đoàn Hà Nội (FHN)', count: fhnList.length },
        { code: 'FDN', name: 'Đoàn Đà Nẵng (FDN)', count: fdnList.length },
        { code: 'FSG', name: 'Đoàn Sài Gòn (FSG)', count: fsgList.length }
    ].map(b => ({
        ...b,
        pts: branchPoints[b.code] || 0,
        wins: branchWins[b.code] || 0,
        games: branchGames[b.code] || 0
    })).sort((a, b) => (b.pts - a.pts) || (b.wins - a.wins) || (b.count - a.count));

    const brCardsEl = document.getElementById('pb-standings-branches');
    if (brCardsEl) {
        brCardsEl.innerHTML = rankedBranches.map((br, idx) => `
            <div class="p-3.5 rounded-2xl bg-fast-body border border-fast-border flex items-center justify-between gap-2">
                <div>
                    <span class="text-[10px] font-extrabold uppercase text-fast-primary">Hạng #${idx + 1}</span>
                    <div class="font-bold text-fast-dark">${escapeHTML(br.name)}</div>
                    <div class="text-[11px] text-fast-textMuted">${br.count} VĐV · ${br.wins} thắng</div>
                </div>
                <span class="px-3 py-1.5 rounded-xl bg-fast-dark text-[#FDE047] font-mono font-black text-sm">${br.pts} đ</span>
            </div>
        `).join('');
    }

    const standBodyEl = document.getElementById('pb-standings-body');
    if (standBodyEl) {
        standBodyEl.innerHTML = rankedBranches.map((br, idx) => `
            <tr class="border-b border-slate-100 last:border-none">
                <td class="p-3 font-mono font-bold text-fast-dark">#${idx + 1}</td>
                <td class="p-3 font-bold text-fast-textMain">${escapeHTML(br.name)}</td>
                <td class="p-3 font-mono font-bold text-fast-primary">${escapeHTML(br.code)}</td>
                <td class="p-3 text-center font-mono">${br.games}</td>
                <td class="p-3 text-center font-mono font-bold text-emerald-700">${br.wins}</td>
                <td class="p-3 text-right font-mono font-black text-fast-dark">${br.pts}</td>
            </tr>
        `).join('');
    }

    // Danh sách trận đấu & nút đổi điểm cho trọng tài / chỉnh sửa cho BTC
    const matchesEl = document.getElementById('pb-matches-list');
    const matchesCntEl = document.getElementById('pb-matches-count');
    if (matchesCntEl) matchesCntEl.textContent = `${pbTournamentState.matches.length} trận`;

    const canScore = pbRefereeMode || isAdminLoggedIn;
    const canEditRow = pbBtcEditMode && isAdminLoggedIn;

    if (matchesEl) {
        matchesEl.innerHTML = pbTournamentState.matches.map(m => {
            const mId = escapeHTML(m.id);
            return `
                <div class="p-4 rounded-2xl bg-fast-body border border-fast-border space-y-3">
                    <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="px-2.5 py-0.5 rounded-lg bg-fast-primary/10 text-fast-dark font-extrabold">${escapeHTML(m.round || 'Trận đấu')}</span>
                        <div class="flex items-center gap-2">
                            <span class="text-fast-textMuted font-semibold">${escapeHTML(m.court || 'Sân')}</span>
                            ${canEditRow ? `<button type="button" onclick="deletePickleballMatchRow('${mId}')" class="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-600 font-bold text-[11px]">Xóa</button>` : ''}
                        </div>
                    </div>

                    ${canEditRow ? `
                        <div class="grid grid-cols-2 gap-2 text-xs">
                            <input type="text" value="${escapeHTML(m.teamA)}" onchange="updatePickleballMatchField('${mId}', 'teamA', this.value)" class="px-2.5 py-1.5 rounded-xl border border-fast-border bg-white font-bold">
                            <input type="text" value="${escapeHTML(m.teamB)}" onchange="updatePickleballMatchField('${mId}', 'teamB', this.value)" class="px-2.5 py-1.5 rounded-xl border border-fast-border bg-white font-bold">
                        </div>
                    ` : ''}

                    <div class="grid grid-cols-2 gap-3 items-center">
                        <div class="p-3 rounded-2xl bg-white border border-fast-border flex items-center justify-between gap-2">
                            <span class="font-bold text-xs sm:text-sm text-fast-dark truncate">${escapeHTML(m.teamA)}</span>
                            <div class="flex items-center gap-1.5 shrink-0">
                                ${canScore ? `<button type="button" onclick="changePickleballMatchScore('${mId}', 'A', -1)" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 font-black text-xs">-</button>` : ''}
                                <span class="font-mono font-black text-base text-fast-primary min-w-[24px] text-center">${Number(m.scoreA) || 0}</span>
                                ${canScore ? `<button type="button" onclick="changePickleballMatchScore('${mId}', 'A', 1)" class="w-7 h-7 rounded-lg bg-fast-dark hover:bg-fast-primary text-white font-black text-xs">+</button>` : ''}
                            </div>
                        </div>

                        <div class="p-3 rounded-2xl bg-white border border-fast-border flex items-center justify-between gap-2">
                            <span class="font-bold text-xs sm:text-sm text-fast-dark truncate">${escapeHTML(m.teamB)}</span>
                            <div class="flex items-center gap-1.5 shrink-0">
                                ${canScore ? `<button type="button" onclick="changePickleballMatchScore('${mId}', 'B', -1)" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 font-black text-xs">-</button>` : ''}
                                <span class="font-mono font-black text-base text-fast-orange min-w-[24px] text-center">${Number(m.scoreB) || 0}</span>
                                ${canScore ? `<button type="button" onclick="changePickleballMatchScore('${mId}', 'B', 1)" class="w-7 h-7 rounded-lg bg-fast-orange hover:opacity-90 text-white font-black text-xs">+</button>` : ''}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    // Danh sách VĐV chia FHN, FDN, FSG
    const searchQ = String(document.getElementById('pb-athlete-search')?.value || '').trim();
    const filteredAthletes = searchQ
        ? athletes.filter(d => matchesSearch([d.name, d.code, getMemberBranch(d), d.role, d.group].join(' '), searchQ))
        : athletes;

    const branchBox = document.getElementById('pb-athletes-by-branch');
    if (branchBox) {
        const groups = [
            { code: 'FHN', label: 'Đoàn Hà Nội (FHN)' },
            { code: 'FDN', label: 'Đoàn Đà Nẵng (FDN)' },
            { code: 'FSG', label: 'Đoàn Sài Gòn (FSG)' }
        ];
        branchBox.innerHTML = groups.map(g => {
            const items = filteredAthletes.filter(d => getMemberBranch(d) === g.code);
            return `
                <div class="space-y-3">
                    <div class="flex items-center justify-between">
                        <h4 class="font-display font-extrabold text-lg text-fast-dark">${escapeHTML(g.label)}</h4>
                        <span class="px-3 py-1 rounded-full bg-fast-card border border-fast-border text-xs font-extrabold text-fast-dark">${items.length} VĐV</span>
                    </div>
                    ${items.length ? `
                        <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                            ${items.map(it => buildPortraitMemberCardHtml(it, g.code)).join('')}
                        </div>
                    ` : `<div class="p-4 rounded-2xl bg-fast-card border border-fast-border text-xs text-slate-400 italic">Chưa có VĐV ${escapeHTML(g.code)} đăng ký môn Pickleball.</div>`}
                </div>
            `;
        }).join('');
        hydrateLazyAvatars(branchBox);
    }
}
