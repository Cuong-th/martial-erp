/**
 * branch.gs
 * Quản lý cơ sở (Admin CRUD) + logic xác định cơ sở theo GPS.
 * Không hardcode cơ sở nào — toàn bộ đọc từ Sheet Branches.
 */

/** Lấy danh sách cơ sở đang hoạt động (dùng cho dropdown, GPS match). */
function getActiveBranches_() {
  return readAll_(SHEET_NAMES.BRANCHES).filter(function (b) { return b.Status === 'Active'; });
}

/** API: HLV/Admin lấy danh sách cơ sở (đã đăng nhập là được xem). */
function getBranches(token) {
  try {
    requireLogin_(token);
    return ok_(readAll_(SHEET_NAMES.BRANCHES));
  } catch (e) {
    return fail_(e.message);
  }
}

/**
 * Lõi nghiệp vụ quan trọng nhất của Sprint 1:
 * Xác định cơ sở theo GPS hiện tại của HLV.
 * Trả về cơ sở gần nhất NẰM TRONG bán kính cho phép, hoặc null.
 */
function detectBranchByGPS(token, lat, lng) {
  try {
    requireLogin_(token);
    const branches = getActiveBranches_();
    let best = null;
    let bestDistance = Infinity;

    branches.forEach(function (b) {
      const distance = gpsDistanceMeters_(lat, lng, Number(b.Lat), Number(b.Lng));
      if (distance <= Number(b.RadiusMeters) && distance < bestDistance) {
        best = b;
        bestDistance = distance;
      }
    });

    if (!best) return ok_({ inRange: false });

    return ok_({
      inRange: true,
      branchId: best.BranchID,
      branchName: best.Name,
      distanceMeters: Math.round(bestDistance)
    });
  } catch (e) {
    return fail_(e.message);
  }
}

/** Admin: tạo cơ sở mới. */
function createBranch(token, payload) {
  try {
    requireAdmin_(token);
    if (!payload.name || payload.lat == null || payload.lng == null || !payload.radiusMeters) {
      return fail_('Thiếu thông tin bắt buộc (tên, GPS, bán kính).');
    }
    const lat = Number(payload.lat);
    const lng = Number(payload.lng);
    const radiusMeters = Number(payload.radiusMeters);
    if (isNaN(lat) || isNaN(lng) || isNaN(radiusMeters)) {
      return fail_('Tọa độ hoặc bán kính không hợp lệ.');
    }
    const id = generateId_('BR');
    getSheet_(SHEET_NAMES.BRANCHES).appendRow([
      id, payload.name, lat, lng, radiusMeters,
      payload.address || '', 'Active', new Date()
    ]);
    return ok_({ branchId: id });
  } catch (e) {
    return fail_(e.message);
  }
}

/** Admin: cập nhật cơ sở. */
function updateBranch(token, branchId, payload) {
  try {
    requireAdmin_(token);
    const branch = findOne_(SHEET_NAMES.BRANCHES, 'BranchID', branchId);
    if (!branch) return fail_('Không tìm thấy cơ sở.');
    const lat = payload.lat != null ? Number(payload.lat) : branch.Lat;
    const lng = payload.lng != null ? Number(payload.lng) : branch.Lng;
    const radiusMeters = payload.radiusMeters != null ? Number(payload.radiusMeters) : branch.RadiusMeters;
    if (isNaN(Number(lat)) || isNaN(Number(lng)) || isNaN(Number(radiusMeters))) {
      return fail_('Tọa độ hoặc bán kính không hợp lệ.');
    }
    updateRow_(SHEET_NAMES.BRANCHES, branch._row, {
      Name: payload.name != null ? payload.name : branch.Name,
      Lat: lat,
      Lng: lng,
      RadiusMeters: radiusMeters,
      Address: payload.address != null ? payload.address : branch.Address,
      Status: payload.status != null ? payload.status : branch.Status
    });
    return ok_(true);
  } catch (e) {
    return fail_(e.message);
  }
}

/** Admin: xoá (thực chất là vô hiệu hoá) cơ sở — không xoá dữ liệu lịch sử. */
function deleteBranch(token, branchId) {
  try {
    requireAdmin_(token);
    const branch = findOne_(SHEET_NAMES.BRANCHES, 'BranchID', branchId);
    if (!branch) return fail_('Không tìm thấy cơ sở.');
    updateRow_(SHEET_NAMES.BRANCHES, branch._row, { Status: 'Inactive' });
    return ok_(true);
  } catch (e) {
    return fail_(e.message);
  }
}
