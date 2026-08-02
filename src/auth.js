/**
 * auth.gs
 * Đăng nhập nội bộ (username/password) — giai đoạn đầu theo blueprint.
 * Session được lưu ở Sheet "Sessions", không dùng cookie (Apps Script
 * HtmlService không hỗ trợ cookie ổn định) -> client tự lưu token và
 * gửi kèm ở mọi lời gọi tiếp theo.
 */

/**
 * Đăng nhập. Trả về { success, data: { token, employee } }.
 */
function login(username, password) {
  try {
    if (!username || !password) return fail_('Vui lòng nhập đầy đủ tài khoản và mật khẩu.');

    const emp = findOne_(SHEET_NAMES.EMPLOYEES, 'Username', username);
    if (!emp) return fail_('Tài khoản không tồn tại.');
    if (emp.Status !== 'Active') return fail_('Tài khoản đã bị khoá. Liên hệ Admin.');
    if (emp.PasswordHash !== hashPassword_(password)) return fail_('Sai mật khẩu.');

    const token = Utilities.getUuid();
    const now = new Date();
    const expires = new Date(now.getTime() + SESSION_LIFETIME_HOURS * 3600 * 1000);
    getSheet_(SHEET_NAMES.SESSIONS).appendRow([token, emp.EmployeeID, now, expires]);

    return ok_({
      token: token,
      employee: {
        employeeId: emp.EmployeeID,
        fullName: emp.FullName,
        role: emp.Role
      }
    });
  } catch (e) {
    return fail_('Lỗi đăng nhập: ' + e.message);
  }
}

/**
 * Kiểm tra token còn hợp lệ không, trả về thông tin nhân viên nếu hợp lệ.
 * Mọi hàm nghiệp vụ khác đều gọi hàm này đầu tiên để xác thực.
 */
function validateSession_(token) {
  if (!token) return null;
  const session = findOne_(SHEET_NAMES.SESSIONS, 'Token', token);
  if (!session) return null;
  if (new Date(session.ExpiresAt).getTime() < Date.now()) return null;

  const emp = findOne_(SHEET_NAMES.EMPLOYEES, 'EmployeeID', session.EmployeeID);
  if (!emp || emp.Status !== 'Active') return null;
  return emp;
}

/**
 * Wrapper: chỉ cho Admin đi tiếp, ngược lại trả lỗi từ chối quyền.
 */
function requireAdmin_(token) {
  const emp = validateSession_(token);
  if (!emp) throw new Error('AUTH_EXPIRED');
  if (emp.Role !== ROLES.ADMIN) throw new Error('AUTH_FORBIDDEN');
  return emp;
}

function requireLogin_(token) {
  const emp = validateSession_(token);
  if (!emp) throw new Error('AUTH_EXPIRED');
  return emp;
}

/**
 * Đăng xuất: xoá session khỏi Sheet.
 */
function logout(token) {
  try {
    const sheet = getSheet_(SHEET_NAMES.SESSIONS);
    const session = findOne_(SHEET_NAMES.SESSIONS, 'Token', token);
    if (session) sheet.deleteRow(session._row);
    return ok_(true);
  } catch (e) {
    return fail_('Lỗi đăng xuất: ' + e.message);
  }
}

/**
 * Dùng để client tự kiểm tra phiên đăng nhập khi mở lại App.
 */
function getCurrentUser(token) {
  const emp = validateSession_(token);
  if (!emp) return fail_('Phiên đăng nhập đã hết hạn.');
  return ok_({
    employeeId: emp.EmployeeID,
    fullName: emp.FullName,
    role: emp.Role
  });
}
