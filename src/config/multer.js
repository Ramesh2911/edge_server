const multer = require("multer");
const path = require("path");
const fs = require("fs");

const createFolder = (folder) => {

    if (!fs.existsSync(folder)) {

        fs.mkdirSync(folder, { recursive: true });

    }

};

const storage = multer.diskStorage({

    destination: (req, file, cb) => {

        let uploadPath = "uploads/temp";

        if (file.fieldname === "profile_image") {

            uploadPath = "uploads/profile";

        }

        if (file.fieldname === "property_images") {

            uploadPath = "uploads/property/images";

        }

        if (file.fieldname === "property_documents") {

            uploadPath = "uploads/property/documents";

        }

        if (file.fieldname === "floor_plan") {

            uploadPath = "uploads/property/floor-plans";

        }

        if (file.fieldname === "banner_image") {

            uploadPath = "uploads/banner";

        }

        if (file.fieldname === "partner_logo") {

            uploadPath = "uploads/partners";

        }

        if (file.fieldname === "blog_image") {

            uploadPath = "uploads/blog";

        }

        if (file.fieldname === "gallery_image") {

            uploadPath = "uploads/content/gallery";

        }

        createFolder(uploadPath);

        cb(null, uploadPath);

    },

    filename: (req, file, cb) => {

        const uniqueName =
            Date.now() +
            "-" +
            Math.round(Math.random() * 1E9) +
            path.extname(file.originalname);

        cb(null, uniqueName);

    }

});

const IMAGE_MIME_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
    "image/bmp",
]);

const IMAGE_EXTENSIONS = new Set([
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".avif",
    ".bmp",
    ".jfif",
]);

const DOCUMENT_MIME_TYPES = new Set([
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const DOCUMENT_EXTENSIONS = new Set([".pdf", ".doc", ".docx"]);

const HEIC_MIME_TYPES = new Set(["image/heic", "image/heif"]);
const HEIC_EXTENSIONS = new Set([".heic", ".heif"]);

const fileFilter = (req, file, cb) => {
    const mime = String(file.mimetype || "").toLowerCase();
    const extension = path.extname(file.originalname || "").toLowerCase();

    if (HEIC_MIME_TYPES.has(mime) || HEIC_EXTENSIONS.has(extension)) {
        return cb(
            new Error(
                "HEIC/HEIF images are not supported. Please save the photo as JPG or PNG and try again."
            )
        );
    }

    if (IMAGE_MIME_TYPES.has(mime) || IMAGE_EXTENSIONS.has(extension)) {
        return cb(null, true);
    }

    if (DOCUMENT_MIME_TYPES.has(mime) || DOCUMENT_EXTENSIONS.has(extension)) {
        return cb(null, true);
    }

    cb(
        new Error(
            "Unsupported file type. Allowed: JPG, PNG, WEBP, GIF, AVIF, BMP image; PDF, DOC, DOCX document."
        )
    );
};

const upload = multer({

    storage,

    limits: {

        fileSize: Number(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024,

        files: 40,

        fieldSize: 10 * 1024 * 1024

    },

    fileFilter

});

module.exports = upload;