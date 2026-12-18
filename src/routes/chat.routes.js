const express = require("express");
const router = express.Router();
const response = require("../helpers/response");

/**
 * Chat knowledge base — key → reply pairs shared by website + app chatbots.
 * Match order lives in the clients: details-context → knowledge → facets → search.
 * `url` entries are rendered as a clickable link chip by the clients.
 */
const KNOWLEDGE = [
    // ── Pages (share URL) ──
    {
        id: "about",
        keys: ["about", "about us", "about edge", "about company", "about you", "what is edge", "who is edge"],
        text: "EDGE MILE REALTY is a premium real estate platform for verified residential and commercial properties — focused on zero-brokerage listings and a smooth buy/rent experience.",
        url: "/about",
        urlLabel: "Open About page",
    },
    {
        id: "contact",
        keys: ["contact", "contact us", "phone", "email", "call", "support", "number", "whatsapp"],
        text: "You can reach us at support@edgemilerealty.com or call us at +91-XXXXX-XXXXX. You can also use the Contact page for a quick callback.",
        url: "/contact",
        urlLabel: "Open Contact page",
    },
    {
        id: "blog",
        keys: ["blog", "article", "articles", "news", "post article"],
        text: "Our blog has buying guides, market trends and practical real estate tips.",
        url: "/blog",
        urlLabel: "Read the blog",
    },
    {
        id: "privacy",
        keys: ["privacy", "privacy policy", "data policy"],
        text: "Here is our privacy policy — how we collect, use and protect your data.",
        url: "/privacy-policy",
        urlLabel: "Open Privacy Policy",
    },
    {
        id: "terms",
        keys: ["terms", "terms and conditions", "terms & conditions", "conditions"],
        text: "Here are our terms and conditions for using EDGE MILE REALTY.",
        url: "/terms-and-conditions",
        urlLabel: "Open Terms & Conditions",
    },
    {
        id: "post-property",
        keys: ["post", "sell", "list my", "list a", "rent out", "how to list", "add property", "upload property", "list property", "list my property", "how do i list", "how can i list"],
        text: "To list your property, login and visit the 'Add Property' page. Fill in the details, upload photos, and submit — our team will review it before it goes live. It's quick and easy!",
        url: "/add-property",
        urlLabel: "Go to Add Property",
    },

    // ── Budget, pricing, loan & legal (static answers) ──
    {
        id: "emi",
        keys: ["emi", "equated monthly", "monthly installment", "monthly instalment", "কিস্তি", "ইএমআই"],
        text: "EMI = P × r × (1+r)^n / ((1+r)^n − 1)\n• P = loan amount, r = monthly rate (annual ÷ 12 ÷ 100), n = months\n\nExample: ₹50 lakh loan @ 9% for 20 years → ₹44,986/month (approx).\n\nFor an exact figure, share your loan amount, rate and tenure — I can calculate it.",
    },
    {
        id: "down-payment",
        keys: ["down payment", "downpayment", "advance payment", "ডাউন পেমেন্ট"],
        text: "Down payment is typically 10–20% of the property price (banks usually finance up to 80–90%).\nExample: on a ₹50 lakh flat, plan for ₹5–10 lakh as down payment, plus registration and stamp duty.",
    },
    {
        id: "booking",
        keys: ["booking amount", "booking", "advance", "token amount", "বুকিং", "অ্যাডভান্স"],
        text: "Booking amount (token/advance) is set by the builder or seller — commonly 10% of the agreement value, adjusted against the final price. Always take a written receipt mentioning refund terms.",
    },
    {
        id: "loan",
        keys: ["loan", "home loan", "loan eligibility", "mortgage", "লোন"],
        text: "Home loans from banks/NBFCs usually cover 80–90% of the property value, tenure up to 30 years, rate typically 8.5–10.5% p.a. Eligibility depends on income, credit score (CIBIL) and existing EMIs. We can connect you with partner lenders — just share your budget.",
    },
    {
        id: "legal",
        keys: ["legal", "documents", "documents required", "papers", "property papers", "verification", "লিগ্যাল", "কাগজপত্র"],
        text: "Key documents to check before buying:\n• Sale deed / agreement to sell\n• Title search & encumbrance certificate\n• PCC (property tax paid receipt)\n• Approved building plan / occupancy certificate\n• ID & address proof of seller\n\nOur listings are verified — ask us for the document checklist of any property.",
    },
    {
        id: "stamp-registration",
        keys: ["stamp duty", "registration", "registration cost", "registry", "নিবন্ধন", "স্ট্যাম্প"],
        text: "Stamp duty + registration are payable at purchase (varies by state — in West Bengal roughly 7% stamp duty + 1% registration of the property value, with rebates for women buyers). Keep ~8–10% of the price aside for these charges.",
    },
    {
        id: "brokerage",
        keys: ["what is your commission", "commission", "fees", "charges", "brokerage", "zero brokerage", "service charge"],
        text: "EDGE MILE REALTY offers zero-brokerage on listings for owners. For buyers, any applicable service charges are always shared transparently before you proceed.",
    },

    // ── Support / info ──
    {
        id: "office",
        keys: ["where is your office", "office address", "your location", "office location", "where are you", "your office"],
        text: "We are based in India and serve properties across major cities. For our office address, please check the Contact page.",
        url: "/contact",
        urlLabel: "Open Contact page",
    },
    {
        id: "capabilities",
        keys: ["what can you", "help me", "how to use", "options", "commands", "features"],
        text: "I can help you with:\n• Searching properties (try: \"3 BHK in Kolkata\", \"Villa\", \"Ready to move\")\n• Property details (price, area, bedrooms, amenities — ask after a search)\n• Budget searches (try: \"flat under 50 lakh\")\n• EMI, loan, legal & registration info\n• Listing your property & contact details\n\nWhat would you like to know?",
    },
    {
        id: "identity",
        keys: ["who are you", "what are you", "your name", "are you a bot", "are you human", "introduce"],
        text: "I'm the EDGE MILE REALTY assistant — a property help bot. I can help you search homes, flats, villas, plots and commercial spaces, or guide you on listing and support.",
    },
    {
        id: "joke",
        keys: ["joke", "funny", "make me laugh"],
        text: "Why did the house go to therapy? 🏠\nBecause it had too many unresolved foundation issues! 😄\n\nOkay — back to real estate. Need help finding a property?",
    },

    // ── Small talk ──
    {
        id: "greeting",
        keys: ["hi", "hello", "hey", "hii", "helo", "namaste", "good morning", "good evening", "good afternoon", "yo"],
        text: "Hello! 👋 Welcome to EDGE MILE REALTY. How can I help you today?",
    },
    {
        id: "how-are-you",
        keys: ["how are you", "how r u", "how are u", "how do you do", "whats up", "what's up", "how's it going", "how is it going", "you okay", "you ok"],
        text: "I'm doing great, thanks for asking! 😊\nHow can I help you — looking for a property, or something else?",
    },
    {
        id: "farewell",
        keys: ["bye", "goodbye", "see you", "take care", "good night", "gtg"],
        text: "Goodbye! 👋 Have a great day. Feel free to come back anytime if you need help with properties.",
    },
    {
        id: "thanks",
        keys: ["thank", "thanks", "thank you", "thx", "appreciate"],
        text: "You're welcome! 😊 Is there anything else I can help you with — property search, listing, or contact details?",
    },
];

router.get("/knowledge", (req, res) => {
    return response.success(res, "Chat knowledge retrieved", KNOWLEDGE);
});

module.exports = router;
module.exports.KNOWLEDGE = KNOWLEDGE;
