const db = require("../config/db");
const { propertyCode } = require("../helpers/common");

const executeQuery = async (sql, params = []) => {
    const [results] = await db.query(sql, params);
    return results;
};

// Coerce free-form price/area input to a number for the decimal columns.
// Handles: "6500000", "50,00,000", "65 Lakh", "1.24 Cr", "900-1100" (range -> first value).
// Unparseable -> null (columns are nullable; STRICT_TRANS_TABLES rejects raw text).
const toNum = (v) => {
    if (v == null) return null;
    const s = String(v).replace(/,/g, "").trim();
    if (!s) return null;
    const m = s.match(/(\d+(?:\.\d+)?)\s*(crore|cr|lakh|lac)?/i);
    if (!m) return null;
    let n = parseFloat(m[1]);
    const unit = (m[2] || "").toLowerCase();
    if (unit === "cr" || unit === "crore") n *= 10000000;
    else if (unit === "lakh" || unit === "lac") n *= 100000;
    return Number.isFinite(n) ? n : null;
};

class PropertyService {
    async getAllAmenities() { return await executeQuery("SELECT * FROM amenities WHERE status = 1"); }
    async getAllCategories() { return await executeQuery("SELECT * FROM property_categories WHERE status = 1"); }

    // Amenities admin management
    async getAllAmenitiesAdmin() {
        return await executeQuery(
            `SELECT a.*, (SELECT COUNT(*) FROM property_amenities pa WHERE pa.amenity_id = a.id) AS usage_count
             FROM amenities a ORDER BY a.id ASC`
        );
    }

    async createAmenity(name) {
        const result = await executeQuery("INSERT INTO amenities (amenity_name, status) VALUES (?,1)", [name]);
        return result.insertId;
    }

    async updateAmenity(id, data) {
        return await executeQuery(
            "UPDATE amenities SET amenity_name=?, status=? WHERE id=?",
            [data.amenity_name, data.status, id]
        );
    }

    async countAmenityUsage(id) {
        const rows = await executeQuery("SELECT COUNT(*) AS cnt FROM property_amenities WHERE amenity_id=?", [id]);
        return rows[0] ? rows[0].cnt : 0;
    }

    async deleteAmenity(id) {
        return await executeQuery("DELETE FROM amenities WHERE id=?", [id]);
    }

    async getCityStats() {
        return await executeQuery(
            `SELECT city, COUNT(*) AS count FROM properties
             WHERE property_status='Approved' AND city IS NOT NULL AND city != ''
             GROUP BY city ORDER BY count DESC LIMIT 12`
        );
    }

    // Attach property_images (root-relative paths) to property rows
    async attachImages(list) {
        if (!Array.isArray(list) || list.length === 0) return list;
        const ids = list.map((p) => p.id).filter((id) => id != null);
        if (ids.length === 0) return list;
        const rows = await executeQuery(
            `SELECT property_id, image FROM property_images WHERE property_id IN (${ids.map(() => "?").join(",")}) ORDER BY id ASC`,
            ids
        );
        const map = new Map();
        for (const r of rows) {
            if (!map.has(r.property_id)) map.set(r.property_id, []);
            map.get(r.property_id).push(`/uploads/property/images/${r.image}`);
        }
        return list.map((p) => ({ ...p, images: map.get(p.id) || [] }));
    }

    async attachImage(property) {
        if (!property) return property;
        const withImages = await this.attachImages([property]);
        return withImages[0];
    }

    async attachFloorPlans(property) {
        if (!property) return property;
        const rows = await executeQuery(
            "SELECT image FROM property_floor_plans WHERE property_id=? ORDER BY id ASC",
            [property.id]
        );
        let plans = rows.map((r) => `/uploads/property/floor-plans/${r.image}`);
        if (plans.length === 0 && property.floor_plan) {
            plans = [`/uploads/property/floor-plans/${property.floor_plan}`];
        }
        return {
            ...property,
            floor_plans: plans,
            floor_plan_url: plans[0] || null,
        };
    }

    async attachFloorPlansList(list) {
        if (!Array.isArray(list) || list.length === 0) return list;
        const ids = list.map((p) => p.id).filter((id) => id != null);
        if (ids.length === 0) return list;
        const rows = await executeQuery(
            `SELECT property_id, image FROM property_floor_plans WHERE property_id IN (${ids.map(() => "?").join(",")}) ORDER BY id ASC`,
            ids
        );
        const map = new Map();
        for (const r of rows) {
            if (!map.has(r.property_id)) map.set(r.property_id, []);
            map.get(r.property_id).push(`/uploads/property/floor-plans/${r.image}`);
        }
        return list.map((p) => {
            let plans = map.get(p.id) || [];
            if (plans.length === 0 && p.floor_plan) {
                plans = [`/uploads/property/floor-plans/${p.floor_plan}`];
            }
            return { ...p, floor_plans: plans, floor_plan_url: plans[0] || null };
        });
    }

    async createProperty(data, userId, files, roleId) {
        const floorPlans = files && Array.isArray(files.floor_plan) ? files.floor_plan : [];
        const floorPlan = floorPlans[0] ? floorPlans[0].filename : null;
        // Poster category frozen at create time: form value wins, else map from user's role.
        const POSTER_TYPES = ["Owner", "Broker", "Developer"];
        const ROLE_POSTER = { 4: "Owner", 5: "Broker", 6: "Developer" };
        let posterType = POSTER_TYPES.includes(data.poster_type) ? data.poster_type : (ROLE_POSTER[Number(roleId)] || "Owner");
        const sql = `INSERT INTO properties (user_id, category_id, property_title, property_for, property_type, price, area, area_unit, bedroom, bathroom, balcony, parking, furnishing, ownership, construction_status, possession_date, description, address, city, state, country, pincode, latitude, longitude, floor_plan, poster_type, property_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Pending')`;
        const values = [userId, data.category_id, data.property_title, data.property_for, data.property_type, toNum(data.price), toNum(data.area), data.area_unit, data.bedroom || 0, data.bathroom || 0, data.balcony || 0, data.parking || 0, data.furnishing, data.ownership, data.construction_status, data.possession_date || null, data.description, data.address, data.city, data.state, data.country, data.pincode, data.latitude || null, data.longitude || null, floorPlan, posterType];
        const res = await executeQuery(sql, values);

        await executeQuery("INSERT INTO property_verification (property_id) VALUES (?)", [res.insertId]);
        if (files && files.property_images) {
            for (let f of files.property_images) await executeQuery("INSERT INTO property_images (property_id, image) VALUES (?,?)", [res.insertId, f.filename]);
        }
        for (let f of floorPlans) {
            await executeQuery("INSERT INTO property_floor_plans (property_id, image) VALUES (?,?)", [res.insertId, f.filename]);
        }

        // Persist selected amenities (JSON array string from the form)
        if (data.amenities) {
            try {
                const amenityIds = JSON.parse(data.amenities);
                if (Array.isArray(amenityIds)) {
                    for (const rawId of amenityIds) {
                        const amenityId = parseInt(rawId, 10);
                        if (amenityId) await executeQuery("INSERT INTO property_amenities (property_id, amenity_id) VALUES (?,?)", [res.insertId, amenityId]);
                    }
                }
            } catch (e) { /* ignore malformed amenities payload */ }
        }

        // Log activity (guest posts have no user to attribute)
        if (userId) {
            try {
                const activityService = require("./activity.service");
                await activityService.logActivity(userId, "PROPERTY_CREATED", "property", res.insertId, `New property "${data.property_title}" created`, null);
            } catch (e) { /* silent */ }
        }

        // Admin inbox — new property posted (fire-and-forget)
        try {
            const { notifyAdmin } = require("../utils/mailer");
            const price = data.price != null ? String(data.price) : "";
            const loc = [data.city, data.state].filter(Boolean).join(", ");
            await notifyAdmin({
                title: "New Property Posted",
                body: `A new listing was submitted for review.<br/><br/>
<strong>Title:</strong> ${data.property_title || "—"}<br/>
<strong>Type:</strong> ${data.property_type || "—"} ${data.property_for ? `(${data.property_for})` : ""}<br/>
<strong>Price:</strong> ${price || "—"}<br/>
<strong>Location:</strong> ${loc || data.address || "—"}<br/>
<strong>Poster:</strong> ${posterType}<br/>
 <strong>Property ID:</strong> ${propertyCode(res.insertId)}<br/><br/>
Status: Pending review in admin.`,
            });
        } catch (e) { /* silent */ }

        return res.insertId;
    }

    async updateProperty(id, data, user, files) {
        const fs = require("fs");
        const userId = user && user.id;
        const roleId = Number(user && user.role_id);
        const isAdmin = roleId === 1 || roleId === 2 || roleId === 3;

        const [[owned]] = await db.query("SELECT id, user_id, property_status FROM properties WHERE id=?", [id]);
        if (!owned) {
            const err = new Error("Property not found");
            err.status = 404;
            throw err;
        }
        if (!isAdmin && Number(owned.user_id) !== Number(userId)) {
            const err = new Error("You are not authorized to update this property");
            err.status = 403;
            throw err;
        }
        // Strict lock: once Approved, only admins may edit.
        if (!isAdmin && owned.property_status === "Approved") {
            const err = new Error("Approved properties can only be edited by admin");
            err.status = 403;
            throw err;
        }

        const newFloorPlans = files && Array.isArray(files.floor_plan) ? files.floor_plan : [];
        const existingRows = await executeQuery(
            "SELECT image FROM property_floor_plans WHERE property_id=? ORDER BY id ASC",
            [id]
        );
        let existingImages = existingRows.map((r) => r.image);
        if (existingImages.length === 0) {
            const [[legacy]] = await db.query("SELECT floor_plan FROM properties WHERE id=?", [id]);
            if (legacy && legacy.floor_plan) existingImages = [legacy.floor_plan];
        }

        const removeOldFloorPlans = (names) => {
            for (const name of names) {
                try { fs.unlinkSync(`uploads/property/floor-plans/${name}`); } catch (e) { /* ignore */ }
            }
        };

        const replaceFloorPlanRows = async (names) => {
            await executeQuery("DELETE FROM property_floor_plans WHERE property_id=?", [id]);
            for (const name of names) {
                await executeQuery(
                    "INSERT INTO property_floor_plans (property_id, image) VALUES (?,?)",
                    [id, name]
                );
            }
        };

        let floorPlan;
        if (newFloorPlans.length > 0) {
            const names = newFloorPlans.map((f) => f.filename);
            removeOldFloorPlans(existingImages);
            await replaceFloorPlanRows(names);
            floorPlan = names[0];
        } else if (data.remove_floor_plan === "1" || data.remove_floor_plan === "true") {
            removeOldFloorPlans(existingImages);
            await executeQuery("DELETE FROM property_floor_plans WHERE property_id=?", [id]);
            floorPlan = null;
        } else if (data.floor_plan !== undefined && data.floor_plan !== null && String(data.floor_plan).trim() !== "") {
            const names = String(data.floor_plan)
                .split(",")
                .map((s) => String(s).split("/").pop().trim())
                .filter(Boolean);
            const toRemove = existingImages.filter((img) => !names.includes(img));
            removeOldFloorPlans(toRemove);
            await replaceFloorPlanRows(names);
            floorPlan = names[0] || null;
        } else {
            if (existingRows.length === 0 && existingImages.length > 0) {
                await replaceFloorPlanRows(existingImages);
            }
            floorPlan = existingImages[0] || null;
        }

        const where = isAdmin ? "id=?" : "id=? AND user_id=?";
        const whereParams = isAdmin ? [id] : [id, userId];
        const sql = `UPDATE properties SET category_id=?, property_title=?, property_for=?, property_type=?, price=?, area=?, area_unit=?, bedroom=?, bathroom=?, balcony=?, parking=?, furnishing=?, ownership=?, construction_status=?, possession_date=?, description=?, address=?, city=?, state=?, country=?, pincode=?, latitude=?, longitude=?, floor_plan=? WHERE ${where}`;
        const result = await executeQuery(sql, [data.category_id, data.property_title, data.property_for, data.property_type, toNum(data.price), toNum(data.area), data.area_unit, data.bedroom || 0, data.bathroom || 0, data.balcony || 0, data.parking || 0, data.furnishing, data.ownership, data.construction_status, data.possession_date || null, data.description, data.address, data.city, data.state, data.country, data.pincode, data.latitude || null, data.longitude || null, floorPlan, ...whereParams]);
        if (!result.affectedRows) {
            const err = new Error("You are not authorized to update this property");
            err.status = 403;
            throw err;
        }

        // Home section placement (Featured/Popular + position) — admin only.
        if (isAdmin && (data.featured !== undefined || data.featured_order !== undefined || data.popular !== undefined || data.popular_order !== undefined)) {
            const fields = [];
            const values = [];
            if (data.featured !== undefined) { fields.push("featured=?"); values.push(Number(data.featured) ? 1 : 0); }
            if (data.featured_order !== undefined) { fields.push("featured_order=?"); values.push(Math.max(0, parseInt(data.featured_order, 10) || 0)); }
            if (data.popular !== undefined) { fields.push("popular=?"); values.push(Number(data.popular) ? 1 : 0); }
            if (data.popular_order !== undefined) { fields.push("popular_order=?"); values.push(Math.max(0, parseInt(data.popular_order, 10) || 0)); }
            if (fields.length) await executeQuery(`UPDATE properties SET ${fields.join(", ")} WHERE id=?`, [...values, id]);
        }

        if (files && files.property_images) {
            for (let f of files.property_images) await executeQuery("INSERT INTO property_images (property_id, image) VALUES (?,?)", [id, f.filename]);
        }
        // Optional: purge images listed in data.deleted_images (comma-separated filenames or JSON array)
        if (data.deleted_images) {
            let deleted = [];
            try {
                deleted = typeof data.deleted_images === "string" ? JSON.parse(data.deleted_images) : data.deleted_images;
            } catch (e) { deleted = String(data.deleted_images).split(",").filter(Boolean); }
            if (Array.isArray(deleted)) {
                for (const name of deleted) {
                    const base = String(name).split("/").pop();
                    if (!base) continue;
                    await executeQuery("DELETE FROM property_images WHERE property_id=? AND image=?", [id, base]);
                    try { fs.unlinkSync(`uploads/property/images/${base}`); } catch (e) { /* ignore */ }
                }
            }
        }

        // Replace amenities when the client sends an amenities payload (JSON array string)
        if (data.amenities !== undefined && data.amenities !== null && String(data.amenities).trim() !== "") {
            try {
                const amenityIds = JSON.parse(data.amenities);
                if (Array.isArray(amenityIds)) {
                    await executeQuery("DELETE FROM property_amenities WHERE property_id=?", [id]);
                    for (const rawId of amenityIds) {
                        const amenityId = parseInt(rawId, 10);
                        if (amenityId) {
                            await executeQuery(
                                "INSERT INTO property_amenities (property_id, amenity_id) VALUES (?,?)",
                                [id, amenityId]
                            );
                        }
                    }
                }
            } catch (e) { /* ignore malformed amenities payload */ }
        }

        // Point 4 (Option C): Approved is admin-only (locked above). Non-admin edits of
        // Pending/Rejected re-enter the review queue and admins are notified to re-approve.
        // Admin edits keep the current review state.
        if (!isAdmin) {
            await executeQuery("UPDATE properties SET property_status='Pending' WHERE id=?", [id]);
            await executeQuery(
                `UPDATE property_verification
                 SET admin_a_status='Pending', admin_b_status='Pending', super_admin_status='Pending'
                 WHERE property_id=?`,
                [id]
            );
            try {
                const notificationService = require("./notification.service");
                await notificationService.notifyAdmins(
                    "RE_APPROVAL",
                    "Property Re-approval Required",
                    `"${data.property_title}" was edited by its owner and needs re-approval.`,
                    "property",
                    id
                );
            } catch (e) { /* silent */ }
        }

        try {
            const activityService = require("./activity.service");
            await activityService.logActivity(
                userId,
                "PROPERTY_UPDATED",
                "property",
                id,
                `Property updated: "${data.property_title}"`,
                null
            );
        } catch (e) { /* silent */ }

        return result;
    }

    async deleteProperty(id, userId) {
        const conn = await db.getConnection();
        let filesToRemove = [];
        try {
            await conn.beginTransaction();
            const [owned] = await conn.query("SELECT id FROM properties WHERE id=? AND user_id=?", [id, userId]);
            if (owned.length === 0) {
                await conn.rollback();
                return 0;
            }
            // Collect physical files before removing rows
            const [imgRows] = await conn.query("SELECT image FROM property_images WHERE property_id=?", [id]);
            const [fpRows] = await conn.query("SELECT image FROM property_floor_plans WHERE property_id=?", [id]);
            const [propRows] = await conn.query("SELECT floor_plan FROM properties WHERE id=?", [id]);
            filesToRemove = imgRows.map((r) => `uploads/property/images/${r.image}`);
            for (const r of fpRows) filesToRemove.push(`uploads/property/floor-plans/${r.image}`);
            if (propRows[0] && propRows[0].floor_plan) {
                const legacy = `uploads/property/floor-plans/${propRows[0].floor_plan}`;
                if (!filesToRemove.includes(legacy)) filesToRemove.push(legacy);
            }

            // Remove child rows first — several FKs block a direct parent delete
            const childTables = ["buyer_interest", "deals", "property_amenities", "property_documents", "property_floor_plans", "property_images", "property_verification", "site_visits", "user_wishlist"];
            for (const table of childTables) {
                await conn.query(`DELETE FROM ${table} WHERE property_id=?`, [id]);
            }
            const [res] = await conn.query("DELETE FROM properties WHERE id=?", [id]);
            await conn.commit();

            // Best-effort cleanup of uploaded files (outside the transaction)
            const fs = require("fs");
            for (const file of filesToRemove) {
                try { fs.unlinkSync(file); } catch (e) { /* ignore missing files */ }
            }
            return res.affectedRows;
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }
    async getProperties(query = {}) {
        const hasPaging =
            query.page !== undefined ||
            query.limit !== undefined ||
            query.search !== undefined ||
            query.status !== undefined ||
            query.city !== undefined ||
            query.user_id !== undefined;

        const search = String(query.search || "").trim();
        const status = String(query.status || "").trim();
        const city = String(query.city || "").trim();
        const userId = parseInt(query.user_id, 10);

        const where = [];
        const params = [];

        if (search) {
            // Accept EMR-00001 / PROP-123 / plain numbers as property-id search
            const idSearch = search.replace(/^(?:emr|prop)-?#?/i, "");
            const idNum = /^\d+$/.test(idSearch) ? parseInt(idSearch, 10) : null;
            where.push(
                idNum !== null
                    ? "(p.property_title LIKE ? OR p.city LIKE ? OR p.state LIKE ? OR p.address LIKE ? OR p.property_type LIKE ? OR p.id = ?)"
                    : "(p.property_title LIKE ? OR p.city LIKE ? OR p.state LIKE ? OR p.address LIKE ? OR p.property_type LIKE ?)"
            );
            const like = `%${search}%`;
            params.push(like, like, like, like, like);
            if (idNum !== null) params.push(idNum);
        }
        if (status === "Approved") {
            where.push("p.property_status IN ('Approved','Available')");
        } else if (status === "Rejected") {
            where.push("p.property_status = 'Rejected'");
        } else if (status === "Pending") {
            where.push(
                "(p.property_status IS NULL OR p.property_status NOT IN ('Approved','Available','Rejected'))"
            );
        }
        if (city) {
            where.push("p.city = ?");
            params.push(city);
        }
        if (Number.isInteger(userId)) {
            where.push("p.user_id = ?");
            params.push(userId);
        }
        const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

        const base = `
        FROM properties p
        LEFT JOIN property_verification pv ON p.id = pv.property_id
        LEFT JOIN users u ON u.id = p.user_id
        LEFT JOIN roles r ON r.id = u.role_id
    `;
        const select = `
        SELECT 
            p.*,
            u.full_name AS poster_name,
            u.mobile AS poster_phone,
            r.role_name AS poster_role,
            pv.admin_a_status,
            pv.admin_b_status,
            pv.super_admin_status,
            pv.admin_a_comment,
            pv.admin_b_comment,
            pv.super_admin_comment
    `;

        if (!hasPaging) {
            return await executeQuery(
                `${select} ${base} ${whereSql} ORDER BY p.created_at DESC`,
                params
            );
        }

        const page = Math.max(1, parseInt(query.page, 10) || 1);
        const limit = Math.min(5000, Math.max(1, parseInt(query.limit, 10) || 10));
        const offset = (page - 1) * limit;

        const rows = await executeQuery(
            `${select} ${base} ${whereSql} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        // Meta counts respect the base filters (search/city/owner) but not the
        // status pill, so pills always show the full breakdown for the current slice.
        const baseWhere = [];
        const baseParams = [];
        if (search) {
            baseWhere.push(
                "(p.property_title LIKE ? OR p.city LIKE ? OR p.state LIKE ? OR p.address LIKE ? OR p.property_type LIKE ? OR CAST(p.id AS CHAR) = ?)"
            );
            const like = `%${search}%`;
            baseParams.push(like, like, like, like, like, search);
        }
        if (city) {
            baseWhere.push("p.city = ?");
            baseParams.push(city);
        }
        if (Number.isInteger(userId)) {
            baseWhere.push("p.user_id = ?");
            baseParams.push(userId);
        }
        const baseWhereSql = baseWhere.length ? `WHERE ${baseWhere.join(" AND ")}` : "";

        const [countRows] = await db.query(
            `SELECT 
                COUNT(*) AS total,
                COALESCE(SUM(p.property_status IN ('Approved','Available')), 0) AS approved,
                COALESCE(SUM(p.property_status = 'Rejected'), 0) AS rejected,
                COALESCE(SUM(CASE WHEN p.price REGEXP '^[0-9]+([.][0-9]+)?$' THEN CAST(p.price AS DECIMAL(18,2)) ELSE 0 END), 0) AS value
             FROM properties p ${baseWhereSql}`,
            baseParams
        );
        const counts = countRows[0] || {};
        const total = Number(counts.total) || 0;
        const approved = Number(counts.approved) || 0;
        const rejected = Number(counts.rejected) || 0;

        const cityRows = await executeQuery(
            "SELECT DISTINCT city FROM properties WHERE city IS NOT NULL AND city <> '' ORDER BY city ASC"
        );

        return {
            rows,
            meta: {
                total,
                page,
                limit,
                approved,
                pending: Math.max(0, total - approved - rejected),
                rejected,
                value: Number(counts.value) || 0,
                cities: cityRows.map((c) => c.city),
            },
        };
    }
    async attachAmenities(property) {
        if (!property) return property;
        const rows = await executeQuery(
            `SELECT pa.amenity_id, a.amenity_name
             FROM property_amenities pa
             JOIN amenities a ON a.id = pa.amenity_id
             WHERE pa.property_id = ?
             ORDER BY a.amenity_name ASC`,
            [property.id]
        );
        return {
            ...property,
            amenities: rows.map((r) => ({ id: r.amenity_id, amenity_name: r.amenity_name })),
            amenity_ids: rows.map((r) => r.amenity_id),
        };
    }

    async getPropertyById(id) {
        const res = await executeQuery(
            `SELECT p.*, u.full_name AS poster_name, u.mobile AS poster_phone, u.email AS poster_email
             FROM properties p
             LEFT JOIN users u ON u.id = p.user_id
             WHERE p.id=?`,
            [id]
        );
        const withImages = await this.attachImage(res[0] || null);
        const withPlans = await this.attachFloorPlans(withImages);
        return await this.attachAmenities(withPlans);
    }
    async getMyProperties(userId) {
        const list = await this.attachImages(await executeQuery("SELECT * FROM properties WHERE user_id=?", [userId]));
        return await this.attachFloorPlansList(list);
    }

    // English filler tokens users type in chat — not meaningful for matching
    _searchStopwords() {
        return new Set([
            "a", "an", "the", "in", "on", "at", "to", "for", "of", "and", "or",
            "is", "are", "was", "were", "be", "been", "with", "by", "from",
            "near", "around", "into", "my", "me", "i", "we", "our", "you",
            "your", "this", "that", "these", "those", "it", "its", "as", "if",
            "so", "than", "then", "too", "very", "can", "will", "just", "not",
            "no", "do", "does", "did", "has", "have", "had", "what", "which",
            "who", "whom", "how", "when", "where", "why", "all", "any", "some",
            "please", "show", "find", "get", "give", "want", "need", "looking",
            "search", "property", "properties", "flat", "flats", "home", "homes",
            "house", "houses", "appartment", "apartment", "apartments",
        ]);
    }

    // Shared haystack for chat search + browse keyword filter
    _searchHaystack(p, categoryNameById) {
        return [
            p.id != null ? `prop-${p.id}` : "",
            p.property_title,
            p.description,
            p.address,
            p.city,
            p.state,
            p.pincode,
            p.property_type,
            p.property_for,
            p.furnishing,
            p.construction_status,
            p.bedroom != null ? `${p.bedroom} bhk` : "",
            p.bedroom != null ? String(p.bedroom) : "",
            categoryNameById[Number(p.category_id)] || "",
        ]
            .map((v) => String(v || "").toLowerCase())
            .join(" ");
    }

    // Chat keyword → meaningful tokens (stopwords out; "3 bhk" keeps "3"+"bhk")
    _searchTokens(keyword) {
        const stopwords = this._searchStopwords();
        return String(keyword || "")
            .toLowerCase()
            // Non-ASCII (Bengali etc.) → space so "Kolkata-তে" becomes "kolkata"
            .replace(/[^\x20-\x7E]+/g, " ")
            // "2bhk" → "2 bhk", "ready-to-move" → "ready to move"
            .replace(/([a-z])(\d)/g, "$1 $2")
            .replace(/(\d)([a-z])/g, "$1 $2")
            .replace(/[-_/]+/g, " ")
            .split(/\s+/)
            .map((t) => t.replace(/[^a-z0-9+#.]/g, "").replace(/^\.+|\.+$/g, ""))
            .filter((t) => t && !stopwords.has(t));
    }

    async searchProperty(keyword) {
        const kw = String(keyword || "").trim().toLowerCase();
        if (!kw) return [];
        const tokens = this._searchTokens(kw);
        if (!tokens.length) return [];
        const rows = await this.attachImages(
            await executeQuery("SELECT * FROM properties WHERE property_status='Approved'")
        );
        let categoryNameById = {};
        try {
            const cats = await executeQuery("SELECT id, category_name FROM property_categories");
            for (const c of cats) categoryNameById[Number(c.id)] = String(c.category_name || "");
        } catch {
            categoryNameById = {};
        }

        // Property ID search ("123", "prop-123", "#PROP-123", "EMR-00001", "emr-1")
        const idMatch = kw.match(/(?:emr|prop)-?#?(\d+)$/);
        if (idMatch) {
            const byId = rows.filter((p) => Number(p.id) === Number(idMatch[1]));
            if (byId.length) return byId;
        }

        const scored = rows.map((p) => {
            const text = this._searchHaystack(p, categoryNameById);
            // Every meaningful token must appear (phrase + multi-word friendly)
            if (tokens.every((t) => text.includes(t))) {
                return { p, score: 100 + tokens.length };
            }
            // Partial: how many tokens matched — rank by coverage
            const hits = tokens.filter((t) => text.includes(t)).length;
            // Require at least half the tokens (min 1) so noise stays out
            const minHits = Math.max(1, Math.ceil(tokens.length / 2));
            if (hits >= minHits) {
                return { p, score: hits * 10 };
            }
            return null;
        });

        return scored
            .filter(Boolean)
            .sort((a, b) => b.score - a.score || (b.p.view_count || 0) - (a.p.view_count || 0))
            .map((x) => x.p);
    }

    async filterProperty(f) {
        let sql = "SELECT * FROM properties WHERE property_status='Approved'";
        let params = [];
        if (f.type) { sql += " AND property_type=?"; params.push(f.type); }
        if (f.city) { sql += " AND city=?"; params.push(f.city); }
        if (f.minPrice) { sql += " AND price>=?"; params.push(f.minPrice); }
        if (f.maxPrice) { sql += " AND price<=?"; params.push(f.maxPrice); }
        if (f.bedroom) { sql += " AND bedroom=?"; params.push(Number(f.bedroom)); }
        if (f.construction_status) { sql += " AND construction_status=?"; params.push(f.construction_status); }
        if (f.property_for) { sql += " AND property_for=?"; params.push(f.property_for); }
        let rows = await this.attachImages(await executeQuery(sql, params));

        // Keyword: token-AND match on the same chat haystack (strict, then relaxed)
        const tokens = this._searchTokens(f.keyword);
        if (tokens.length) {
            let cats = {};
            try {
                const catRows = await executeQuery("SELECT id, category_name FROM property_categories");
                for (const c of catRows) cats[Number(c.id)] = String(c.category_name || "");
            } catch { cats = {}; }
            const scored = rows.map((p) => {
                const text = this._searchHaystack(p, cats);
                if (tokens.every((t) => text.includes(t))) return { p, score: tokens.length };
                const hits = tokens.filter((t) => text.includes(t)).length;
                const minHits = Math.max(1, Math.ceil(tokens.length / 2));
                return hits >= minHits ? { p, score: hits } : null;
            }).filter(Boolean);
            rows = scored.sort((a, b) => b.score - a.score || (b.p.view_count || 0) - (a.p.view_count || 0)).map((x) => x.p);
        }
        return rows;
    }

    async getFeaturedProperties() { return await this.attachImages(await executeQuery("SELECT * FROM properties WHERE featured=1 AND property_status='Approved' ORDER BY featured_order ASC, id ASC")); }
    async getLatestProperties() { return await this.attachImages(await executeQuery("SELECT * FROM properties WHERE property_status='Approved' ORDER BY created_at DESC LIMIT 10")); }

    async getDashboardStats(userId) {
        const [total, approved, pending, rejected, inquiries] = await Promise.all([
            executeQuery("SELECT COUNT(*) as count FROM properties WHERE user_id=?", [userId]),
            executeQuery("SELECT COUNT(*) as count FROM properties WHERE user_id=? AND property_status='Approved'", [userId]),
            executeQuery("SELECT COUNT(*) as count FROM properties WHERE user_id=? AND property_status='Pending'", [userId]),
            executeQuery("SELECT COUNT(*) as count FROM properties WHERE user_id=? AND property_status='Rejected'", [userId]),
            executeQuery(
                "SELECT COUNT(*) as count FROM property_inquiries pi JOIN properties p ON pi.property_id=p.id WHERE p.user_id=?",
                [userId]
            ),
        ]);
        return {
            total: total[0].count,
            approved: approved[0].count,
            pending: pending[0].count,
            rejected: rejected[0].count,
            inquiries: inquiries[0].count,
        };
    }

    async addWishlist(userId, propertyId) { return await executeQuery("INSERT IGNORE INTO user_wishlist (user_id, property_id) VALUES (?,?)", [userId, propertyId]); }
    async removeWishlist(userId, propertyId) { return await executeQuery("DELETE FROM user_wishlist WHERE user_id=? AND property_id=?", [userId, propertyId]); }
    async getWishlist(userId) { return await this.attachImages(await executeQuery("SELECT p.* FROM properties p JOIN user_wishlist w ON p.id = w.property_id WHERE w.user_id=?", [userId])); }

    async addInterest(userId, propertyId, message, contact = {}) {
        const result = await executeQuery(
            "INSERT INTO property_inquiries (user_id, property_id, message, name, phone, email) VALUES (?,?,?,?,?,?)",
            [
                userId,
                propertyId,
                message,
                contact.name || null,
                contact.phone || null,
                contact.email || null,
            ]
        );

        const notificationService = require("./notification.service");

        // Notify property owner with the enquirer's direct contact details (point 8).
        try {
            const property = await this.getPropertyById(propertyId);
            if (property && property.user_id) {
                const buyer = await executeQuery("SELECT full_name, mobile, email FROM users WHERE id=?", [userId]);
                const buyerName = contact.name || (buyer[0] && buyer[0].full_name) || "A buyer";
                await notificationService.create(
                    property.user_id,
                    "INTEREST",
                    "New Interest in Your Property",
                    `${buyerName} is interested in "${property.property_title}".`,
                    "property",
                    propertyId
                );

                // Holder has no contact on file → tell the admins (point 8).
                const [[owner]] = await db.query("SELECT mobile FROM users WHERE id=?", [property.user_id]);
                if (!owner || !owner.mobile) {
                    await notificationService.notifyAdmins(
                        "INTEREST",
                        "Listed Owner Has No Contact",
                        `Enquiry on "${property.property_title}" but the posting holder has no phone number on file.`,
                        "property",
                        propertyId
                    );
                }
            }
        } catch (e) { /* silent */ }

        // Admin inbox — new property enquiry (fire-and-forget)
        try {
            const { notifyAdmin } = require("../utils/mailer");
            const propRow = await this.getPropertyById(propertyId);
            const propTitle = propRow && propRow.property_title ? propRow.property_title : propertyCode(propertyId);
            const enqName = contact.name || "A buyer";
            const enqPhone = contact.phone || "not provided";
            const enqEmail = contact.email || "not provided";
            const safeMsg = message ? String(message).replace(/</g, "&lt;") : "—";
            await notifyAdmin({
                title: "New Property Enquiry",
                body: `Someone is interested in a listing.<br/><br/>
<strong>Property:</strong> ${propTitle} (${propertyCode(propertyId)})<br/>
<strong>Name:</strong> ${enqName}<br/>
<strong>Phone:</strong> ${enqPhone}<br/>
<strong>Email:</strong> ${enqEmail}<br/>
<strong>Message:</strong> ${safeMsg}`,
            });
        } catch (e) { /* silent */ }

        // Admins see every new enquiry (point 7).
        try {
            const [[prop]] = await db.query("SELECT property_title FROM properties WHERE id=?", [propertyId]);
            await notificationService.notifyAdmins(
                "ENQUIRY",
                "New Property Enquiry",
                `New enquiry received for "${prop ? prop.property_title : propertyCode(propertyId)}".`,
                "property",
                propertyId
            );
        } catch (e) { /* silent */ }

        // Log activity
        try {
            const activityService = require("./activity.service");
            await activityService.logActivity(userId, "PROPERTY_INTEREST", "property", propertyId, `Buyer showed interest in property`, null);
        } catch (e) { /* silent */ }

        return result;
    }

    // Enquirer sees the holder's phone masked (xxxx2913); holder sees the
    // enquirer's full contact; admins get full details via /leads/interests.
    static maskPhone(phone) {
        if (!phone) return phone;
        const digits = String(phone);
        if (digits.length <= 4) return "xxxx";
        return `xxxx${digits.slice(-4)}`;
    }

    async getInterestsForUser(userId) {
        const rows = await executeQuery(
            `SELECT i.id, i.user_id AS sender_id, i.property_id, i.message, i.status, i.created_at,
                    i.name AS form_name, i.phone AS form_phone, i.email AS form_email,
                    p.property_title, p.price, p.property_for, p.property_type, p.city, p.address, p.state,
                    p.user_id AS owner_id,
                    CASE WHEN i.user_id = ? THEN 'sent' ELSE 'received' END AS direction,
                    COALESCE(i.name, s.full_name) AS sender_name,
                    COALESCE(i.phone, s.mobile) AS sender_mobile,
                    COALESCE(i.email, s.email) AS sender_email,
                    o.full_name AS owner_name, o.mobile AS owner_mobile, o.email AS owner_email
             FROM property_inquiries i
             JOIN properties p ON p.id = i.property_id
             LEFT JOIN users s ON s.id = i.user_id
             LEFT JOIN users o ON o.id = p.user_id
             WHERE i.user_id = ? OR p.user_id = ?
             ORDER BY i.created_at DESC`,
            [userId, userId, userId]
        );
        if (rows.length === 0) return [];
        const ids = [...new Set(rows.map((r) => r.property_id).filter((id) => id != null))];
        const imgRows = ids.length
            ? await executeQuery(
                `SELECT property_id, image FROM property_images WHERE property_id IN (${ids.map(() => "?").join(",")}) ORDER BY id ASC`,
                ids
            )
            : [];
        const map = new Map();
        for (const r of imgRows) {
            if (!map.has(r.property_id)) map.set(r.property_id, []);
            map.get(r.property_id).push(`/uploads/property/images/${r.image}`);
        }
        return rows.map((r) => ({
            ...r,
            owner_mobile: r.direction === "sent" ? PropertyService.maskPhone(r.owner_mobile) : r.owner_mobile,
            images: map.get(r.property_id) || [],
        }));
    }

    async removeInquiry(inquiryId, userId) {
        const rows = await executeQuery(
            `SELECT i.id, i.user_id AS sender_id, p.user_id AS owner_id
             FROM property_inquiries i JOIN properties p ON p.id = i.property_id WHERE i.id = ?`,
            [inquiryId]
        );
        if (!rows.length) throw new Error("Inquiry not found");
        if (Number(rows[0].sender_id) !== Number(userId) && Number(rows[0].owner_id) !== Number(userId)) throw new Error("You cannot remove this inquiry");
        await executeQuery("DELETE FROM property_inquiries WHERE id = ?", [inquiryId]);
        return { id: Number(inquiryId) };
    }

    async updateInquiryStatus(inquiryId, userId, status, roleId) {
        const allowed = ["New", "Contacted", "Converted", "Lost"];
        if (!allowed.includes(status)) throw new Error("Invalid status value");
        const rows = await executeQuery(
            `SELECT i.id, p.user_id AS owner_id FROM property_inquiries i JOIN properties p ON p.id = i.property_id WHERE i.id = ?`,
            [inquiryId]
        );
        if (!rows.length) throw new Error("Inquiry not found");
        const isAdmin = [1, 2, 3].includes(Number(roleId));
        if (!isAdmin && Number(rows[0].owner_id) !== Number(userId)) throw new Error("Only the property owner can update inquiry status");
        await executeQuery("UPDATE property_inquiries SET status = ? WHERE id = ?", [status, inquiryId]);
        return { id: Number(inquiryId), status };
    }

    // Admin: enquiries received on one property (name, phone, when)
    async getInquiriesForProperty(propertyId) {
        return await executeQuery(
            `SELECT pi.id,
                    COALESCE(pi.name, u.full_name) AS name,
                    COALESCE(pi.phone, u.mobile) AS phone,
                    COALESCE(pi.email, u.email) AS email,
                    u.profile_image AS buyer_profile_image,
                    pi.message, pi.status, pi.created_at
             FROM property_inquiries pi
             LEFT JOIN users u ON u.id = pi.user_id
             WHERE pi.property_id = ?
             ORDER BY pi.created_at DESC`,
            [propertyId]
        );
    }

    async updateVerificationStatus(propertyId, status, comment, user) {
        let verificationRows = await executeQuery(
            "SELECT * FROM property_verification WHERE property_id = ?",
            [propertyId]
        );

        if (verificationRows.length === 0) {
            await executeQuery(
                "INSERT INTO property_verification (property_id) VALUES (?)",
                [propertyId]
            );
            verificationRows = await executeQuery(
                "SELECT * FROM property_verification WHERE property_id = ?",
                [propertyId]
            );
        }

        const currentV = verificationRows[0];
        let adminAStatus = currentV.admin_a_status;
        let adminBStatus = currentV.admin_b_status;
        let superAdminStatus = currentV.super_admin_status;
        let adminAComment = currentV.admin_a_comment;
        let adminBComment = currentV.admin_b_comment;
        let superAdminComment = currentV.super_admin_comment;
        let adminAReviewedBy = currentV.admin_a_reviewed_by;
        let adminAReviewedAt = currentV.admin_a_reviewed_at;
        let adminBReviewedBy = currentV.admin_b_reviewed_by;
        let adminBReviewedAt = currentV.admin_b_reviewed_at;
        let superAdminReviewedBy = currentV.super_admin_reviewed_by;
        let superAdminReviewedAt = currentV.super_admin_reviewed_at;

        const roleId = Number(user.role_id);
        const now = new Date();

        if (roleId === 2) {
            adminAStatus = status;
            adminAComment = comment;
            adminAReviewedBy = user.id;
            adminAReviewedAt = now;
        } else if (roleId === 3) {
            adminBStatus = status;
            adminBComment = comment;
            adminBReviewedBy = user.id;
            adminBReviewedAt = now;
        } else if (roleId === 1) {
            superAdminStatus = status;
            superAdminComment = comment;
            superAdminReviewedBy = user.id;
            superAdminReviewedAt = now;
        }

        let globalPropertyStatus = 'Pending';

        if (roleId === 1) {
            // Super Admin — explicit decision is final (overrides consensus too).
            globalPropertyStatus = status;
        } else if (adminAStatus === 'Approved' && adminBStatus === 'Approved') {
            globalPropertyStatus = 'Approved';
        } else if (adminAStatus === 'Rejected' && adminBStatus === 'Rejected') {
            globalPropertyStatus = 'Rejected';
        } else if (
            (adminAStatus === 'Approved' && adminBStatus === 'Rejected') ||
            (adminAStatus === 'Rejected' && adminBStatus === 'Approved')
        ) {
            if (superAdminStatus === 'Approved') {
                globalPropertyStatus = 'Approved';
            } else if (superAdminStatus === 'Rejected') {
                globalPropertyStatus = 'Rejected';
            } else {
                globalPropertyStatus = 'Pending';
            }
        } else {
            globalPropertyStatus = 'Pending';
        }

        await executeQuery(
            `UPDATE property_verification 
         SET admin_a_status = ?, admin_a_comment = ?, admin_a_reviewed_by = ?, admin_a_reviewed_at = ?,
             admin_b_status = ?, admin_b_comment = ?, admin_b_reviewed_by = ?, admin_b_reviewed_at = ?,
             super_admin_status = ?, super_admin_comment = ?, super_admin_reviewed_by = ?, super_admin_reviewed_at = ?
         WHERE property_id = ?`,
            [adminAStatus, adminAComment, adminAReviewedBy, adminAReviewedAt, adminBStatus, adminBComment, adminBReviewedBy, adminBReviewedAt, superAdminStatus, superAdminComment, superAdminReviewedBy, superAdminReviewedAt, propertyId]
        );

        const [[statusRow]] = await db.query("SELECT property_status FROM properties WHERE id = ?", [propertyId]);
        const previousStatus = statusRow ? statusRow.property_status : null;

        await executeQuery(
            "UPDATE properties SET property_status = ? WHERE id = ?",
            [globalPropertyStatus, propertyId]
        );

        // Point 18 — automated email to the customer on final Approve / Reject.
        await this.sendStatusChangeNotifications(propertyId, globalPropertyStatus, previousStatus);

        // Log activity
        try {
            const activityService = require("./activity.service");
            await activityService.logActivity(
                user.id,
                `PROPERTY_${status.toUpperCase()}`,
                "property",
                propertyId,
                `Property ${status} by ${user.email || 'Admin'}`,
                null
            );
        } catch (e) { /* silent */ }

        return {
            property_status: globalPropertyStatus,
            verification: {
                admin_a_status: adminAStatus,
                admin_b_status: adminBStatus,
                super_admin_status: superAdminStatus
            }
        };
    }

    // Point 18 — automated email + in-app notify on final Approve / Reject.
    async sendStatusChangeNotifications(propertyId, newStatus, previousStatus) {
        if (
            previousStatus === newStatus ||
            (newStatus !== "Approved" && newStatus !== "Rejected")
        ) {
            return;
        }
        try {
            const [[prop]] = await db.query(
                `SELECT p.property_title, p.id, u.email, u.full_name
                 FROM properties p LEFT JOIN users u ON u.id = p.user_id
                 WHERE p.id = ?`,
                [propertyId]
            );
            const { sendMail, wrapTemplate } = require("../utils/mailer");
            const approved = newStatus === "Approved";
            const title = approved ? "Your Property Has Been Approved" : "Your Property Was Not Approved";
            const body = approved
                ? `Congratulations${prop && prop.full_name ? " " + prop.full_name : ""}! Your listing <strong>"${prop ? prop.property_title : ""}"</strong> (${propertyCode(propertyId)}) has been reviewed and is now live on Edge Realty.`
                : `Your listing <strong>"${prop ? prop.property_title : ""}"</strong> (${propertyCode(propertyId)}) was reviewed and could not be published. Please edit the details and resubmit, or contact support for help.`;
            if (prop && prop.email) {
                await sendMail({ to: prop.email, subject: title, html: wrapTemplate(title, body) });
            }
            const [[ownerRow]] = await db.query("SELECT user_id FROM properties WHERE id = ?", [propertyId]);
            if (ownerRow && ownerRow.user_id) {
                const notificationService = require("./notification.service");
                await notificationService.create(
                    ownerRow.user_id,
                    "PROPERTY_STATUS",
                    title,
                    body.replace(/<[^>]+>/g, ""),
                    "property",
                    propertyId
                );
            }
        } catch (e) { /* silent */ }
    }

    async changeStatus(id, status) {
        const [[prev]] = await db.query("SELECT property_status FROM properties WHERE id=?", [id]);
        const previousStatus = prev ? prev.property_status : null;
        await executeQuery("UPDATE properties SET property_status=? WHERE id=?", [status, id]);
        // Point 18 — super-admin direct status change also mails the owner.
        await this.sendStatusChangeNotifications(id, status, previousStatus);
    }
    async setFeatured(id, featured) { return await executeQuery("UPDATE properties SET featured=? WHERE id=?", [featured, id]); }

    // Super Admin's personal legal verification — independent of approval consensus.
    async setPropertyVerified(id, verified, user) {
        const flag = verified ? 1 : 0;
        await executeQuery(
            "UPDATE properties SET is_verified=?, verified_by=?, verified_at=? WHERE id=?",
            [flag, flag ? user.id : null, flag ? new Date() : null, id]
        );
        try {
            const activityService = require("./activity.service");
            await activityService.logActivity(
                user.id,
                flag ? "PROPERTY_VERIFY" : "PROPERTY_UNVERIFY",
                "property",
                Number(id),
                `${flag ? "Verified" : "Unverified"} property ${propertyCode(id)} (legal check) by ${user.email || "Super Admin"}`,
                null
            );
        } catch (e) { /* silent */ }
        return { id: Number(id), is_verified: flag };
    }
    async getPropertyList() { return await this.attachImages(await executeQuery("SELECT * FROM properties WHERE property_status = 'Approved' ORDER BY created_at DESC")); }
    async getPopularProperties() {
        // Admin's Popular selection (popular flag + popular_order) wins;
        // fill remaining slots with top-by-views so the strip stays lively (like Featured).
        const POPULAR_TARGET = 12;
        const [countRow] = await executeQuery(
            "SELECT COUNT(*) AS cnt FROM properties WHERE popular = 1 AND property_status = 'Approved'"
        );
        const cnt = Number(countRow?.cnt ?? 0);
        if (Number(cnt) > 0) {
            const flagged = await executeQuery(
                "SELECT * FROM properties WHERE popular = 1 AND property_status = 'Approved' ORDER BY popular_order ASC, view_count DESC, id ASC"
            );
            if (flagged.length >= POPULAR_TARGET) return await this.attachImages(flagged);
            const ids = flagged.map((p) => p.id);
            const fill = await executeQuery(
                `SELECT * FROM properties
                 WHERE property_status = 'Approved' AND id NOT IN (?)
                 ORDER BY view_count DESC, id ASC
                 LIMIT ${POPULAR_TARGET - flagged.length}`,
                [ids]
            );
            return await this.attachImages([...flagged, ...fill]);
        }
        return await this.attachImages(
            await executeQuery(
                "SELECT * FROM properties WHERE property_status = 'Approved' ORDER BY view_count DESC, id ASC LIMIT 12"
            )
        );
    }
    // Note 19 — admin rank-wise top properties by views (point 19)
    async getTopPropertiesByViews() {
        return await this.attachImages(
            await executeQuery("SELECT id, property_title, city, price, view_count, property_status, featured, created_at FROM properties WHERE property_status = 'Approved' ORDER BY view_count DESC, created_at DESC LIMIT 15")
        );
    }
    async incrementViews(id) { return await executeQuery("UPDATE properties SET view_count = view_count + 1 WHERE id = ?", [id]); }

    // Public browse feed — filters + sorting + pagination.
    // Returns top-level { listings, total, page, totalPages, limit }
    // (matches the payload shape the website PropertyList page reads).
    async browseProperties(q = {}) {
        const toArray = (v) => {
            if (v == null || v === "") return [];
            return (Array.isArray(v) ? v : String(v).split(","))
                .map((s) => String(s).trim())
                .filter(Boolean);
        };
        const toNum = (v) => {
            if (v == null || v === "") return null;
            const n = Number(v);
            return Number.isFinite(n) ? n : null;
        };

        let rows = await this.attachImages(
            await executeQuery("SELECT * FROM properties WHERE property_status='Approved'")
        );

        // category_id → category_name map (hero/sidebar send category names as propertyTypes)
        let categoryNameById = {};
        try {
            const cats = await executeQuery(
                "SELECT id, category_name FROM property_categories"
            );
            for (const c of cats) {
                categoryNameById[Number(c.id)] = String(c.category_name || "");
            }
        } catch {
            categoryNameById = {};
        }

        // --- keyword (chat + list page: stopwords + partial-match ranking) ---
        const keyword = String(q.keyword || q.search || "").trim().toLowerCase();
        if (keyword) {
            const tokens = this._searchTokens(keyword);
            const idMatch = keyword.match(/(?:emr|prop)-?#?(\d+)$/);
            if (idMatch) {
                const searchId = Number(idMatch[1]);
                const byId = rows.filter((p) => Number(p.id) === searchId);
                if (byId.length) rows = byId;
                else if (!tokens.length) rows = [];
            }
            if (tokens.length) {
                const minHits = Math.max(1, Math.ceil(tokens.length / 2));
                rows = rows
                    .map((p) => {
                        const text = this._searchHaystack(p, categoryNameById);
                        if (tokens.every((t) => text.includes(t))) {
                            return { p, score: 100 + tokens.length };
                        }
                        const hits = tokens.filter((t) => text.includes(t)).length;
                        return hits >= minHits ? { p, score: hits * 10 } : null;
                    })
                    .filter(Boolean)
                    .sort((a, b) => b.score - a.score || (b.p.view_count || 0) - (a.p.view_count || 0))
                    .map((x) => x.p);
            }
        }
        const location = String(q.location || q.city || "").trim().toLowerCase();
        if (location) {
            rows = rows.filter(
                (p) =>
                    String(p.address || "").toLowerCase().includes(location) ||
                    String(p.city || "").toLowerCase().includes(location) ||
                    String(p.state || "").toLowerCase().includes(location)
            );
        }

        // --- purpose (Sale / Rent) ---
        const purpose = String(q.listingType || q.purpose || "").trim();
        if (purpose) {
            rows = rows.filter((p) => {
                const pf = String(p.property_for || "");
                return pf === purpose || pf === "Sale/Rent" || pf.includes(purpose);
            });
        }

        // --- property types (category names like "Villa" OR raw property_type) ---
        const types = toArray(q.propertyTypes);
        if (types.length) {
            const typeIds = new Set();
            const typeNames = new Set();
            for (const t of types) {
                const tl = t.toLowerCase();
                typeNames.add(tl);
                for (const [id, name] of Object.entries(categoryNameById)) {
                    if (String(name).toLowerCase() === tl) typeIds.add(Number(id));
                }
            }
            rows = rows.filter((p) => {
                const catName = (categoryNameById[Number(p.category_id)] || "").toLowerCase();
                const pType = String(p.property_type || "").toLowerCase();
                return (
                    typeIds.has(Number(p.category_id)) ||
                    typeNames.has(catName) ||
                    typeNames.has(pType)
                );
            });
        } else if (q.type) {
            const tl = String(q.type).toLowerCase();
            const typeId = Object.entries(categoryNameById).find(
                ([, name]) => String(name).toLowerCase() === tl
            );
            rows = rows.filter((p) => {
                const catName = (categoryNameById[Number(p.category_id)] || "").toLowerCase();
                return (
                    String(p.property_type || "").toLowerCase() === tl ||
                    catName === tl ||
                    (typeId && Number(p.category_id) === Number(typeId[0]))
                );
            });
        }

        // --- bedrooms (["1","2","3","4+"] — 4+ means >= 4) ---
        const beds = toArray(q.bedrooms);
        if (beds.length) {
            rows = rows.filter((p) => {
                const b = Number(p.bedroom) || 0;
                return beds.some((opt) =>
                    opt.endsWith("+") ? b >= Number(opt.slice(0, -1)) : b === Number(opt)
                );
            });
        }

        // --- numeric ranges ---
        const minPrice = toNum(q.minPrice);
        const maxPrice = toNum(q.maxPrice);
        const minArea = toNum(q.minArea);
        const maxArea = toNum(q.maxArea);
        if (minPrice != null) rows = rows.filter((p) => Number(p.price) >= minPrice);
        if (maxPrice != null) rows = rows.filter((p) => Number(p.price) <= maxPrice);
        if (minArea != null) rows = rows.filter((p) => Number(p.area) >= minArea);
        if (maxArea != null) rows = rows.filter((p) => Number(p.area) <= maxArea);

        // --- listing status (e.g. New Launch) ---
        if (q.status) {
            rows = rows.filter(
                (p) =>
                    String(p.construction_status || "") === String(q.status) ||
                    String(p.property_status || "") === String(q.status)
            );
        }

        // --- sorting ---
        const sort = String(q.sort || "relevance");
        switch (sort) {
            case "price_low":
                rows = rows.slice().sort((a, b) => ((Number(a.price) || 0) - (Number(b.price) || 0)) * 1);
                break;
            case "price_high":
                rows = rows.slice().sort((a, b) => ((Number(a.price) || 0) - (Number(b.price) || 0)) * -1);
                break;
            case "area_high":
                rows = rows.slice().sort((a, b) => ((Number(a.area) || 0) - (Number(b.area) || 0)) * -1);
                break;
            case "newest":
                rows = rows.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
                break;
            default:
                // relevance — featured first, then newest
                rows = rows.slice().sort((a, b) => {
                    const f = (Number(b.featured) || 0) - (Number(a.featured) || 0);
                    if (f !== 0) return f;
                    return new Date(b.created_at) - new Date(a.created_at);
                });
        }

        // --- pagination ---
        const limit = Math.min(Math.max(toNum(q.limit) || 9, 1), 50);
        const totalPages = Math.max(Math.ceil(rows.length / limit), 1);
        const page = Math.min(Math.max(toNum(q.page) || 1, 1), totalPages);
        const start = (page - 1) * limit;

        return {
            listings: rows.slice(start, start + limit),
            total: rows.length,
            page,
            totalPages,
            limit,
        };
    }
}

module.exports = new PropertyService();