// helpers/compress.js
// Server-side image compression for every upload (single choke point).
// Keeps UI crisp: max-dimension caps are sized to how each image type is displayed.

const sharp = require("sharp");
const path = require("path");
const fs = require("fs");

const IMAGE_MIME_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/bmp"
]);

const KEEP_EXT = new Set([".jpg", ".jpeg", ".jfif", ".png", ".webp"]);

const SKIP_MIN_BYTES = 100 * 1024; // already small + within cap -> untouched

const DEFAULT_POLICY = { max: 1600, quality: 80 };

const getPolicy = (file) => {
    const field = String(file.fieldname || "").toLowerCase();
    const p = String(file.path || "").replace(/\\/g, "/").toLowerCase();

    if (field === "profile_image" || p.includes("/profile/")) {
        return { max: 512, quality: 85 };
    }
    if (field === "partner_logo" || p.includes("/partners/")) {
        return { max: 600, quality: 85 };
    }
    if (
        field === "property_images" || p.includes("/property/images/") ||
        field === "floor_plan" || p.includes("/property/floor-plans/")
    ) {
        return { max: 1800, quality: 80 };
    }
    return DEFAULT_POLICY; // banner / blog / gallery / unknown
};

/**
 * Compress one multer file in place.
 * Returns true if the file on disk was replaced.
 * Options:
 *   allowRename - when encoding forces a new extension (bmp -> .jpg), may rename
 *                 the stored filename (safe for new uploads, controllers read
 *                 filename AFTER this middleware runs). Bulk scripts pass false
 *                 because existing DB rows reference the old name.
 */
const compressOne = async (file, options = {}) => {
    const allowRename = options.allowRename !== false;
    try {
        if (!file || !file.filename || !file.path) return false;
        const mime = String(file.mimetype || "").toLowerCase();
        if (!IMAGE_MIME_TYPES.has(mime)) return false;

        const ext = path.extname(file.filename).toLowerCase();
        if (ext === ".gif" || ext === ".avif") return false; // animation / rare formats: skip

        const filePath = file.path;
        if (!fs.existsSync(filePath)) return false;
        const beforeSize = fs.statSync(filePath).size;

        const policy = getPolicy(file);
        const image = sharp(filePath, { failOn: "none" });
        const meta = await image.metadata();
        const w = meta.width || 0;
        const h = meta.height || 0;
        if (w && h && beforeSize < SKIP_MIN_BYTES && w <= policy.max && h <= policy.max) {
            return false; // already small and fits its slot
        }

        const tmpPath = filePath + ".tmp";
        let out = image
            .rotate() // EXIF auto-orient (phone photos) + strips metadata
            .resize({
                width: policy.max,
                height: policy.max,
                fit: "inside",
                withoutEnlargement: true
            });

        let targetExt = ext;
        if (ext === ".png") {
            out = out.png({ palette: true, quality: policy.quality, effort: 10, compressionLevel: 9 });
        } else if (ext === ".webp") {
            out = out.webp({ quality: policy.quality });
        } else if (ext === ".bmp") {
            out = out.jpeg({ quality: policy.quality, mozjpeg: true });
            targetExt = ".jpg";
        } else {
            out = out.jpeg({ quality: policy.quality, mozjpeg: true });
        }

        await out.toFile(tmpPath);
        const afterSize = fs.statSync(tmpPath).size;

        if (afterSize >= beforeSize) {
            try { fs.unlinkSync(tmpPath); } catch (_) { /* noop */ }
            return false; // no gain -> keep original bytes
        }

        let finalPath = filePath;
        let finalName = file.filename;
        if (targetExt !== ext) {
            if (!allowRename) {
                try { fs.unlinkSync(tmpPath); } catch (_) { /* noop */ }
                return false;
            }
            finalName = file.filename.slice(0, file.filename.length - ext.length) + targetExt;
            finalPath = path.join(path.dirname(filePath), finalName);
        }

        fs.renameSync(tmpPath, finalPath);
        file.filename = finalName;
        file.path = finalPath;
        file.size = afterSize;
        return true;
    } catch (_) {
        // Never fail the upload because of compression.
        try {
            const tmp = String(file && file.path ? file.path : "") + ".tmp";
            if (tmp && fs.existsSync(tmp)) fs.unlinkSync(tmp);
        } catch (_) { /* noop */ }
        return false;
    }
};

const collectFiles = (req) => {
    const files = [];
    if (req.file) files.push(req.file);
    const f = req.files;
    if (Array.isArray(f)) {
        files.push(...f);
    } else if (f && typeof f === "object") {
        for (const v of Object.values(f)) {
            if (Array.isArray(v)) files.push(...v);
            else if (v && v.filename) files.push(v);
        }
    }
    return files;
};

// Express middleware: runs after multer saved the files, before the controller.
const compressUploadedFiles = async (req, res, next) => {
    try {
        const files = collectFiles(req);
        if (files.length) {
            await Promise.all(files.map((f) => compressOne(f).catch(() => false)));
        }
    } catch (_) { /* noop */ }
    next();
};

module.exports = {
    compressOne,
    compressUploadedFiles
};
