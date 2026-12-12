const db = require("../config/db");

/**
 * Fetch users based on role_id along with their property count.
 * When page/limit/search/status is provided, returns { rows, meta } —
 * otherwise returns the full legacy array.
 */
const getUsersByRoleId = async (roleId, query = {}) => {
    const hasPaging =
        query.page !== undefined ||
        query.limit !== undefined ||
        query.search !== undefined ||
        query.status !== undefined;

    const search = String(query.search || "").trim();
    const like = `%${search}%`;
    const searchSql = search
        ? "AND (u.full_name LIKE ? OR u.email LIKE ? OR u.mobile LIKE ?)"
        : "";
    const searchParams = search ? [like, like, like] : [];

    const status = String(query.status || "").trim();
    let statusSql = "";
    let statusParams = [];
    if (status === "Active") {
        statusSql = "AND (u.status IS NULL OR u.status <> 0)";
    } else if (status === "Suspended") {
        statusSql = "AND u.status = 0";
    }

    const groupBy = "GROUP BY u.id, u.full_name, u.email, u.mobile";
    const orderBy = "ORDER BY u.full_name ASC";
    const cols = `
        u.id,
        u.full_name,
        u.email,
        u.mobile AS phone,
        u.company_name,
        u.city,
        CASE WHEN u.status = 0 THEN 'Suspended' ELSE 'Active' END AS status,
        u.is_verified,
        u.created_at,
        COUNT(p.id) AS total_properties
    `;

    if (!hasPaging) {
        const [rows] = await db.query(
            `SELECT ${cols}
             FROM users u
             LEFT JOIN properties p ON u.id = p.user_id
             WHERE u.role_id = ? ${searchSql} ${statusSql}
             ${groupBy}
             ${orderBy}`,
            [roleId, ...searchParams, ...statusParams]
        );
        return rows;
    }

    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(5000, Math.max(1, parseInt(query.limit, 10) || 10));
    const offset = (page - 1) * limit;

    const [countRows] = await db.query(
        `SELECT 
            COUNT(*) AS total,
            COALESCE(SUM(t.total_properties), 0) AS units,
            COALESCE(SUM(t.total_properties > 0), 0) AS withListings,
            COALESCE(SUM(t.is_suspended), 0) AS suspended
         FROM (
            SELECT u.id,
                   COUNT(p.id) AS total_properties,
                   CASE WHEN u.status = 0 THEN 1 ELSE 0 END AS is_suspended
            FROM users u
            LEFT JOIN properties p ON u.id = p.user_id
            WHERE u.role_id = ? ${searchSql} ${statusSql}
            GROUP BY u.id
         ) t`,
        [roleId, ...searchParams, ...statusParams]
    );
    const counts = countRows[0] || {};
    const total = Number(counts.total) || 0;
    const suspended = Number(counts.suspended) || 0;

    const [rows] = await db.query(
        `SELECT ${cols}
         FROM users u
         LEFT JOIN properties p ON u.id = p.user_id
         WHERE u.role_id = ? ${searchSql} ${statusSql}
         ${groupBy}
         ${orderBy}
         LIMIT ? OFFSET ?`,
        [roleId, ...searchParams, ...statusParams, limit, offset]
    );

    return {
        rows,
        meta: {
            total,
            page,
            limit,
            units: Number(counts.units) || 0,
            withListings: Number(counts.withListings) || 0,
            active: Math.max(0, total - suspended),
            suspended,
        },
    };
};

module.exports = {
    getUsersByRoleId
};
