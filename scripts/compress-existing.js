// scripts/compress-existing.js
// One-time (idempotent) compression of images already on disk under uploads/.
// Same policy as live uploads; allowRename:false because DB rows reference
// existing filenames (bmp stays .bmp, gif/avif skipped).
// Run: node scripts/compress-existing.js   (from server root, uploads/ relative)

const path = require("path");
const fs = require("fs");
const { compressOne } = require("../src/helpers/compress");

const ROOT = path.resolve(__dirname, "..", "uploads");

const FOLDERS = [
    "profile",
    "property/images",
    "property/floor-plans",
    "banner",
    "partners",
    "blog",
    "content/gallery"
];

const EXT_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".jfif": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".bmp": "image/bmp"
};

const fmt = (bytes) => {
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    return (bytes / 1024).toFixed(1) + " KB";
};

const walk = (dir, out = []) => {
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (entry.isFile()) out.push(full);
    }
    return out;
};

const main = async () => {
    let totalBefore = 0;
    let totalAfter = 0;
    let totalCompressed = 0;
    let totalSkipped = 0;

    console.log("Uploads root:", ROOT);
    for (const folder of FOLDERS) {
        const dir = path.join(ROOT, folder);
        const files = walk(dir);
        let before = 0;
        let after = 0;
        let compressed = 0;
        let skipped = 0;

        for (const full of files) {
            const ext = path.extname(full).toLowerCase();
            const mime = EXT_MIME[ext];
            if (!mime) { skipped++; continue; }

            const sizeBefore = fs.statSync(full).size;
            const file = {
                path: full,
                filename: path.basename(full),
                fieldname: "",
                mimetype: mime
            };
            let ok = false;
            try {
                ok = await compressOne(file, { allowRename: false });
            } catch (_) {
                ok = false;
            }
            const sizeAfter = fs.existsSync(full) ? fs.statSync(full).size : sizeBefore;

            before += sizeBefore;
            after += sizeAfter;
            if (ok) compressed++;
            else skipped++;
        }

        if (files.length) {
            console.log(
                `${folder}: ${files.length} files | compressed ${compressed} | kept ${skipped} | ${fmt(before)} -> ${fmt(after)} (saved ${fmt(before - after)})`
            );
        }
        totalBefore += before;
        totalAfter += after;
        totalCompressed += compressed;
        totalSkipped += skipped;
    }

    console.log("---");
    console.log(
        `TOTAL: compressed ${totalCompressed} | kept ${totalSkipped} | ${fmt(totalBefore)} -> ${fmt(totalAfter)} (saved ${fmt(totalBefore - totalAfter)})`
    );
};

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
