/**
 * attendance.gs
 * Lõi nghiệp vụ Sprint 1: Chấm công GPS.
 * Quy trình: GPS -> Detect Branch -> Choose Class -> Check In -> Working -> Check Out -> History
 */

/**
 * Lấy trạng thái chấm công hiện tại của HLV trong ngày hôm nay.
 * Dùng để dựng lại UI đúng trạng thái khi mở/refresh App (đã check in chưa, đang làm việc bao lâu...).
 */
function getCurrentStatus(token) {
  try {
    const emp = requireLogin_(token);
    const today = formatDate_(new Date());
    const rows = readAll_(SHEET_NAMES.ATTENDANCE).filter(function (r) {
      return String(r.EmployeeID) === String(emp.EmployeeID) &&
             r.CheckInTime && formatDate_(new Date(r.CheckInTime)) === today;
    });
    // Bản ghi mới nhất trong ngày (HLV có thể check in/out nhiều ca)
    const latest = rows.sort(function (a, b) { return new Date(b.CheckInTime) - new Date(a.CheckInTime); })[0];
    if (!latest) return ok_({ state: 'NOT_CHECKED_IN' });

    if (!latest.CheckOutTime) {
      return ok_({
        state: 'WORKING',
        attendanceId: latest.AttendanceID,
        branchId: latest.BranchID,
        classId: latest.ClassID,
        checkInTime: latest.CheckInTime
      });
    }
    return ok_({
      state: 'CHECKED_OUT',
      checkInTime: latest.CheckInTime,
      checkOutTime: latest.CheckOutTime,
      workingMinute: latest.WorkingMinute
    });
  } catch (e) {
    return fail_(e.message);
  }
}

/**
 * Check In.
 * Bắt buộc: đã xác định được BranchID (qua detectBranchByGPS) + đã chọn lớp thuộc cơ sở đó.
 * Server tự kiểm tra lại GPS (không tin dữ liệu client gửi lên mù quáng) để tránh gian lận.
 */
function checkIn(token, payload) {
  try {
    const emp = requireLogin_(token);
    const lat = payload.lat, lng = payload.lng, branchId = payload.branchId, classId = payload.classId;

    if (lat == null || lng == null) return fail_('Không lấy được vị trí GPS.');
    if (!branchId) return fail_('Chưa xác định được cơ sở.');
    if (!classId) return fail_('Vui lòng chọn lớp.');

    // Kiểm tra lại GPS ở server-side, không tin client.
    const branch = findOne_(SHEET_NAMES.BRANCHES, 'BranchID', branchId);
    if (!branch || branch.Status !== 'Active') return fail_('Cơ sở không hợp lệ.');
    const distance = gpsDistanceMeters_(lat, lng, Number(branch.Lat), Number(branch.Lng));
    if (distance > Number(branch.RadiusMeters)) {
      return fail_('Bạn đang ngoài phạm vi check in.');
    }

    // Lớp phải thuộc đúng cơ sở vừa xác định.
    const cls = findOne_(SHEET_NAMES.CLASSES, 'ClassID', classId);
    if (!cls || String(cls.BranchID) !== String(branchId) || cls.Status !== 'Active') {
      return fail_('Lớp không hợp lệ hoặc không thuộc cơ sở này.');
    }

    // Chặn check in trùng khi đang có ca chưa check out.
    const status = getCurrentStatus(token);
    if (status.success && status.data.state === 'WORKING') {
      return fail_('Bạn đang trong ca làm việc, vui lòng Check Out trước.');
    }

    const id = generateId_('ATT');
    const now = new Date();
    getSheet_(SHEET_NAMES.ATTENDANCE).appendRow([
      id, emp.EmployeeID, branchId, classId, now, lat, lng, '', '', '', '', 'Working'
    ]);

    return ok_({
      attendanceId: id,
      checkInTime: now,
      branchName: branch.Name,
      className: cls.Name
    });
  } catch (e) {
    return fail_(e.message);
  }
}

/**
 * Check Out. Tính tổng thời gian làm việc (phút) và lưu lại.
 */
function checkOut(token, payload) {
  try {
    const emp = requireLogin_(token);
    const lat = payload.lat, lng = payload.lng;

    const status = getCurrentStatus(token);
    if (!status.success || status.data.state !== 'WORKING') {
      return fail_('Bạn chưa Check In hoặc đã Check Out rồi.');
    }

    const record = findOne_(SHEET_NAMES.ATTENDANCE, 'AttendanceID', status.data.attendanceId);
    if (!record) return fail_('Không tìm thấy bản ghi chấm công.');

    const now = new Date();
    const checkInTime = new Date(record.CheckInTime);
    const workingMinute = Math.max(0, Math.round((now.getTime() - checkInTime.getTime()) / 60000));

    updateRow_(SHEET_NAMES.ATTENDANCE, record._row, {
      CheckOutTime: now,
      CheckOutLat: lat != null ? lat : '',
      CheckOutLng: lng != null ? lng : '',
      WorkingMinute: workingMinute,
      Status: 'Completed'
    });

    return ok_({
      checkInTime: record.CheckInTime,
      checkOutTime: now,
      workingMinute: workingMinute
    });
  } catch (e) {
    return fail_(e.message);
  }
}

/**
 * Lịch sử chấm công của CHÍNH HLV đang đăng nhập (không xem được của người khác).
 * Lọc theo tháng/năm.
 */
function getMyAttendance(token, month, year) {
  try {
    const emp = requireLogin_(token);
    const rows = readAll_(SHEET_NAMES.ATTENDANCE).filter(function (r) {
      if (String(r.EmployeeID) !== String(emp.EmployeeID)) return false;
      if (!r.CheckInTime) return false;
      const d = new Date(r.CheckInTime);
      return (d.getMonth() + 1) === Number(month) && d.getFullYear() === Number(year);
    });

    const branches = readAll_(SHEET_NAMES.BRANCHES);
    const classes = readAll_(SHEET_NAMES.CLASSES);

    const enriched = rows.map(function (r) {
      const b = branches.find(function (x) { return x.BranchID === r.BranchID; });
      const c = classes.find(function (x) { return x.ClassID === r.ClassID; });
      return {
        attendanceId: r.AttendanceID,
        branchName: b ? b.Name : '(Đã xoá)',
        className: c ? c.Name : '(Đã xoá)',
        checkInTime: r.CheckInTime,
        checkOutTime: r.CheckOutTime || null,
        workingMinute: r.WorkingMinute || 0,
        status: r.Status
      };
    }).sort(function (a, b) { return new Date(b.checkInTime) - new Date(a.checkInTime); });

    return ok_(enriched);
  } catch (e) {
    return fail_(e.message);
  }
}

/**
 * Admin: Tổng quan dashboard — đang làm việc / đã check out / chưa check in / đi muộn.
 * "Đi muộn" placeholder: so với giờ ca chuẩn sẽ được bổ sung khi có module Lịch dạy (v0.2).
 * Sprint 1 tính đơn giản: chưa check in trước một mốc giờ cấu hình (mặc định 18:00) coi là chưa check in trong ngày.
 */
function getAdminDashboard(token) {
  try {
    requireAdmin_(token);
    const today = formatDate_(new Date());
    const employees = readAll_(SHEET_NAMES.EMPLOYEES).filter(function (e) { return e.Status === 'Active'; });
    const todayRecords = readAll_(SHEET_NAMES.ATTENDANCE).filter(function (r) {
      return r.CheckInTime && formatDate_(new Date(r.CheckInTime)) === today;
    });
    const branches = readAll_(SHEET_NAMES.BRANCHES);
    const classes = readAll_(SHEET_NAMES.CLASSES);

    let working = 0, checkedOut = 0;
    const checkedInIds = {};
    todayRecords.forEach(function (r) {
      checkedInIds[r.EmployeeID] = true;
      if (r.CheckOutTime) checkedOut++; else working++;
    });
    const notCheckedIn = employees.filter(function (e) { return !checkedInIds[e.EmployeeID]; }).length;
    const recentActivities = todayRecords.map(function (r) {
      const e = employees.find(function (x) { return x.EmployeeID === r.EmployeeID; });
      const b = branches.find(function (x) { return x.BranchID === r.BranchID; });
      const c = classes.find(function (x) { return x.ClassID === r.ClassID; });
      const checkIn = r.CheckInTime ? new Date(r.CheckInTime) : null;
      const checkOut = r.CheckOutTime ? new Date(r.CheckOutTime) : null;
      return {
        employeeName: e ? e.FullName : '(Đã xoá)',
        branchName: b ? b.Name : '(Đã xoá)',
        className: c ? c.Name : '(Đã xoá)',
        checkInTime: r.CheckInTime || null,
        checkOutTime: r.CheckOutTime || null,
        workingMinute: r.WorkingMinute || 0,
        status: r.CheckOutTime ? 'Completed' : 'Working',
        latestTime: checkOut || checkIn
      };
    }).sort(function (a, b) {
      return new Date(b.latestTime) - new Date(a.latestTime);
    }).slice(0, 8).map(function (r) {
      delete r.latestTime;
      return r;
    });

    return ok_({
      working: working,
      checkedOut: checkedOut,
      notCheckedIn: notCheckedIn,
      totalActiveEmployees: employees.length,
      recentActivities: recentActivities
    });
  } catch (e) {
    return fail_(e.message);
  }
}

/**
 * Admin: Báo cáo chấm công có lọc theo thời gian / cơ sở / lớp / nhân viên.
 * filters: { fromDate, toDate, branchId, classId, employeeId } (mỗi field optional)
 */
function getAttendanceReport(token, filters) {
  try {
    requireAdmin_(token);
    filters = filters || {};
    const branches = readAll_(SHEET_NAMES.BRANCHES);
    const classes = readAll_(SHEET_NAMES.CLASSES);
    const employees = readAll_(SHEET_NAMES.EMPLOYEES);

    let rows = readAll_(SHEET_NAMES.ATTENDANCE).filter(function (r) { return !!r.CheckInTime; });

    if (filters.fromDate) {
      const from = new Date(filters.fromDate);
      rows = rows.filter(function (r) { return new Date(r.CheckInTime) >= from; });
    }
    if (filters.toDate) {
      const to = new Date(filters.toDate);
      to.setHours(23, 59, 59, 999);
      rows = rows.filter(function (r) { return new Date(r.CheckInTime) <= to; });
    }
    if (filters.branchId) rows = rows.filter(function (r) { return String(r.BranchID) === String(filters.branchId); });
    if (filters.classId) rows = rows.filter(function (r) { return String(r.ClassID) === String(filters.classId); });
    if (filters.employeeId) rows = rows.filter(function (r) { return String(r.EmployeeID) === String(filters.employeeId); });

    const result = rows.map(function (r) {
      const b = branches.find(function (x) { return x.BranchID === r.BranchID; });
      const c = classes.find(function (x) { return x.ClassID === r.ClassID; });
      const e = employees.find(function (x) { return x.EmployeeID === r.EmployeeID; });
      return {
        employeeName: e ? e.FullName : '(Đã xoá)',
        branchName: b ? b.Name : '(Đã xoá)',
        className: c ? c.Name : '(Đã xoá)',
        checkInTime: r.CheckInTime,
        checkOutTime: r.CheckOutTime || null,
        workingMinute: r.WorkingMinute || 0,
        status: r.Status
      };
    }).sort(function (a, b) { return new Date(b.checkInTime) - new Date(a.checkInTime); });

    return ok_(result);
  } catch (e) {
    return fail_(e.message);
  }
}

/**
 * Admin: Xuất báo cáo (đã lọc) ra 1 Google Sheet mới, trả về URL để tải/xem
 * (từ đó người dùng có thể File > Download > Excel, đúng yêu cầu "Xuất Excel").
 */
function exportAttendanceReport(token, filters) {
  try {
    requireAdmin_(token);
    const report = getAttendanceReport(token, filters);
    if (!report.success) return report;

    const ss = SpreadsheetApp.create('Báo cáo chấm công - ' + formatDate_(new Date()));
    const sheet = ss.getSheets()[0];
    const headers = ['Nhân viên', 'Cơ sở', 'Lớp', 'Check In', 'Check Out', 'Thời gian làm (phút)', 'Trạng thái'];
    sheet.appendRow(headers);
    report.data.forEach(function (r) {
      sheet.appendRow([
        r.employeeName, r.branchName, r.className,
        r.checkInTime ? new Date(r.checkInTime) : '',
        r.checkOutTime ? new Date(r.checkOutTime) : '',
        r.workingMinute, r.status
      ]);
    });
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.autoResizeColumns(1, headers.length);

    return ok_({ url: ss.getUrl() });
  } catch (e) {
    return fail_(e.message);
  }
}
