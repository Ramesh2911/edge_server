const db = require("../config/db");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwtHelper = require("../helpers/jwt");
const response = require("../helpers/response");
const uploadHelper = require("../helpers/upload");
const fileDelete = require("../helpers/fileDelete");

// "+919876543210" / "919876543210" / "9876543210" -> "9876543210" (DB format)
function normalizeMobile(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    return digits;
}

class AuthService {

    // Register
    async register(body) {

        try {

            const {

                role_id,

                full_name,

                email,

                mobile,

                password,

                company_name,

                rera_number,

                address,

                city,

                state,

                country,

                pincode

            } = body;

            // ===============================
            // Check Email
            // ===============================

            const [emailExists] = await db.query(

                `SELECT id
                 FROM users
                 WHERE email = ?`,

                [email]

            );

            if (emailExists.length > 0) {

                return {

                    success: false,

                    status: 409,

                    message: "Email already exists."

                };

            }

            // ===============================
            // Check Mobile
            // ===============================

            const [mobileExists] = await db.query(

                `SELECT id
                 FROM users
                 WHERE mobile = ?`,

                [mobile]

            );

            if (mobileExists.length > 0) {

                return {

                    success: false,

                    status: 409,

                    message: "Mobile number already exists."

                };

            }

            // ===============================
            // Encrypt Password
            // ===============================

            const hashedPassword = await bcrypt.hash(

                password,

                10

            );

            // ===============================
            // Insert User
            // ===============================

            const [result] = await db.query(

                `INSERT INTO users (

                    role_id,

                    full_name,

                    email,

                    mobile,

                    password,

                    company_name,

                    rera_number,

                    address,

                    city,

                    state,

                    country,

                    pincode,

                    status,

                    is_verified

                )

                VALUES (

                    ?,?,?,?,?,?,?,?,?,?,?,?,1,1

                )`,

                [

                    role_id,

                    full_name,

                    email,

                    mobile,

                    hashedPassword,

                    company_name || null,

                    rera_number || null,

                    address || null,

                    city || null,

                    state || null,

                    country || null,

                    pincode || null

                ]

            );

            // ===============================
            // Get Created User
            // ===============================

            const [user] = await db.query(

                `SELECT

                    id,

                    role_id,

                    full_name,

                    email,

                    mobile,

                    company_name,

                    rera_number,

                    profile_image,

                    status,

                    is_verified

                FROM users

                WHERE id=?`,

                [

                    result.insertId

                ]

            );

            // ===============================
            // JWT Token
            // ===============================

            const token = jwtHelper.generateToken(

                user[0]

            );

            return {

                success: true,

                status: 201,

                message: "Registration Successful.",

                data: {

                    token,

                    user: user[0]

                }

            };

        }

        catch (error) {

            throw error;

        }

    }

    // Login
    async login(body) {
        try {
            const { email, mobile, password } = body;

            // 1. Safeguard against empty payloads
            if (!email && !mobile) {
                return {
                    success: false,
                    status: 400,
                    message: "Please provide an email or mobile number."
                };
            }

            // 2. Query dynamically handling fallback variables securely
            const [users] = await db.query(
                `SELECT
        u.id,
        u.role_id,
        r.role_name,
        u.full_name,
        u.email,
        u.mobile,
        u.password,
        u.profile_image,
        u.company_name,
        u.rera_number,
        u.status,
        u.is_verified
    FROM users u
    INNER JOIN roles r
        ON u.role_id = r.id
    WHERE
        (? IS NOT NULL AND u.email = ?)
        OR
        (? IS NOT NULL AND u.mobile = ?)
    LIMIT 1`,
                [email || null, email || null, mobile || null, mobile || null]
            );

            // 3. FIX: Uncomment and safely handle if database lookup fails
            if (!users || users.length === 0) {
                return {
                    success: false,
                    status: 401,
                    message: "Invalid Email/Mobile or Password."
                };
            }

            const user = users[0];

            // =============================
            // Account Status & Verification
            // =============================
            if (user.status !== 1) {
                return {
                    success: false,
                    status: 403,
                    message: "Your account has been deactivated."
                };
            }

            if (user.is_verified !== 1) {
                return {
                    success: false,
                    status: 403,
                    message: "Your account is not verified."
                };
            }

            // =============================
            // Password Match
            // =============================
            const match = await bcrypt.compare(password, user.password);
            if (!match) {
                return {
                    success: false,
                    status: 401,
                    message: "Invalid Email/Mobile or Password."
                };
            }

            // =============================
            // Update Last Login
            // =============================
            await db.query(
                `UPDATE users SET last_login = NOW() WHERE id = ?`,
                [user.id]
            );

            // Log login activity
            try {
                const activityService = require("./activity.service");
                await activityService.logActivity(user.id, "LOGIN", "user", user.id, `User ${user.email} logged in`, null);
            } catch (e) { /* silent */ }

            // =============================
            // Generate JWT Token
            // =============================
            const token = jwtHelper.generateToken({
                id: user.id,
                role_id: user.role_id,
                email: user.email
            });

            delete user.password;

            return {
                success: true,
                status: 200,
                message: "Login Successfully.",
                data: { token, user }
            };

        } catch (error) {
            throw error;
        }
    }

    // user profile
    async getProfile(userId) {

        try {

            const [users] = await db.query(

                `SELECT

                u.id,

                u.role_id,

                r.role_name,

                u.full_name,

                u.email,

                u.mobile,

                u.company_name,

                u.rera_number,

                u.profile_image,

                u.address,

                u.city,

                u.state,

                u.country,

                u.pincode,

                u.status,

                u.is_verified,

                u.last_login,

                u.created_at

            FROM users u

            INNER JOIN roles r
            ON r.id = u.role_id

            WHERE u.id = ?

            LIMIT 1`,

                [userId]

            );

            if (users.length === 0) {

                return {

                    success: false,

                    status: 404,

                    message: "User not found."

                };

            }

            const user = users[0];

            // Profile Image URL

            if (user.profile_image) {

                user.profile_image =
                    `${process.env.BASE_URL}/uploads/profile/${user.profile_image}`;

            }

            return {

                success: true,

                status: 200,

                message: "Profile fetched successfully.",

                data: user

            };

        }

        catch (error) {

            throw error;

        }

    }

    // Update Profile
    async updateProfile(userId, body, file) {

        try {

            // =============================
            // Check User
            // =============================

            const [users] = await db.query(

                `SELECT id, profile_image
             FROM users
             WHERE id = ?`,

                [userId]

            );

            if (users.length === 0) {

                return {

                    success: false,

                    status: 404,

                    message: "User not found."

                };

            }

            const oldUser = users[0];

            // =============================
            // Profile Image
            // =============================

            let profileImage = oldUser.profile_image;

            if (file) {

                // Delete Old Image

                if (oldUser.profile_image) {

                    fileDelete.deleteFile(

                        `uploads/profile/${oldUser.profile_image}`

                    );

                }

                profileImage = file.filename;

            }

            // =============================
            // Update
            // =============================

            await db.query(

                `UPDATE users

            SET

                full_name=?,

                mobile=?,

                company_name=?,

                rera_number=?,

                address=?,

                city=?,

                state=?,

                country=?,

                pincode=?,

                profile_image=?

            WHERE id=?`,

                [

                    body.full_name,

                    body.mobile,

                    body.company_name || null,

                    body.rera_number || null,

                    body.address || null,

                    body.city || null,

                    body.state || null,

                    body.country || null,

                    body.pincode || null,

                    profileImage,

                    userId

                ]

            );

            // =============================
            // Fetch Updated User
            // =============================

            const [updatedUser] = await db.query(

                `SELECT

                u.id,

                u.role_id,

                r.role_name,

                u.full_name,

                u.email,

                u.mobile,

                u.company_name,

                u.rera_number,

                u.profile_image,

                u.address,

                u.city,

                u.state,

                u.country,

                u.pincode

            FROM users u

            INNER JOIN roles r

            ON r.id=u.role_id

            WHERE u.id=?`,

                [userId]

            );

            const user = updatedUser[0];

            user.profile_image = uploadHelper.profileImage(

                user.profile_image

            );

            return {

                success: true,

                status: 200,

                message: "Profile updated successfully.",

                data: user

            };

        }

        catch (error) {

            throw error;

        }

    }


    // Remove Profile Photo
    async removeProfilePhoto(userId) {

        try {

            const [users] = await db.query(

                `SELECT id, profile_image
             FROM users
             WHERE id = ?`,

                [userId]

            );

            if (users.length === 0) {

                return {

                    success: false,

                    status: 404,

                    message: "User not found."

                };

            }

            const oldImage = users[0].profile_image;

            if (oldImage) {

                fileDelete.deleteFile(

                    `uploads/profile/${oldImage}`

                );

            }

            await db.query(

                `UPDATE users SET profile_image = NULL WHERE id = ?`,

                [userId]

            );

            const [updatedUser] = await db.query(

                `SELECT

                u.id,

                u.role_id,

                r.role_name,

                u.full_name,

                u.email,

                u.mobile,

                u.company_name,

                u.rera_number,

                u.profile_image,

                u.address,

                u.city,

                u.state,

                u.country,

                u.pincode

            FROM users u

            INNER JOIN roles r

            ON r.id=u.role_id

            WHERE u.id=?`,

                [userId]

            );

            const user = updatedUser[0];

            user.profile_image = uploadHelper.profileImage(

                user.profile_image

            );

            return {

                success: true,

                status: 200,

                message: "Profile photo removed successfully.",

                data: user

            };

        }

        catch (error) {

            throw error;

        }

    }


    // Change Password
    async changePassword(userId, body) {

        try {

            const {

                old_password,

                new_password

            } = body;

            // ======================================
            // Check User
            // ======================================

            const [users] = await db.query(

                `SELECT
                id,
                password
            FROM users
            WHERE id = ?`,

                [userId]

            );

            if (users.length === 0) {

                return {

                    success: false,

                    status: 404,

                    message: "User not found."

                };

            }

            const user = users[0];

            // ======================================
            // Verify Old Password
            // ======================================

            const isMatch = await bcrypt.compare(

                old_password,

                user.password

            );

            if (!isMatch) {

                return {

                    success: false,

                    status: 400,

                    message: "Old password is incorrect."

                };

            }

            // ======================================
            // Prevent Same Password
            // ======================================

            const samePassword = await bcrypt.compare(

                new_password,

                user.password

            );

            if (samePassword) {

                return {

                    success: false,

                    status: 400,

                    message: "New password cannot be the same as the old password."

                };

            }

            // ======================================
            // Encrypt Password
            // ======================================

            const hashPassword = await bcrypt.hash(

                new_password,

                10

            );

            // ======================================
            // Update Password
            // ======================================

            await db.query(

                `UPDATE users
             SET password = ?
             WHERE id = ?`,

                [

                    hashPassword,

                    userId

                ]

            );

            return {

                success: true,

                status: 200,

                message: "Password changed successfully."

            };

        }

        catch (error) {

            throw error;

        }

    }

    // ===============================
    // Forgot Password — Request OTP (email delivery)
    // ===============================
    async requestOtp(body) {
        try {
            const mobile = normalizeMobile(body.mobile);

            const [users] = await db.query(
                `SELECT id, email, full_name, status
                 FROM users
                 WHERE mobile = ?
                 LIMIT 1`,
                [mobile]
            );

            // Generic response — never reveal whether the mobile exists
            const generic = {
                success: true,
                status: 200,
                message: "If this mobile number is registered, a verification code has been sent to the registered email."
            };

            if (users.length === 0 || users[0].status !== 1) {
                return generic;
            }

            const user = users[0];
            if (!user.email) {
                return generic;
            }

            // Resend cooldown — 30 seconds between requests
            const [recent] = await db.query(
                `SELECT id
                 FROM password_resets
                 WHERE mobile = ? AND created_at > (NOW() - INTERVAL 30 SECOND)
                 LIMIT 1`,
                [mobile]
            );
            if (recent.length > 0) {
                return {
                    success: false,
                    status: 429,
                    message: "Please wait a few seconds before requesting a new code."
                };
            }

            // Invalidate any previous OTPs for this mobile
            await db.query(
                `UPDATE password_resets
                 SET used = 1
                 WHERE mobile = ? AND used = 0`,
                [mobile]
            );

            const otp = String(Math.floor(100000 + Math.random() * 900000));

            await db.query(
                `INSERT INTO password_resets (mobile, otp, expires_at)
                 VALUES (?, ?, NOW() + INTERVAL 5 MINUTE)`,
                [mobile, otp]
            );

            // Fire the OTP email (fire-and-forget helper never throws)
            const { sendMail, wrapTemplate } = require("../utils/mailer");
            const sent = await sendMail({
                to: user.email,
                subject: "Your Edge Realty verification code",
                html: wrapTemplate(
                    "Verify your identity",
                    `Hi ${user.full_name || "there"},<br/><br/>
                     Use the code below to reset your password:<br/>
                     <span style="display:inline-block;margin:12px 0;padding:10px 20px;background:#1E4C8C;color:#fff;font-size:24px;letter-spacing:6px;font-weight:bold;border-radius:6px">${otp}</span><br/><br/>
                     This code expires in <strong>5 minutes</strong>. If you did not request this, you can safely ignore this email.`
                )
            });

            if (!sent) {
                return {
                    success: false,
                    status: 500,
                    message: "Could not send the verification email. Please try again later."
                };
            }

            return generic;
        } catch (error) {
            throw error;
        }
    }

    // ===============================
    // Forgot Password — Verify OTP
    // ===============================
    async verifyOtp(body) {
        try {
            const mobile = normalizeMobile(body.mobile);
            const otp = String(body.otp || "").trim();

            const [rows] = await db.query(
                `SELECT id, attempts
                 FROM password_resets
                 WHERE mobile = ?
                   AND used = 0
                   AND otp IS NOT NULL
                   AND expires_at > NOW()
                 ORDER BY id DESC
                 LIMIT 1`,
                [mobile]
            );

            if (rows.length === 0) {
                return {
                    success: false,
                    status: 400,
                    message: "Invalid or expired OTP."
                };
            }

            const row = rows[0];

            if (row.attempts >= 5) {
                return {
                    success: false,
                    status: 429,
                    message: "Too many attempts. Please request a new code."
                };
            }

            const [match] = await db.query(
                `SELECT id FROM password_resets
                 WHERE id = ? AND otp = ?`,
                [row.id, otp]
            );

            if (match.length === 0) {
                await db.query(
                    `UPDATE password_resets
                     SET attempts = attempts + 1
                     WHERE id = ?`,
                    [row.id]
                );
                return {
                    success: false,
                    status: 400,
                    message: "Invalid or expired OTP."
                };
            }

            // Success — issue single-use reset token (valid 15 minutes)
            const resetToken = crypto.randomBytes(32).toString("hex");

            await db.query(
                `UPDATE password_resets
                 SET otp = NULL,
                     reset_token = ?,
                     attempts = 0,
                     expires_at = NOW() + INTERVAL 15 MINUTE
                 WHERE id = ?`,
                [resetToken, row.id]
            );

            return {
                success: true,
                status: 200,
                message: "OTP verified.",
                data: { resetToken }
            };
        } catch (error) {
            throw error;
        }
    }

    // ===============================
    // Forgot Password — Reset Password
    // ===============================
    async resetPassword(body) {
        try {
            const mobile = normalizeMobile(body.mobile);
            const { resetToken, newPassword } = body;

            const [rows] = await db.query(
                `SELECT id
                 FROM password_resets
                 WHERE mobile = ?
                   AND reset_token = ?
                   AND used = 0
                   AND expires_at > NOW()
                 LIMIT 1`,
                [mobile, resetToken]
            );

            if (rows.length === 0) {
                return {
                    success: false,
                    status: 400,
                    message: "Invalid or expired reset token."
                };
            }

            const hashedPassword = await bcrypt.hash(newPassword, 10);

            const [result] = await db.query(
                `UPDATE users
                 SET password = ?
                 WHERE mobile = ?`,
                [hashedPassword, mobile]
            );

            if (result.affectedRows === 0) {
                return {
                    success: false,
                    status: 404,
                    message: "User not found."
                };
            }

            // Consume the token + all outstanding OTPs for this mobile
            await db.query(
                `UPDATE password_resets
                 SET used = 1, reset_token = NULL
                 WHERE mobile = ? AND used = 0`,
                [mobile]
            );

            // Log activity (best-effort, same pattern as login)
            try {
                const [uRows] = await db.query(
                    `SELECT id FROM users WHERE mobile = ? LIMIT 1`,
                    [mobile]
                );
                if (uRows.length > 0) {
                    const activityService = require("./activity.service");
                    await activityService.logActivity(uRows[0].id, "PASSWORD_RESET", "user", uRows[0].id, `Password reset for mobile ending ${mobile.slice(-4)}`, null);
                }
            } catch (e) { /* silent */ }

            return {
                success: true,
                status: 200,
                message: "Password reset successfully."
            };
        } catch (error) {
            throw error;
        }
    }

    async logoutUser(token) {
        return true;
    }

}

module.exports = new AuthService();