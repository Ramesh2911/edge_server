const upload = require("../config/multer");
const response = require("../helpers/response");
const { compressUploadedFiles } = require("../helpers/compress");

// Shared multer callback: on error -> 400, otherwise compress saved images, then next.
const done = (req, res, next) => (err) => {

    if (err) {

        return response.error(
            res,
            err.message,
            400
        );

    }

    compressUploadedFiles(req, res, next);

};

/**
 * Property Upload
 */

const propertyUpload = (req, res, next) => {

    upload.fields([
        {
            name: "property_images",
            maxCount: 20
        },
        {
            name: "property_documents",
            maxCount: 10
        },
        {
            name: "floor_plan",
            maxCount: 10
        }
    ])(req, res, done(req, res, next));

};

/**
 * Profile Upload
 */

const profileUpload = (req, res, next) => {

    upload.single("profile_image")(req, res, done(req, res, next));

};

/**
 * Banner Upload
 */

const bannerUpload = (req, res, next) => {

    upload.single("banner_image")(req, res, done(req, res, next));

};

/**
 * Blog Upload
 */

const blogUpload = (req, res, next) => {

    upload.single("blog_image")(req, res, done(req, res, next));

};

/**
 * Partner Logo Upload (dynamic developer marquee)
 */

const partnerUpload = (req, res, next) => {

    upload.single("partner_logo")(req, res, done(req, res, next));

};

/**
 * Page-content gallery image upload (About page)
 */

const galleryUpload = (req, res, next) => {

    upload.array("gallery_image", 20)(req, res, done(req, res, next));

};

module.exports = {

    propertyUpload,

    profileUpload,

    bannerUpload,

    blogUpload,

    partnerUpload,

    galleryUpload

};
