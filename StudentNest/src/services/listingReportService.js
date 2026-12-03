const pool = require('../config/db');
const { normalizeZambianMobile } = require('../utils/phone');

// Students can report a listing they think is a scam. Reports never hide a
// listing on their own: reporters' phone numbers aren't verified, so one person
// could otherwise make up a few numbers and take down a competitor. An admin
// reviews every report and decides. Listings that look urgent are marked so they
// are looked at first.
const REASONS = ['fake_listing', 'upfront_payment', 'misleading', 'impersonation', 'other'];
const URGENT_DISTINCT_REPORTERS = 3;
const URGENT_REASONS = ['upfront_payment'];
const MAX_DETAILS = 1000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const httpError = (status, message) => Object.assign(new Error(message), { status });

/** A student reports a listing. It goes to the admin queue; the listing stays as it is. */
const reportListing = async (propertyId, body = {}) => {
  if (!UUID_PATTERN.test(String(propertyId || ''))) throw httpError(404, 'Home not found');
  if (!REASONS.includes(body.reason)) throw httpError(400, 'Choose what is wrong with this listing');
  const details = typeof body.details === 'string' ? body.details.trim() : '';
  if (details.length > MAX_DETAILS) throw httpError(400, `Keep the details under ${MAX_DETAILS} characters`);
  if (body.reason === 'other' && details.length < 10) throw httpError(400, 'Tell us a little about what is wrong');
  let phone = null;
  if (body.phone) {
    phone = normalizeZambianMobile(body.phone);
    if (!phone) throw httpError(400, 'Enter a valid Zambian phone number, or leave it blank');
  }

  const property = await pool.query('SELECT id FROM properties WHERE id = $1', [propertyId]);
  if (property.rows.length === 0) throw httpError(404, 'Home not found');

  try {
    await pool.query(
      `INSERT INTO listing_reports (property_id, reason, details, reporter_phone) VALUES ($1, $2, $3, $4)`,
      [propertyId, body.reason, details || null, phone]
    );
  } catch (err) {
    if (err.code === '23505') throw httpError(409, 'You have already reported this listing. Our team is looking into it.');
    throw err;
  }
};

/** Admin view: urgent listings first, then others with open reports, each with its reports. */
const listForAdmin = async () => {
  const result = await pool.query(
    `SELECT p.id AS property_id, p.title, p.address, p.is_approved, p.is_active, p.flagged_at,
            u.full_name AS landlord_name, u.phone AS landlord_phone,
            COUNT(*) FILTER (WHERE r.status = 'open')::int AS open_count,
            COUNT(DISTINCT r.reporter_phone) FILTER (WHERE r.status = 'open')::int AS distinct_reporters,
            (COUNT(DISTINCT r.reporter_phone) FILTER (WHERE r.status = 'open') >= $1
              OR BOOL_OR(r.status = 'open' AND r.reason = ANY($2::text[]))) AS urgent,
            MAX(r.created_at) AS last_reported_at,
            JSON_AGG(JSON_BUILD_OBJECT(
              'id', r.id, 'reason', r.reason, 'details', r.details, 'reporter_phone', r.reporter_phone,
              'status', r.status, 'resolution_note', r.resolution_note, 'created_at', r.created_at
            ) ORDER BY r.created_at DESC) AS reports
     FROM listing_reports r
     JOIN properties p ON p.id = r.property_id
     LEFT JOIN users u ON u.id = p.landlord_id
     GROUP BY p.id, u.full_name, u.phone
     ORDER BY (COUNT(*) FILTER (WHERE r.status = 'open') > 0) DESC,
              (COUNT(DISTINCT r.reporter_phone) FILTER (WHERE r.status = 'open') >= $1
                OR BOOL_OR(r.status = 'open' AND r.reason = ANY($2::text[]))) DESC,
              MAX(r.created_at) DESC
     LIMIT 300`,
    [URGENT_DISTINCT_REPORTERS, URGENT_REASONS]
  );
  return result.rows;
};

/**
 * Admin decision on a reported listing:
 *  - hide:      hide it from students while the admin checks; reports stay open
 *  - dismiss:   reports were unfounded; close them and show the listing again
 *  - take_down: close the reports; the listing is unpublished and must be
 *               re-approved (verified badge removed)
 */
const resolveReports = async (propertyId, action, note, adminId) => {
  if (!UUID_PATTERN.test(String(propertyId || ''))) throw httpError(404, 'Home not found');
  if (!['hide', 'dismiss', 'take_down'].includes(action)) throw httpError(400, 'Action must be hide, dismiss or take_down');
  const cleanNote = typeof note === 'string' && note.trim() ? note.trim().slice(0, 500) : null;

  let reportsClosed = 0;
  if (action !== 'hide') {
    const reports = await pool.query(
      `UPDATE listing_reports
       SET status = $2, resolution_note = $3, resolved_by = $4, resolved_at = NOW()
       WHERE property_id = $1 AND status = 'open'
       RETURNING id`,
      [propertyId, action === 'dismiss' ? 'dismissed' : 'resolved', cleanNote, adminId]
    );
    reportsClosed = reports.rows.length;
  }

  const property = await pool.query(
    {
      hide: `UPDATE properties SET flagged_at = COALESCE(flagged_at, NOW()), updated_at = NOW() WHERE id = $1 RETURNING id, title`,
      dismiss: `UPDATE properties SET flagged_at = NULL, updated_at = NOW() WHERE id = $1 RETURNING id, title`,
      take_down: `UPDATE properties
         SET is_approved = false, is_active = false, verified_at = NULL, flagged_at = NULL, updated_at = NOW()
         WHERE id = $1 RETURNING id, title`,
    }[action],
    [propertyId]
  );
  if (property.rows.length === 0) throw httpError(404, 'Home not found');
  return { property: property.rows[0], reportsClosed };
};

module.exports = { REASONS, URGENT_DISTINCT_REPORTERS, URGENT_REASONS, reportListing, listForAdmin, resolveReports };
