/**
 * class.gs
 * Quản lý Lớp học. Mỗi lớp thuộc 1 cơ sở (BranchID) — không hardcode.
 */

/** API: lấy danh sách lớp theo cơ sở (dùng cho dropdown Check In). */
function getClassesByBranch(token, branchId) {
  try {
    requireLogin_(token);
    const classes = readAll_(SHEET_NAMES.CLASSES).filter(function (c) {
      return String(c.BranchID) === String(branchId) && c.Status === 'Active';
    });
    return ok_(classes);
  } catch (e) {
    return fail_(e.message);
  }
}

/** API: Admin lấy toàn bộ lớp (mọi cơ sở, mọi trạng thái). */
function getAllClasses(token) {
  try {
    requireAdmin_(token);
    return ok_(readAll_(SHEET_NAMES.CLASSES));
  } catch (e) {
    return fail_(e.message);
  }
}

function createClass(token, payload) {
  try {
    requireAdmin_(token);
    if (!payload.name || !payload.branchId) return fail_('Thiếu tên lớp hoặc cơ sở.');
    const id = generateId_('CLS');
    getSheet_(SHEET_NAMES.CLASSES).appendRow([id, payload.name, payload.branchId, 'Active', new Date()]);
    return ok_({ classId: id });
  } catch (e) {
    return fail_(e.message);
  }
}

function updateClass(token, classId, payload) {
  try {
    requireAdmin_(token);
    const cls = findOne_(SHEET_NAMES.CLASSES, 'ClassID', classId);
    if (!cls) return fail_('Không tìm thấy lớp.');
    updateRow_(SHEET_NAMES.CLASSES, cls._row, {
      Name: payload.name != null ? payload.name : cls.Name,
      BranchID: payload.branchId != null ? payload.branchId : cls.BranchID,
      Status: payload.status != null ? payload.status : cls.Status
    });
    return ok_(true);
  } catch (e) {
    return fail_(e.message);
  }
}

function deleteClass(token, classId) {
  try {
    requireAdmin_(token);
    const cls = findOne_(SHEET_NAMES.CLASSES, 'ClassID', classId);
    if (!cls) return fail_('Không tìm thấy lớp.');
    updateRow_(SHEET_NAMES.CLASSES, cls._row, { Status: 'Inactive' });
    return ok_(true);
  } catch (e) {
    return fail_(e.message);
  }
}
