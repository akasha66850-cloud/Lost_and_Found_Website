const MAX_LIMIT = 50;

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parsePositiveInt = (raw, name) => {
  if (!/^[0-9]+$/.test(String(raw).trim())) {
    return { error: `Invalid ${name} parameter` };
  }
  const num = Number.parseInt(raw, 10);
  if (num < 1) {
    return { error: `Invalid ${name} parameter` };
  }
  return { value: num };
};

const buildItemQuery = (query = {}) => {
  const filter = {};
  const andConditions = [];

  // Pagination
  const hasPagination = query.page !== undefined || query.limit !== undefined;
  let page = 1;
  let limit = 10;

  if (query.page !== undefined) {
    const parsedPage = parsePositiveInt(query.page, 'page');
    if (parsedPage.error) return { error: parsedPage.error };
    page = parsedPage.value;
  }

  if (query.limit !== undefined) {
    const parsedLimit = parsePositiveInt(query.limit, 'limit');
    if (parsedLimit.error) return { error: parsedLimit.error };
    limit = Math.min(parsedLimit.value, MAX_LIMIT);
  }

  // Type filter (lost | found)
  if (query.type !== undefined && query.type !== '') {
    const normalizedType = String(query.type).trim().toLowerCase();
    if (normalizedType === 'lost') {
      filter.type = 'Lost';
    } else if (normalizedType === 'found') {
      filter.type = 'Found';
    } else {
      return { error: 'Invalid type parameter. Must be lost or found' };
    }
  }

  // Status filter (open | claimed | returned); missing status counts as open
  if (query.status !== undefined && query.status !== '') {
    const normalizedStatus = String(query.status).trim().toLowerCase();
    if (normalizedStatus === 'open') {
      andConditions.push({
        $or: [{ status: 'open' }, { status: { $exists: false } }],
      });
    } else if (normalizedStatus === 'claimed' || normalizedStatus === 'returned') {
      filter.status = normalizedStatus;
    } else {
      return { error: 'Invalid status parameter. Must be open, claimed, or returned' };
    }
  }

  // Location partial match (escaped regex)
  if (query.location !== undefined && String(query.location).trim() !== '') {
    filter.location = new RegExp(escapeRegex(String(query.location).trim()), 'i');
  }

  // Date range filter on item.date
  const dateFilter = {};
  if (query.dateFrom !== undefined && String(query.dateFrom).trim() !== '') {
    const from = new Date(String(query.dateFrom).trim());
    if (Number.isNaN(from.getTime())) {
      return { error: 'Invalid dateFrom parameter' };
    }
    dateFilter.$gte = from;
  }
  if (query.dateTo !== undefined && String(query.dateTo).trim() !== '') {
    const rawTo = String(query.dateTo).trim();
    const to = new Date(rawTo);
    if (Number.isNaN(to.getTime())) {
      return { error: 'Invalid dateTo parameter' };
    }
    // Include the entire end day when a YYYY-MM-DD date is passed
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawTo)) {
      to.setUTCHours(23, 59, 59, 999);
    }
    dateFilter.$lte = to;
  }
  if (Object.keys(dateFilter).length > 0) {
    filter.date = dateFilter;
  }

  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  // Sort (newest | oldest)
  let sortOption = { createdAt: -1 };
  if (query.sort !== undefined && query.sort !== '') {
    const normalizedSort = String(query.sort).trim().toLowerCase();
    if (normalizedSort === 'newest') {
      sortOption = { createdAt: -1 };
    } else if (normalizedSort === 'oldest') {
      sortOption = { createdAt: 1 };
    } else {
      return { error: 'Invalid sort parameter. Must be newest or oldest' };
    }
  }

  return {
    filter,
    sortOption,
    pagination: { hasPagination, page, limit },
  };
};

module.exports = { buildItemQuery, escapeRegex };
