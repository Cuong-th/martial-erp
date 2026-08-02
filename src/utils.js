/**
 * utils.gs
 * ---------------------------------------------------------
 * Nguyên tắc số 1 & 2 của dự án: KHÔNG HARDCODE, CONFIG DRIVEN.
 * File này chỉ chứa các hàm dùng chung, không chứa business logic
 * riêng của module nào. Không có tên cơ sở / tên lớp nào được
 * hardcode ở đây hay bất kỳ đâu trong toàn bộ project.
 * ---------------------------------------------------------
 */

// ===== TÊN CÁC SHEET (đây là tên bảng, không phải dữ liệu -> được phép định nghĩa) =====
const SHEET_NAMES = {
  BRANCHES: 'Branches',
  CLASSES: 'Classes',
  EMPLOYEES: 'Employees',
  ATTENDANCE: 'Attendance',
  SESSIONS: 'Sessions'
};

// Cấu trúc cột (header) chuẩn cho từng sheet. setupDatabase() sẽ dùng để khởi tạo.
const SHEET_SCHEMAS = {
  Branches: ['BranchID', 'Name', 'Lat', 'Lng', 'RadiusMeters', 'Address', 'Status', 'CreatedAt'],
  Classes: ['ClassID', 'Name', 'BranchID', 'Status', 'CreatedAt'],
  Employees: ['EmployeeID', 'FullName', 'Username', 'PasswordHash', 'Role', 'Phone', 'Status', 'CreatedAt'],
  Attendance: ['AttendanceID', 'EmployeeID', 'BranchID', 'ClassID', 'CheckInTime', 'CheckInLat', 'CheckInLng',
               'CheckOutTime', 'CheckOutLat', 'CheckOutLng', 'WorkingMinute', 'Status'],
  Sessions: ['Token', 'EmployeeID', 'CreatedAt', 'ExpiresAt']
};

const ROLES = {
  ADMIN: 'Admin',
  HLV: 'HLV',
  STAFF: 'NhanVien'
};

const SESSION_LIFETIME_HOURS = 12;

/**
 * Lấy Spreadsheet đang active (file Sheet gắn với project Apps Script này).
 */
function getDB_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * Lấy 1 Sheet theo tên, tự tạo nếu chưa có (kèm header chuẩn).
 */
function getSheet_(sheetName) {
  const ss = getDB_();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    const headers = SHEET_SCHEMAS[sheetName];
    if (headers) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  }
  return sheet;
}

/**
 * Chạy 1 lần từ Apps Script Editor (Run > setupDatabase) để khởi tạo toàn bộ
 * cấu trúc Sheet Database theo đúng schema. An toàn khi chạy nhiều lần.
 */
function setupDatabase() {
  Object.keys(SHEET_SCHEMAS).forEach(function (name) {
    getSheet_(name);
  });

  // Tạo tài khoản Admin đầu tiên nếu bảng Employees đang trống.
  const empSheet = getSheet_(SHEET_NAMES.EMPLOYEES);
  if (empSheet.getLastRow() < 2) {
    const id = 'EMP-' + Utilities.getUuid().slice(0, 8);
    empSheet.appendRow([
      id, 'Quản trị viên', 'admin', hashPassword_('admin123'),
      ROLES.ADMIN, '', 'Active', new Date()
    ]);
    Logger.log('Đã tạo tài khoản Admin mặc định: username=admin / password=admin123. HÃY ĐỔI MẬT KHẨU NGAY.');
  }
  return 'OK';
}

/**
 * Đọc toàn bộ dữ liệu 1 sheet thành mảng object { col: value, ... }
 */
function readAll_(sheetName) {
  const sheet = getSheet_(sheetName);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2) return [];
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  return values.map(function (row, idx) {
    const obj = {};
    headers.forEach(function (h, i) { obj[h] = row[i]; });
    obj._row = idx + 2; // vị trí dòng thật trong sheet, dùng để update/delete
    return obj;
  });
}

/**
 * Tìm 1 dòng theo điều kiện field = value. Trả về object kèm _row, hoặc null.
 */
function findOne_(sheetName, field, value) {
  const rows = readAll_(sheetName);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][field]) === String(value)) return rows[i];
  }
  return null;
}

/**
 * Cập nhật 1 dòng (theo _row) với object các field cần đổi.
 */
function updateRow_(sheetName, rowNumber, patch) {
  const sheet = getSheet_(sheetName);
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const current = sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (h, i) {
    if (Object.prototype.hasOwnProperty.call(patch, h)) {
      current[i] = patch[h];
    }
  });
  sheet.getRange(rowNumber, 1, 1, headers.length).setValues([current]);
}

/**
 * Sinh ID duy nhất có tiền tố dễ đọc, ví dụ BR-a1b2c3d4.
 */
function generateId_(prefix) {
  return prefix + '-' + Utilities.getUuid().slice(0, 8);
}

/**
 * Băm mật khẩu bằng SHA-256 (không lưu plain text).
 */
function hashPassword_(password) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, password);
  return digest.map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

/**
 * Tính khoảng cách GPS giữa 2 điểm (mét) bằng công thức Haversine.
 */
function gpsDistanceMeters_(lat1, lng1, lat2, lng2) {
  const R = 6371000; // bán kính Trái Đất, mét
  const toRad = function (deg) { return deg * Math.PI / 180; };
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Chuẩn hoá response trả về client: luôn { success, data | message }.
 */
function ok_(data) {
  return { success: true, data: data };
}
function fail_(message) {
  return { success: false, message: message };
}

/**
 * Format Date -> 'HH:mm' và 'dd/MM/yyyy' theo timezone của Spreadsheet.
 */
function formatTime_(date) {
  return Utilities.formatDate(date, getDB_().getSpreadsheetTimeZone(), 'HH:mm');
}
function formatDate_(date) {
  return Utilities.formatDate(date, getDB_().getSpreadsheetTimeZone(), 'dd/MM/yyyy');
}
