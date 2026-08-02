/**
 * employee.gs
 * Quản lý Nhân viên/HLV. Chỉ Admin có quyền CRUD.
 */

/** API: Admin lấy danh sách nhân viên (không trả PasswordHash ra ngoài). */
function getEmployees(token) {
  try {
    requireAdmin_(token);
    const list = readAll_(SHEET_NAMES.EMPLOYEES).map(function (e) {
      return {
        employeeId: e.EmployeeID,
        fullName: e.FullName,
        username: e.Username,
        role: e.Role,
        phone: e.Phone,
        status: e.Status
      };
    });
    return ok_(list);
  } catch (e) {
    return fail_(e.message);
  }
}

function createEmployee(token, payload) {
  try {
    requireAdmin_(token);
    if (!payload.fullName || !payload.username || !payload.password || !payload.role) {
      return fail_('Thiếu thông tin bắt buộc.');
    }
    if (findOne_(SHEET_NAMES.EMPLOYEES, 'Username', payload.username)) {
      return fail_('Tên đăng nhập đã tồn tại.');
    }
    const id = generateId_('EMP');
    getSheet_(SHEET_NAMES.EMPLOYEES).appendRow([
      id, payload.fullName, payload.username, hashPassword_(payload.password),
      payload.role, payload.phone || '', 'Active', new Date()
    ]);
    return ok_({ employeeId: id });
  } catch (e) {
    return fail_(e.message);
  }
}

function updateEmployee(token, employeeId, payload) {
  try {
    requireAdmin_(token);
    const emp = findOne_(SHEET_NAMES.EMPLOYEES, 'EmployeeID', employeeId);
    if (!emp) return fail_('Không tìm thấy nhân viên.');
    const patch = {
      FullName: payload.fullName != null ? payload.fullName : emp.FullName,
      Role: payload.role != null ? payload.role : emp.Role,
      Phone: payload.phone != null ? payload.phone : emp.Phone,
      Status: payload.status != null ? payload.status : emp.Status
    };
    if (payload.password) patch.PasswordHash = hashPassword_(payload.password);
    updateRow_(SHEET_NAMES.EMPLOYEES, emp._row, patch);
    return ok_(true);
  } catch (e) {
    return fail_(e.message);
  }
}

function deleteEmployee(token, employeeId) {
  try {
    requireAdmin_(token);
    const emp = findOne_(SHEET_NAMES.EMPLOYEES, 'EmployeeID', employeeId);
    if (!emp) return fail_('Không tìm thấy nhân viên.');
    updateRow_(SHEET_NAMES.EMPLOYEES, emp._row, { Status: 'Inactive' });
    return ok_(true);
  } catch (e) {
    return fail_(e.message);
  }
}
