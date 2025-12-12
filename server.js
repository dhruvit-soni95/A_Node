// server.js (FINAL FULL FILE — COMPLETE WORKING VERSION)
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import TessituraClient from "./tessituraClient.js";
import jwt from "jsonwebtoken";
import fs from "fs";
import path from "path";
import axios from "axios";


dotenv.config();
const app = express();

app.use(
  cors({
    origin: "*",
    methods: "GET,POST,PUT,DELETE",
    allowedHeaders: "Content-Type, Authorization",
  })
);

app.use(express.json());

/* ------------------------------------------
   BROWSING CLIENT (REGISTRATION, LOGIN, ETC.)
------------------------------------------ */
const browsingClient = new TessituraClient();
/* CART CLIENT (SHARED PER USER SESSION) */
const tess = new TessituraClient();


/* ------------------------------------------
   CART SESSION STORAGE (PERSISTENT)
------------------------------------------ */
const SESSIONS_FILE = path.join(process.cwd(), "cart-sessions.json");
let cartSessions = {};

try {
  if (fs.existsSync(SESSIONS_FILE)) {
    cartSessions = JSON.parse(fs.readFileSync(SESSIONS_FILE, "utf8") || "{}");
    console.log("Loaded cart sessions:", Object.keys(cartSessions).length);
  }
} catch (err) {
  console.error("Failed to load sessions file:", err);
}

function saveSessions() {
  try {
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(cartSessions, null, 2));
  } catch (err) {
    console.error("Failed to save sessions:", err);
  }
}

/* ------------------------------------------
   CREATE CART CLIENT (PER CART SESSION)
------------------------------------------ */
function cartClientFor(sessionKey, cookie) {
  console.log("INIT CART CLIENT FOR:", sessionKey);
  const c = new TessituraClient();
  c.sessionKey = sessionKey;
  if (cookie) {
    c.cookie = cookie;
    c.api.defaults.headers["Cookie"] = cookie;
  }
  c.api.defaults.headers["sessionKey"] = sessionKey;
  return c;
}


import { forgotPassword, resetPassword } from "./controllers/authController.js";

app.post("/api/auth/forgot-password", forgotPassword);
app.post("/api/auth/reset-password", resetPassword);

/* ==========================================================
   AUTH — REGISTER
========================================================== */
app.post("/api/auth/register", async (req, res) => {
  try {
    const { firstName, lastName, email, password } = req.body;

    await browsingClient.ensureSession();

    const regBody = {
      PrimaryAddress: {
        City: "Dallas",
        PostalCode: "75230",
        StateId: "TX",
        Street1: "11700 Preston Road",
        Street2: "Suite 660",
        CountryId: 1
      },
      ConstituentTypeId: 1,
      PrimaryElectronicAddress: { Address: email },
      FirstName: firstName,
      LastName: lastName,
      OriginalSourceId: 4,
      WebLogin: {
        Login: email,
        UserName: email,
        LoginTypeId: 1,
        Password: password,
      }
    };

    const result = await browsingClient.post(
      `/Web/Registration/${browsingClient.sessionKey}/Register`,
      regBody
    );

    res.json({ success: true, data: result });

  } catch (err) {
    console.error("REGISTER ERROR:", err.response?.data || err);
    res.status(400).json(err.response?.data || err);
  }
});


/* ==========================================================
   AUTH — LOGIN
========================================================== */
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    await browsingClient.ensureSession();

    const loginBody = {
      UserName: email,
      Password: password,
      LoginTypeId: 1
    };

    const response = await browsingClient.post(
      `/Web/Session/${browsingClient.sessionKey}/Login`,
      loginBody
    );

    if (response?.LoginInfo?.ConstituentId) {
      const token = jwt.sign(
        { constituentId: response.LoginInfo.ConstituentId, email },
        "SECRET_KEY",
        { expiresIn: "7d" }
      );

      // return res.json({
      //   success: true,
      //   token,
      //   user: {
      //     constituentId: Number(response.LoginInfo.ConstituentId),
      //     email
      //   }
      // });
      return res.json({
        success: true,
        token,
        user: {
          constituentId: Number(response.LoginInfo.ConstituentId),
          email,
          sessionKey: browsingClient.sessionKey,   // 👈 very important
          cookie: browsingClient.cookie            // 👈 also important
        }
      });

    }

    res.status(401).json({ success: false, msg: "Login failed" });

  } catch (err) {
    console.error("TESSITURA LOGIN ERROR:", err.response?.data || err);
    res.status(500).json({ success: false, msg: "Login failed" });
  }
});


// jaea dtmf lpwi ovnk


app.get("/api/session", async (req, res) => {
  try {
    await tess.ensureSession();

    res.json({
      sessionKey: tess.sessionKey,
      cookie: tess.cookie
    });

  } catch (err) {
    res.status(500).json({ error: "Failed to create session" });
  }
});


// -------------------------
// REFERENCE: Prefixes
// -------------------------

app.get("/api/reference/prefixes", async (req, res) => {
  try {
    await browsingClient.ensureSession();
    const list = await browsingClient.get("/ReferenceData/Prefixes");
    const active = list.filter((p) => !p.Inactive);
    res.json(active);
  } catch (err) {
    console.error("PREFIX ERROR:", err);
    res.status(500).json({ msg: "Failed to load prefixes" });
  }
});

app.get("/api/reference/suffixes", async (req, res) => {
  try {
    await browsingClient.ensureSession();
    const list = await browsingClient.get("/ReferenceData/Suffixes");
    const active = list.filter(s => !s.Inactive);
    console.log("SUFFIXES:", active);
    res.json(active);
  } catch (err) {
    console.log("SUFFIX ERROR:", err);
    res.status(500).json({ msg: "Failed to load suffixes" });
  }
});


// -------------------------
// REFERENCE: Countries
// -------------------------
app.get("/api/reference/countries", async (req, res) => {
  try {
    await browsingClient.ensureSession();
    const list = await browsingClient.get("/ReferenceData/Countries");
    const active = list.filter((c) => !c.Inactive);
    res.json(active);
  } catch (err) {
    console.error("COUNTRIES ERROR:", err);
    res.status(500).json({ msg: "Failed to load countries" });
  }
});

// -------------------------
// REFERENCE: Provinces / States
// -------------------------
app.get("/api/reference/states/:countryId", async (req, res) => {
  try {
    const countryId = Number(req.params.countryId);
    if (!countryId) return res.status(400).json({ msg: "Missing countryId" });

    await browsingClient.ensureSession();
    const allStates = await browsingClient.get("/ReferenceData/States");

    const matching = allStates.filter((s) => {
      return (
        (s.CountryId && Number(s.CountryId) === countryId) ||
        (s.Country && Number(s.Country.Id) === countryId)
      );
    });

    res.json(matching);
  } catch (err) {
    console.error("STATES ERROR:", err);
    res.status(500).json({ msg: "Failed to load states" });
  }
});

// ==========================================================
// AUTH — LOAD PROFILE (MANAGE ACCOUNT SCREEN)
// ==========================================================
app.get("/api/auth/me", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ msg: "Missing token" });

    const token = authHeader.replace("Bearer ", "");
    const decoded = jwt.verify(token, "SECRET_KEY");
    const constituentId = decoded.constituentId;

    await browsingClient.ensureSession();

    // 1) Constituent
    const patron = await browsingClient.get(`/CRM/Constituents/${constituentId}`);

    // 2) Email
    const emails = await browsingClient.get("/CRM/ElectronicAddresses", {
      constituentIds: constituentId,
    });
    const primaryEmail = emails.find(e => e.PrimaryIndicator) || emails[0];

    // 3) Phone
    const phones = await browsingClient.get("/CRM/Phones", { constituentId });
    const mobile =
      phones.find(p => p.PhoneType?.Description?.toLowerCase().includes("mobile")) ||
      phones.find(p => p.PhoneType?.Description?.toLowerCase().includes("cell")) ||
      phones[0];

    // 4) Address
    const addresses = await browsingClient.get("/CRM/Addresses", { constituentId });
    const primaryAddress = addresses.find(a => a.PrimaryIndicator) || addresses[0];

    const countryId =
      primaryAddress?.Country?.Id ??
      primaryAddress?.CountryId ??
      null;

    const provinceId =
      primaryAddress?.State?.Id ??
      primaryAddress?.StateId ??
      null;

    return res.json({
      success: true,
      user: {
        constituentId,

        // NAME + PREFIX + SUFFIX
        firstName: patron?.FirstName || "",
        middleName: patron?.MiddleName || "",
        lastName: patron?.LastName || "",
        prefixId: patron?.Prefix?.Id ?? null,
        prefixLabel: patron?.Prefix?.Description ?? "None",
        suffixId: patron?.Suffix?.Id ?? null,
        // suffix: patron?.Suffix ?? "None",

        // CONTACT
        email: primaryEmail?.Address || "",
        emailId: primaryEmail?.Id ?? null,

        phone: mobile?.PhoneNumber || "",
        phoneId: mobile?.Id ?? null,

        // ADDRESS
        addressId: primaryAddress?.Id ?? null,
        address: {
          street1: primaryAddress?.Street1 || "",
          city: primaryAddress?.City || "",
          provinceId,
          postalCode: primaryAddress?.PostalCode || "",
          countryId,
          countryLabel: primaryAddress?.Country?.Description || "",
        },
      },
    });

  } catch (err) {
    console.error("AUTH /ME ERROR:", err);
    res.status(500).json({ msg: "Failed to load profile" });
  }
});

// ==========================================================
// ACCOUNT — UPDATE PROFILE (FINAL FIXED VERSION)
// ==========================================================
app.put("/api/account/update", async (req, res) => {
  try {
    const {
      constituentId,
      emailId,
      phoneId,
      addressId,

      prefixId,
      firstName,
      middleName,
      lastName,
      suffixId,
      // suffix,

      email,
      phone,

      street1,
      city,
      provinceId,
      postalCode,
      countryId,
    } = req.body;

    await browsingClient.ensureSession();
    const cid = Number(constituentId);

    // -------------------------------
    // 1) EMAIL UPDATE
    // -------------------------------
    if (emailId && Number(emailId) > 0) {
      const currentEmail = await browsingClient.get(`/CRM/ElectronicAddresses/${emailId}`);

      await browsingClient.put(`/CRM/ElectronicAddresses/${emailId}`, {
        ...currentEmail,
        Address: email,
        PrimaryIndicator: true,
      });
    }

    // -------------------------------
    // 2) PHONE UPDATE
    // -------------------------------
    if (phone && phone.trim() !== "") {
      const phoneTypes = await browsingClient.get("/ReferenceData/PhoneTypes");
      const active = phoneTypes.filter(t => !t.Inactive);

      const chosen =
        active.find(t => t.Description.toLowerCase().includes("mobile")) ||
        active.find(t => t.Description.toLowerCase().includes("cell")) ||
        active[0];

      if (phoneId && Number(phoneId) > 0) {
        const curr = await browsingClient.get(`/CRM/Phones/${phoneId}`);

        await browsingClient.put(`/CRM/Phones/${phoneId}`, {
          ...curr,
          PhoneNumber: phone,
          PhoneType: chosen,
          PhoneTypeId: chosen.Id,
          Constituent: { Id: cid },
          PrimaryIndicator: true,
        });
      } else {
        await browsingClient.post("/CRM/Phones", {
          Constituent: { Id: cid },
          PhoneNumber: phone,
          PhoneType: { Id: chosen.Id },
          PhoneTypeId: chosen.Id,
          PrimaryIndicator: true,
        });
      }
    }

    // -------------------------------
    // 3) ADDRESS UPDATE
    // -------------------------------
    if (addressId && Number(addressId) > 0) {
      const curr = await browsingClient.get(`/CRM/Addresses/${addressId}`);

      const updated = {
        ...curr,
        Street1: street1,
        City: city,
        PostalCode: postalCode,

        ...(provinceId ? { State: { Id: Number(provinceId) }, StateId: Number(provinceId) } : {}),
        ...(countryId ? { Country: { Id: Number(countryId) }, CountryId: Number(countryId) } : {}),
      };

      await browsingClient.put(`/CRM/Addresses/${addressId}`, updated);
    }
    // 4) UPDATE CONSTITUENT — Tessitura requires full object!!
    const full = await browsingClient.get(`/CRM/Constituents/${cid}`);
    // MODIFY only what user changed
    full.FirstName = firstName;
    full.MiddleName = middleName;
    full.LastName = lastName;
    full.Prefix = prefixId ? { Id: Number(prefixId) } : null;
    full.Suffix = suffixId ? { Id: Number(suffixId) } : null;
    // full.Suffix = suffix === "None" ? null : suffix;
    // OPTIONAL (safe)
    full.Salutation = `${firstName} ${lastName}`;
    full.SortName = `${lastName}, ${firstName}`;
    // LOG the FULL object so you see EVERYTHING being sent
    console.log("FINAL PUT BODY ===>", full);
    // NOW PUT THE FULL RECORD BACK
    await browsingClient.put(`/CRM/Constituents/${cid}`, full);
    return res.json({ success: true });
  } catch (err) {
    console.error("ACCOUNT UPDATE ERROR:", err.response?.data || err);
    res.status(500).json(err.response?.data || { msg: "Failed to update account" });
  }
});

/* ==========================================================
   PERFORMANCES LIST
========================================================== */

app.get("/api/performances", async (req, res) => {
  try {
    await browsingClient.ensureSession();

    const seasons = await browsingClient.get("/ReferenceData/Seasons/Summary");
    const activeSeasonIds = seasons.filter(s => !s.Inactive).map(s => s.Id).join(",");
    const performances = await browsingClient.get("/TXN/Performances", { seasonIds: activeSeasonIds });

    const today = new Date();

    const filtered = performances.filter(p => {
      const start = new Date(p.PublishWebApiStartDate);
      const hiddenStatuses = ["Cancelled", "Closed"];
      return !!p.Date && start <= today && !hiddenStatuses.includes(p.Status?.Description);
    });

    const ids = filtered.map(p => p.Id).join(",");
    const MOS = 4;

    const allPrices = await browsingClient.get("/TXN/Performances/Prices", {
      performanceIds: ids,
      modeOfSaleId: MOS,
      constituentId: 0
    });

    const allAvail = await browsingClient.get("/TXN/Performances/ZoneAvailabilities", {
      performanceIds: ids,
      modeOfSaleId: MOS,
      constituentId: 0
    });

    const result = filtered.filter(p => {
      const priceRows = allPrices.filter(x => x.PerformanceId === p.Id);
      const zones = allAvail.filter(x => x.PerformanceId === p.Id);
      const totalAvail = zones.reduce((sum, z) => sum + (z.AvailableCount || 0), 0);
      return priceRows.length > 0 && totalAvail > 0;
    }).map(p => ({ performanceId: p.Id, perf: p }));

    res.json(result);

  } catch (err) {
    console.error("PERFORMANCES ERROR:", err.response?.data || err.message);
    res.status(500).json(err.response?.data || err);
  }
});

/* ==========================================================
   PERFORMANCE FULL DETAILS
========================================================== */

app.get("/api/performances/:id/full", async (req, res) => {
  try {
    const id = req.params.id;

    await browsingClient.ensureSession();

    const MOS = 4;
    const CID = 0;

    const perf = await browsingClient.get("/TXN/Performances", {
      performanceIds: id,
      modeOfSaleId: MOS,
      constituentId: CID
    });

    const prices = await browsingClient.get("/TXN/Performances/Prices", {
      performanceIds: id,
      modeOfSaleId: MOS,
      constituentId: CID
    });

    const zones = await browsingClient.get("/TXN/Performances/ZoneAvailabilities", {
      performanceIds: id,
      modeOfSaleId: MOS,
      constituentId: CID
    });

    res.json({
      performance: perf[0] || perf,
      prices,
      zones
    });

  } catch (err) {
    console.error("FULL DETAILS ERROR:", err.response?.data || err);
    res.status(500).json(err.response?.data || err);
  }
});

// ------------------------------------------
// CART — Ensure user has a persistent cart
// ------------------------------------------
app.get("/api/cart/ensure", async (req, res) => {
  try {
    const header = req.headers.authorization;
    if (!header) return res.status(401).json({ msg: "Unauthorized" });

    const token = header.replace("Bearer ", "");
    const decoded = jwt.verify(token, "SECRET_KEY");

    const userKey = `user_${decoded.constituentId}`;

    // If cart already exists for this user → return it
    if (cartSessions[userKey]) {
      const sess = cartSessions[userKey];
      return res.json({
        success: true,
        cartId: sess.sessionKey
      });
    }

    // Otherwise: create a NEW cart session for this user
    const c = new TessituraClient();
    const sessionKey = await c.createSession();

    // Initialize cart (website uses MOS 4, source 9350)
    await c.put(`/Web/Cart/${sessionKey}/Properties`, {
      ModeOfSaleId: 4,
      SourceId: 9350
    });

    // SAVE CART IN TWO WAYS: userKey AND sessionKey
    cartSessions[userKey] = { sessionKey, cookie: c.cookie };
    cartSessions[sessionKey] = { sessionKey, cookie: c.cookie };
    saveSessions();

    return res.json({
      success: true,
      cartId: sessionKey
    });

  } catch (err) {
    console.error("CART ENSURE ERROR:", err);
    res.status(500).json({ msg: "Failed to ensure cart" });
  }
});




/* ---------------------------
   ADD TICKETS TO CART (with GA Quantity Fix)
--------------------------- */
app.post("/api/cart/add", async (req, res) => {
  try {
    const header = req.headers.authorization;
    if (!header) return res.status(401).json({ msg: "Unauthorized" });

    const token = header.replace("Bearer ", "");
    const decoded = jwt.verify(token, "SECRET_KEY");

    const userKey = `user_${decoded.constituentId}`;
    const { performanceId, priceTypeId, zoneId, quantity } = req.body;

    // 1️⃣ Ensure user cart exists
    if (!cartSessions[userKey]) {
      const c = new TessituraClient();
      const newSessionKey = await c.createSession();

      // Save session for this user
      cartSessions[userKey] = { sessionKey: newSessionKey, cookie: c.cookie };
      cartSessions[newSessionKey] = { sessionKey: newSessionKey, cookie: c.cookie };
      saveSessions();
    }

    // Load existing session
    const sess = cartSessions[userKey];
    if (!sess) {
      return res.status(400).json({ success: false, msg: "Cart session missing" });
    }

    const { sessionKey, cookie } = sess;
    

    // 2️⃣ Create client for this specific cart
    const client = cartClientFor(sessionKey, cookie);

    // 3️⃣ Ensure MOS + Source are set
    await client.put(`/Web/Cart/${sessionKey}/Properties`, {
      ModeOfSaleId: 4,
      SourceId: 9350
    });

    // ------------------------------------------------------------
    // 4️⃣ CHECK IF LINE ITEM ALREADY EXISTS (GA / same performance)
    // ------------------------------------------------------------
    const cart = await client.get(`/Web/Cart/${sessionKey}`);

    const existingItem = cart.Products?.find(
      (p) =>
        p.Performance?.Id === Number(performanceId) &&
        p.Performance?.LineItem?.SubLineItems?.[0]?.PriceType?.Id === Number(priceTypeId)
    );

    if (existingItem) {
      // Found existing ticket for same performance + price type → UPDATE QTY
      const lineItemId = existingItem.Performance.LineItem.Id;

      const oldQty =
        existingItem.Performance.LineItem.SubLineItems?.[0]?.Quantity ?? 1;

      const newQty = oldQty + Number(quantity);

      console.log(`Updating GA quantity: old=${oldQty}, add=${quantity}, new=${newQty}`);

      await client.put(
        `/Web/Cart/${sessionKey}/Tickets/${lineItemId}`,
        { Quantity: newQty }
      );

      // SAVE SESSION BACK
      cartSessions[userKey] = { sessionKey, cookie };
      cartSessions[sessionKey] = { sessionKey, cookie };
      saveSessions();

      return res.json({
        success: true,
        updated: true,
        quantity: newQty,
        cartId: sessionKey
      });
    }

    // ------------------------------------------------------------
    // 5️⃣ OTHERWISE — RESERVE NEW SEATS (first time adding this type)
    // ------------------------------------------------------------
    const result = await client.post(`/Web/Cart/${sessionKey}/Tickets`, {
      PriceType: String(priceTypeId),
      PerformanceId: Number(performanceId),
      NumberOfSeats: Number(quantity),
      ZoneId: Number(zoneId)
    });

    // 6️⃣ Persist cart
    cartSessions[userKey] = { sessionKey, cookie };
    // cartSessions[sessionKey] = { sessionKey, cookie };
    saveSessions();

    return res.json({
      success: true,
      cartId: sessionKey,
      result
    });

  } catch (err) {
    console.log("CART ADD ERROR:", err.response?.data || err);
    return res.status(500).json({ success: false, msg: "Add to cart failed" });
  }
});


app.get("/link-cart", (req, res) => {
  const { cartId } = req.query;

  if (!cartId) {
    return res.status(400).send("Missing cartId");
  }

  // Set the Tessitura session cookie
  res.cookie("ASP.NET_SessionId", cartId, {
    domain: "calg-tnew-test.tnhs.cloud", // VERY IMPORTANT
    path: "/",
    httpOnly: false, // must be false so Tessitura website can read it
    secure: true,
    sameSite: "None"
  });

  // Redirect user to the website cart
  res.redirect("https://calg-tnew-test.tnhs.cloud/cart/details");
});


/* ---------------------------
   REMOVE TICKET FROM CART
--------------------------- */
/* ---------------------------
   REMOVE A TICKET (Correct for your Tessitura structure)
--------------------------- */
// app.post("/api/cart/remove", async (req, res) => {
//   try {
//     const header = req.headers.authorization;
//     if (!header) return res.status(401).json({ msg: "Unauthorized" });

//     const token = header.replace("Bearer ", "");
//     const decoded = jwt.verify(token, "SECRET_KEY");
//     const userKey = `user_${decoded.constituentId}`;

//     const { subLineItemId } = req.body;

//     const sess = cartSessions[userKey];
//     if (!sess) return res.status(400).json({ msg: "Cart session missing" });

//     const { sessionKey, cookie } = sess;

//     const client = cartClientFor(sessionKey, cookie);

//     // ⭐ Correct Tessitura Delete URL
//     await client.delete(
//       `/Web/Cart/${sessionKey}/SubLineItems/${subLineItemId}`
//     );

//     return res.json({ success: true, removed: true });

//   } catch (err) {
//     console.log("CART REMOVE ERROR:", err.response?.data || err);
//     res.status(500).json({ success: false, msg: "Remove failed" });
//   }
// });

// REMOVE TICKET FROM CART
// app.delete("/api/cart/:cartId/remove/:subLineItemId", async (req, res) => {
//   try {
//     const { cartId, subLineItemId } = req.params;

//     console.log("REMOVE REQUEST:", { cartId, subLineItemId });

//     // 1️⃣ Load the saved sessionKey + cookie for this cart
//     const cartSession = cartSessions[cartId];
//     if (!cartSession) {
//       console.log("NO SESSION FOUND FOR CART:", cartId);
//       return res.status(400).json({ error: "Cart session not found" });
//     }

//     // 2️⃣ Create Tessitura client using existing session
//     const client = new TessituraClient();
//     client.sessionKey = cartSession.sessionKey;
//     client.cookie = cartSession.cookie;

//     client.api.defaults.headers["sessionKey"] = client.sessionKey;
//     client.api.defaults.headers["Cookie"] = client.cookie;

//     // 3️⃣ Call Tessitura DELETE endpoint (SubLineItem)
//     const tessRes = await client.delete(
//       `/Web/Cart/${client.sessionKey}/Tickets/${subLineItemId}`
//     );

//     console.log("TESSITURA REMOVE RESULT:", tessRes);

//     return res.json({ success: true, tessRes });

//   } catch (err) {
//     console.log("REMOVE ERROR:", err.response?.data || err.message || err);
//     return res.status(500).json({
//       error: "Unable to remove item",
//       detail: err.response?.data
//     });
//   }
// });



app.delete("/api/cart/:cartId/remove/:lineItemId/:subLineItemId", async (req, res) => {
  try {
    const { cartId, lineItemId, subLineItemId } = req.params;

    const cartSession = cartSessions[cartId];
    if (!cartSession) return res.status(400).json({ error: "Cart session not found" });

    const client = new TessituraClient();
    client.sessionKey = cartSession.sessionKey;
    client.cookie = cartSession.cookie;

    client.api.defaults.headers["sessionKey"] = client.sessionKey;
    client.api.defaults.headers["Cookie"] = client.cookie;

    const result = await client.delete(
      `/Web/Cart/${client.sessionKey}/LineItems/${lineItemId}/SubLineItems/${subLineItemId}`
    );

    return res.json({ success: true, result });

  } catch (err) {
    console.log("REMOVE ERROR:", err.response?.data || err.message);
    return res.status(500).json({ error: "Unable to remove item" });
  }
});








app.get("/api/cart/details", async (req, res) => {
  try {
    await browsingClient.ensureSession();

    const cart = await browsingClient.get(`/Web/Cart/${browsingClient.sessionKey}`);

    return res.json({
      success: true,
      cartId: browsingClient.sessionKey,
      cart
    });

  } catch (err) {
    console.log("GET CART ERROR:", err.response?.data || err);
    res.status(500).json({ success: false, msg: "Failed to load cart" });
  }
});



app.post("/api/cart/checkout", async (req, res) => {
  try {
    const { firstName, lastName, email } = req.body;

    await browsingClient.ensureSession();

    const payload = {
      Payments: [{ PaymentMethodId: 1, Amount: 0, IsPrimary: true }],
      BillingAddress: {
        FirstName: firstName,
        LastName: lastName,
        Email: email
      }
    };

    const result = await browsingClient.post(
      `/Web/Cart/${browsingClient.sessionKey}/Checkout`,
      payload
    );

    res.json({ success: true, order: result });

  } catch (err) {
    console.log("CHECKOUT ERROR:", err.response?.data || err);
    res.status(500).json({ success: false, msg: "Checkout failed" });
  }
});



// /* ---------------------------
//    GET CART
// --------------------------- */
// app.get("/api/cart/:cartId", async (req, res) => {
//   try {
//     const cartId = req.params.cartId;

//     console.log("GET CART REQUEST RECEIVED");

//     let sess = cartSessions[cartId];

//     if (!sess) {
//       console.log("⚠ Missing session, trying rehydrate…");

//       // Try asking Tessitura — If session invalid → ERROR thrown
//       try {
//         const tempClient = new TessituraClient();
//         tempClient.sessionKey = cartId;
//         tempClient.api.defaults.headers["sessionKey"] = cartId;

//         await tempClient.get(`/Web/Session/${cartId}`);

//         // If Tessitura says OK – store session
//         cartSessions[cartId] = {
//           sessionKey: cartId,
//           cookie: tempClient.cookie || null
//         };
//         saveSessions();

//         sess = cartSessions[cartId];
//       } catch (err) {
//         console.log("❌ INVALID SESSION → Creating new cart");

//         // Make a brand new session
//         const c = new TessituraClient();
//         const newSession = await c.createSession();

//         // Persist this session
//         cartSessions[newSession] = { sessionKey: newSession, cookie: c.cookie };
//         saveSessions();

//         // Tell mobile to update cartId
//         return res.json({
//           expired: true,
//           newCartId: newSession
//         });
//       }
//     }

//     // If session is valid → Load cart
//     const client = cartClientFor(sess.sessionKey, sess.cookie);

//     const cart = await client.get(`/Web/Cart/${sess.sessionKey}`);

//     return res.json(cart);

//   } catch (err) {
//     console.error("GET CART ERROR:", err.response?.data || err);
//     res.status(500).json({ msg: "Failed to load cart" });
//   }
// });

/* ---------------------------
   GET CART (with auto-repair)
--------------------------- */
app.get("/api/cart/:cartId", async (req, res) => {
  try {
    const cartId = req.params.cartId;

    console.log("\nGET CART REQUEST RECEIVED:", cartId);

    let sess = cartSessions[cartId];

    /* --------------------------------------------------
       1) No session stored → Try to rehydrate from Tessitura
    -------------------------------------------------- */
    if (!sess) {
      console.log("⚠ Missing session, trying rehydrate…");

      try {
        const tempClient = new TessituraClient();
        tempClient.sessionKey = cartId;
        tempClient.api.defaults.headers["sessionKey"] = cartId;

        // Will throw if invalid session
        await tempClient.get(`/Web/Session/${cartId}`);

        // Valid → rebuild session
        cartSessions[cartId] = {
          sessionKey: cartId,
          cookie: tempClient.cookie || null
        };
        saveSessions();
        sess = cartSessions[cartId];

      } catch (err) {
        console.log("❌ INVALID SESSION → Creating new cart");

        const c = new TessituraClient();
        const newSession = await c.createSession();

        cartSessions[newSession] = { sessionKey: newSession, cookie: c.cookie };
        saveSessions();

        return res.json({
          expired: true,
          newCartId: newSession
        });
      }
    }

    /* --------------------------------------------------
       2) VALID SESSION → Try to load cart
    -------------------------------------------------- */
    const client = cartClientFor(sess.sessionKey, sess.cookie);

    try {
      const cart = await client.get(`/Web/Cart/${sess.sessionKey}`);

      return res.json(cart);
    } catch (err) {
      const errMsg = err.response?.data?.[0]?.Description || "";
      console.log("❌ CART LOAD ERROR:", errMsg);

      /* --------------------------------------------------
        3) SPECIAL CASE → Seat Locking Problem 🚨
           Tessitura cart is broken internally.
           MUST create new session.
      -------------------------------------------------- */
      if (errMsg.includes("Seat Locking Problem")) {
        console.log("🚨 Seat Locking Problem → Regenerating cart");

        const c = new TessituraClient();
        const newSession = await c.createSession();

        cartSessions[newSession] = {
          sessionKey: newSession,
          cookie: c.cookie
        };
        saveSessions();

        return res.json({
          expired: true,
          newCartId: newSession
        });
      }

      /* --------------------------------------------------
         4) If ANY other 500 or 404 → Treat as expired cart
      -------------------------------------------------- */
      if (err.response?.status === 500 || err.response?.status === 404) {
        console.log("⚠ Cart invalid → Creating new session");

        const c = new TessituraClient();
        const newSession = await c.createSession();

        cartSessions[newSession] = {
          sessionKey: newSession,
          cookie: c.cookie
        };
        saveSessions();

        return res.json({
          expired: true,
          newCartId: newSession
        });
      }

      throw err;
    }

  } catch (err) {
    console.error("GET CART ERROR (FATAL):", err.response?.data || err);
    res.status(500).json({ msg: "Failed to load cart" });
  }
});





app.post("/api/payment/tokenize", async (req, res) => {
  try {
    const client = new TessituraClient();
    await client.ensureSession();

    const result = await client.post("/Web/Payment/TokenizeCard", req.body);

    res.json({ success: true, token: result.Token });
  } catch (err) {
    console.log("TOKENIZE ERROR:", err.response?.data || err);
    res.status(500).json({ success: false, msg: "Tokenization failed" });
  }
});


app.post("/api/cart/:cartId/payment", async (req, res) => {
  try {
    const { cartId } = req.params;
    const { token, amount } = req.body;

    const client = cartClientFor(cartId);

    const payload = {
      Payments: [
        {
          PaymentMethodId: 1,       // Credit card
          IsPrimary: true,
          Amount: amount,
          CardToken: token
        }
      ]
    };

    const result = await client.post(`/Web/Cart/${cartId}/Payments`, payload);

    res.json({ success: true, result });
  } catch (err) {
    console.log("ADD PAYMENT ERROR:", err.response?.data || err);
    res.status(500).json({ success: false, msg: "Add payment failed" });
  }
});



app.post("/api/cart/:cartId/checkout", async (req, res) => {
  try {
    const { cartId } = req.params;
    const client = cartClientFor(cartId);

    const payload = {
      Payments: [],
      BillingAddress: req.body.billing
    };

    const result = await client.post(`/Web/Cart/${cartId}/Checkout`, payload);

    res.json({ success: true, order: result });
  } catch (err) {
    console.log("CHECKOUT ERROR:", err.response?.data || err);
    res.status(500).json({ success: false, msg: "Checkout failed" });
  }
});


// app.get("/api/cart/:cartId", async (req, res) => {
//   console.log("GET CART REQUEST RECEIVED");

//   try {
//     const header = req.headers.authorization;
//     if (!header) return res.status(401).json({ msg: "Unauthorized" });

//     const token = header.replace("Bearer ", "");
//     const decoded = jwt.verify(token, "SECRET_KEY");

//     const userKey = `user_${decoded.constituentId}`;

//     // ALWAYS LOAD CART SESSION BY USER KEY — NOT BY cartId
//     const sess = cartSessions[userKey];
//     if (!sess) {
//       console.error("NO CART SESSION FOUND FOR USER");
//       return res.status(404).json({ msg: "Cart not found" });
//     }

//     const { sessionKey, cookie } = sess;

//     console.log("INIT CART CLIENT FOR:", sessionKey);

//     const client = cartClientFor(sessionKey, cookie);

//     const cart = await client.get(`/Web/Cart/${sessionKey}`);

//     console.log("🔥 CART JSON:", JSON.stringify(cart, null, 2));

//     return res.json(cart);

//   } catch (err) {
//     console.error("GET CART ERROR:", err.response?.data || err);
//     return res.status(500).json(err.response?.data || err);
//   }
// });

// app.get("/api/cart/:cartId", async (req, res) => {
//   console.log("GET CART REQUEST RECEIVED");

//   try {
//     const cartId = req.params.cartId;

//     // Try direct key first
//     let sess = cartSessions[cartId];

//     // If not found, search by sessionKey
//     if (!sess) {
//       sess = Object.values(cartSessions).find(s => s.sessionKey === cartId);
//     }

//     if (!sess) {
//       return res.status(404).json({ msg: "Cart not found" });
//     }

//     const { sessionKey, cookie } = sess;

//     // CART CLIENT
//     const client = cartClientFor(sessionKey, cookie);

//     const cart = await client.get(`/Web/Cart/${sessionKey}`);

//     console.log("🔥 CART JSON:", JSON.stringify(cart, null, 2));

//     res.json(cart);

//   } catch (err) {
//     console.error("GET CART ERROR:", err.response?.data || err);
//     res.status(500).json(err.response?.data || err);
//   }
// });


/* ---------------------------
   START SERVER
--------------------------- */

app.listen(3000, () => {
  console.log("Server running on http://localhost:3000");
});
























// app.get("/api/cart/:cartId", async (req, res) => {
//   console.log("GET CART REQUEST RECEIVED");

//   try {
//     const cartId = req.params.cartId;

//     // if (!cartSessions[cartId]) return res.status(404).json({ msg: "Cart not found" });
//     const sess = Object.values(cartSessions).find(s => s.sessionKey === cartId);

//     if (!sess)
//       return res.status(404).json({ msg: "Cart not found" });


//     const { sessionKey, cookie } = cartSessions[cartId];
//     const client = cartClientFor(sessionKey, cookie);

//     // const cart = await client.get(`/Web/Cart/${sessionKey}`);
//     const cart = await client.get(`/Web/Cart/${sessionKey}`);
//     console.log("🔥 FINAL CART JSON FROM TESSITURA:", JSON.stringify(cart, null, 2));


//     res.json(cart);

//   } catch (err) {
//     console.error("GET CART ERROR:", err.response?.data || err);
//     res.status(500).json(err.response?.data || err);
//   }
// });

// /* ---------------------------
//    CHECKOUT
// --------------------------- */
// app.post("/api/cart/checkout", async (req, res) => {
//   console.log("CHECKOUT REQUEST RECEIVED");

//   try {
//     const { cartId, firstName, lastName, email } = req.body;

//     if (!cartId) return res.status(400).json({ msg: "Missing cartId" });
//     if (!cartSessions[cartId]) return res.status(400).json({ msg: "Unknown cartId" });

//     const { sessionKey, cookie } = cartSessions[cartId];
//     const client = cartClientFor(sessionKey, cookie);

//     const payload = {
//       Payments: [{ PaymentMethodId: 1, Amount: 0, IsPrimary: true }],
//       BillingAddress: { FirstName: firstName, LastName: lastName, Email: email }
//     };

//     const result = await client.post(`/Web/Cart/${sessionKey}/Checkout`, payload);

//     delete cartSessions[cartId];
//     saveSessions();

//     res.json({
//       success: true,
//       order: result
//     });

//   } catch (err) {
//     console.error("CHECKOUT ERROR:", err.response?.data || err);
//     res.status(500).json(err.response?.data || err);
//   }
// });

























/* ==========================================================
   CART SYSTEM STARTS HERE
========================================================== */

// /* ---------------------------
//    CREATE CART SESSION
// --------------------------- */
// app.post("/api/cart/create", async (req, res) => {
//   console.log("CREATE CART REQUEST RECEIVED");

//   try {
//     const tempClient = new TessituraClient();
//     const sessionKey = await tempClient.createSession();
//     const cookie = tempClient.cookie;

//     console.log("NEW CART SESSION KEY:", sessionKey);

//     // Initialize cart properties
//     const attempts = [
//       { ModeOfSaleId: 4, SourceId: 20 },
//       { ModeOfSaleId: "4", SourceId: "20" },
//       { ModeOfSaleId: 4 }
//     ];

//     let success = false;

//     for (const body of attempts) {
//       try {
//         console.log("INIT CART PROPERTIES TRY:", body);
//         const r = await tempClient.api.put(`/Web/Cart/${sessionKey}/Properties`, body);
//         console.log("INIT RESPONSE:", r.status, r.data);
//         if (r.status >= 200 && r.status < 300) {
//           success = true;
//           break;
//         }
//       } catch (e) {
//         console.log("INIT FAILED:", e.response?.data || e);
//       }
//     }

//     if (!success) {
//       return res.status(500).json({ msg: "Failed to initialize cart properties" });
//     }

//     // SAVE CART SESSION
//     cartSessions[sessionKey] = { sessionKey, cookie };
//     saveSessions();

//     res.json({
//       success: true,
//       cartId: sessionKey,
//       sessionKey
//     });

//   } catch (err) {
//     console.error("CREATE CART ERROR:", err.response?.data || err);
//     res.status(500).json(err.response?.data || err);
//   }
// });














// // ==========================================================
// // AUTH — LOAD PROFILE FOR MANAGE ACCOUNT
// // ==========================================================
// app.get("/api/auth/me", async (req, res) => {
//   try {
//     const authHeader = req.headers.authorization;
//     if (!authHeader) return res.status(401).json({ msg: "Missing token" });

//     const token = authHeader.replace("Bearer ", "");
//     const decoded = jwt.verify(token, "SECRET_KEY");
//     const constituentId = decoded.constituentId;

//     await browsingClient.ensureSession();
//     console.log("LOADING PROFILE FOR CONSTITUENT ID:", constituentId);

//     // Load FULL constituent
//     const patron = await browsingClient.get(
//       `/CRM/Constituents/${constituentId}?$full=true`
//     );

//     // EMAIL
//     const emails = await browsingClient.get("/CRM/ElectronicAddresses", {
//       constituentIds: constituentId,
//     });
//     const primaryEmail = emails.find(e => e.PrimaryIndicator) || emails[0];

//     // PHONE
//     const phones = await browsingClient.get("/CRM/Phones", { constituentId });
//     const mobile =
//       phones.find(p => p.PhoneType?.Description?.toLowerCase().includes("mobile")) ||
//       phones.find(p => p.PhoneType?.Description?.toLowerCase().includes("day")) ||
//       phones[0];

//     // ADDRESS
//     const addresses = await browsingClient.get("/CRM/Addresses", { constituentId });
//     const primaryAddress = addresses.find(a => a.PrimaryIndicator) || addresses[0];

//     return res.json({
//       success: true,
//       user: {
//         constituentId: Number(constituentId),

//         // NAME FIELDS
//         firstName: patron?.FirstName,
//         middleName: patron?.MiddleName,
//         lastName: patron?.LastName,
//         suffix: patron?.Suffix,

//         // EMAIL
//         email: primaryEmail?.Address || "",
//         emailId: primaryEmail?.Id ?? null,

//         // PHONE
//         phone: mobile?.PhoneNumber || "",
//         phoneId: mobile?.Id ?? null,

//         // ADDRESS
//         addressId: primaryAddress?.Id ?? null,
//         address: {
//           street1: primaryAddress?.Street1 || "",
//           city: primaryAddress?.City || "",
//           province: primaryAddress?.State?.StateCode || "",
//           postalCode: primaryAddress?.PostalCode || "",
//           country: primaryAddress?.Country?.Description || "",
//         },
//       },
//     });
//   } catch (err) {
//     console.error("AUTH /ME ERROR:", err.response?.data || err);
//     res.status(500).json({ msg: "Failed to load profile" });
//   }
// });



// // ==========================================================
// // ACCOUNT — UPDATE PROFILE (FINAL PRODUCTION VERSION)
// // ==========================================================
// app.put("/api/account/update", async (req, res) => {
//   try {
//     const {
//       constituentId,
//       emailId,
//       phoneId,
//       addressId,

//       firstName,
//       middleName,
//       lastName,
//       suffix,

//       email,
//       phone,

//       street1,
//       city,
//       province,
//       postalCode,
//       country,
//     } = req.body;

//     await browsingClient.ensureSession();
//     const cid = Number(constituentId);

//     // ======================================================
//     // 1️⃣ UPDATE EMAIL
//     // ======================================================
//     if (emailId) {
//       const currentEmail = await browsingClient.get(`/CRM/ElectronicAddresses/${emailId}`);
//       await browsingClient.put(`/CRM/ElectronicAddresses/${emailId}`, {
//         ...currentEmail,
//         Address: email,
//         PrimaryIndicator: true,
//       });
//     }

//     // ======================================================
//     // 2️⃣ UPDATE OR CREATE PHONE
//     // ======================================================
//     if (phone && phone.trim() !== "") {
//       const phoneTypes = await browsingClient.get("/ReferenceData/PhoneTypes");
//       const activeTypes = phoneTypes.filter(t => !t.Inactive);

//       const chosenType =
//         activeTypes.find(t => t.Description.toLowerCase().includes("mobile")) ||
//         activeTypes.find(t => t.Description.toLowerCase().includes("day")) ||
//         activeTypes[0];

//       if (phoneId) {
//         const currentPhone = await browsingClient.get(`/CRM/Phones/${phoneId}`);
//         await browsingClient.put(`/CRM/Phones/${phoneId}`, {
//           ...currentPhone,
//           PhoneNumber: phone,
//           PhoneType: chosenType,
//           PhoneTypeId: chosenType.Id,
//           Constituent: { Id: cid },
//           PrimaryIndicator: true,
//         });
//       } else {
//         await browsingClient.post("/CRM/Phones", {
//           Constituent: { Id: cid },
//           PhoneNumber: phone,
//           PhoneType: { Id: chosenType.Id },
//           PhoneTypeId: chosenType.Id,
//           PrimaryIndicator: true,
//         });
//       }
//     }

//     // ======================================================
//     // 3️⃣ UPDATE ADDRESS
//     // ======================================================
//     if (addressId) {
//       const currentAddr = await browsingClient.get(`/CRM/Addresses/${addressId}`);
//       await browsingClient.put(`/CRM/Addresses/${addressId}`, {
//         ...currentAddr,
//         Street1: street1,
//         City: city,
//         PostalCode: postalCode,
//       });
//     }

//     // ======================================================
//     // 4️⃣ UPDATE CONSTITUENT (REQUIRED FIELDS)
//     // ======================================================
//     const currentConstituent = await browsingClient.get(
//       `/CRM/Constituents/${cid}?$full=true`
//     );

//     const updatedConstituent = {
//       ...currentConstituent,

//       Id: cid,

//       // REQUIRED FIELDS (fallback if missing)
//       ConstituentType: currentConstituent.ConstituentType ?? { Id: 1 },
//       NameStatus: currentConstituent.NameStatus ?? { Id: 1 },
//       ControlGroup: currentConstituent.ControlGroup ?? { Id: -1 },
//       Source: currentConstituent.Source ?? { Id: -1 },

//       // UPDATED FIELDS
//       FirstName: firstName,
//       MiddleName: middleName,
//       LastName: lastName,
//       Suffix: suffix === "None" ? null : suffix,
//     };

//     await browsingClient.put(`/CRM/Constituents/${cid}`, updatedConstituent);

//     return res.json({ success: true });

//   } catch (err) {
//     console.log("ACCOUNT UPDATE ERROR:", err.response?.data || err);
//     res.status(500).json(err.response?.data || { msg: "Failed to update account" });
//   }
// });






















// import express from "express";
// import cors from "cors";
// import dotenv from "dotenv";
// import TessituraClient from "./tessituraClient.js";
// import jwt from "jsonwebtoken";

// dotenv.config();
// const app = express();

// app.use(
//   cors({
//     origin: "*",
//     methods: "GET,POST",
//     allowedHeaders: "Content-Type, Authorization",
//   })
// );

// app.use(express.json());

// // --------------------------------------------------
// // BROWSING CLIENT (Used for login, performances, etc.)
// // --------------------------------------------------
// const browsingClient = new TessituraClient();

// /* ==========================================================
//    AUTH ROUTES (UNCHANGED)
// ========================================================== */

// app.post("/api/auth/register", async (req, res) => {
//   try {
//     const { firstName, lastName, email, password } = req.body;

//     await browsingClient.ensureSession();

//     const regBody = {
//       PrimaryAddress: {
//         City: "Dallas",
//         PostalCode: "75230",
//         StateId: "TX",
//         Street1: "11700 Preston Road",
//         Street2: "Suite 660",
//         CountryId: 1
//       },
//       ConstituentTypeId: 1,
//       PrimaryElectronicAddress: { Address: email },
//       FirstName: firstName,
//       LastName: lastName,
//       OriginalSourceId: 4,
//       WebLogin: {
//         Login: email,
//         UserName: email,
//         LoginTypeId: 1,
//         Password: password,
//       }
//     };

//     const result = await browsingClient.post(
//       `/Web/Registration/${browsingClient.sessionKey}/Register`,
//       regBody
//     );

//     return res.json({ success: true, data: result });

//   } catch (err) {
//     console.error("REGISTER ERROR:", err.response?.data || err.message);
//     res.status(400).json(err.response?.data || { msg: "Registration failed" });
//   }
// });

// app.post("/api/auth/login", async (req, res) => {
//   try {
//     const { email, password } = req.body;

//     await browsingClient.ensureSession();

//     const loginBody = {
//       UserName: email,
//       Password: password,
//       LoginTypeId: 1
//     };

//     const response = await browsingClient.post(
//       `/Web/Session/${browsingClient.sessionKey}/Login`,
//       loginBody
//     );

//     if (response?.LoginInfo?.ConstituentId) {
//       const token = jwt.sign(
//         { constituentId: response.LoginInfo.ConstituentId, email },
//         "SECRET_KEY",
//         { expiresIn: "7d" }
//       );

//       return res.json({
//         success: true,
//         token,
//         user: {
//           id: response.LoginInfo.ConstituentId,
//           email
//         }
//       });
//     }

//     return res.status(401).json({ success: false, msg: "Login failed" });

//   } catch (err) {
//     console.error("TESSITURA LOGIN ERROR:", err.response?.data || err.message);
//     return res.status(500).json({ success: false, msg: "Login failed" });
//   }
// });

// /* ==========================================================
//    PERFORMANCES (UNCHANGED)
// ========================================================== */

// app.get("/api/performances", async (req, res) => {
//   try {
//     await browsingClient.ensureSession();

//     const seasons = await browsingClient.get("/ReferenceData/Seasons/Summary");

//     const activeSeasonIds = seasons
//       .filter(s => !s.Inactive)
//       .map(s => s.Id)
//       .join(",");

//     const performances = await browsingClient.get("/TXN/Performances", {
//       seasonIds: activeSeasonIds
//     });

//     const today = new Date();

//     const filtered = performances.filter(p => {
//       const start = new Date(p.PublishWebApiStartDate);
//       const hiddenStatuses = ["Cancelled", "Closed"];
//       return (
//         !!p.Date &&
//         start <= today &&
//         !hiddenStatuses.includes(p.Status?.Description)
//       );
//     });

//     const ids = filtered.map(p => p.Id).join(",");
//     const MOS = 4;

//     const allPrices = await browsingClient.get("/TXN/Performances/Prices", {
//       performanceIds: ids,
//       modeOfSaleId: MOS,
//       constituentId: 0
//     });

//     const allAvail = await browsingClient.get("/TXN/Performances/ZoneAvailabilities", {
//       performanceIds: ids,
//       modeOfSaleId: MOS,
//       constituentId: 0
//     });

//     const result = filtered.filter(p => {
//       const priceRows = allPrices.filter(x => x.PerformanceId === p.Id);
//       const zones = allAvail.filter(x => x.PerformanceId === p.Id);
//       const totalAvail = zones.reduce((sum, z) => sum + (z.AvailableCount || 0), 0);
//       return priceRows.length > 0 && totalAvail > 0;
//     }).map(p => ({
//       performanceId: p.Id,
//       perf: p
//     }));

//     res.json(result);

//   } catch (err) {
//     console.error("PERFORMANCES ERROR:", err.response?.data || err);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// app.get("/api/performances/:id/full", async (req, res) => {
//   try {
//     const id = req.params.id;

//     await browsingClient.ensureSession();

//     const MOS = 4;
//     const CID = 0;

//     // PERFORMANCE
//     const perf = await browsingClient.get("/TXN/Performances", {
//       performanceIds: id,
//       modeOfSaleId: MOS,
//       constituentId: CID
//     });

//     // PRICES
//     const prices = await browsingClient.get("/TXN/Performances/Prices", {
//       performanceIds: id,
//       modeOfSaleId: MOS,
//       constituentId: CID
//     });

//     // ZONE AVAILABILITY
//     const zones = await browsingClient.get("/TXN/Performances/ZoneAvailabilities", {
//       performanceIds: id,
//       modeOfSaleId: MOS,
//       constituentId: CID
//     });

//     res.json({
//       performance: perf[0] || perf,
//       prices,
//       zones
//     });

//   } catch (err) {
//     console.log("FULL DETAILS ERROR:", err.response?.data || err.message);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });


// /* ==========================================================
//    <<<<<<<<  CART SYSTEM STARTS HERE  >>>>>>>>
// ========================================================== */

// // Create a dedicated client for each cart
// function cartClientFor(sessionKey, cookie) {
//   console.log("Creating cart client for sessionKey:", sessionKey, "cookie:", cookie);
//   const c = new TessituraClient();
//   c.sessionKey = sessionKey;
//   if (cookie) c.cookie = cookie;

//   c.api.defaults.headers["sessionKey"] = sessionKey;
//   if (cookie) c.api.defaults.headers["Cookie"] = cookie;
//   return c;
// }

// // Store cart sessions in memory for now
// const cartSessions = {};

// /* ============================
//    CREATE CART SESSION
// ============================ */

// app.post("/api/cart/create", async (req, res) => {
//   console.log("CREATE CART REQUEST RECEIVED");
//   try {
//     const tempClient = new TessituraClient();

//     // Step 1 — Create Session
//     const sessionKey = await tempClient.createSession();
//     const cookie = tempClient.cookie;

//     // Step 2 — Initialize Cart Properties
//     await tempClient.put(`/Web/Cart/${sessionKey}/Properties`, {
//       ModeOfSaleId: 4,
//       SourceId: 20
//     });

//     // Save session details
//     cartSessions[sessionKey] = { sessionKey, cookie };

//     res.json({
//       success: true,
//       cartId: sessionKey,
//       sessionKey
//     });

//   } catch (err) {
//     console.log("CREATE CART ERROR:", err);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// /* ============================
//    ADD TICKETS TO CART
// ============================ */

// app.post("/api/cart/add", async (req, res) => {
//   console.log("ADD TO CART REQUEST RECEIVED");
//   try {
//     const { cartId, performanceId, priceTypeId, zoneId, quantity } = req.body;
// console.log("ADD TO CART REQ BODY:", req.body);
//     if (!cartId) return res.status(400).json({ msg: "Missing cartId" });
//     if (!cartSessions[cartId]) return res.status(400).json({ msg: "Unknown cartId" });

//     const { sessionKey, cookie } = cartSessions[cartId];
//     const client = cartClientFor(sessionKey, cookie);

//     const payload = {
//       PriceType: String(priceTypeId),
//       PerformanceId: Number(performanceId),
//       NumberOfSeats: Number(quantity),
//       ZoneId: Number(zoneId)
//     };

//     const result = await client.post(`/Web/Cart/${sessionKey}/Tickets`, payload);
// console.log("ADD TO CART RESULT:", result);
//     res.json({
//       success: true,
//       result
//     });

//   } catch (err) {
//     console.log("ADD TO CART ERROR:", err.response?.data || err.message);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// /* ============================
//    GET CART
// ============================ */

// app.get("/api/cart/:cartId", async (req, res) => {
//   console.log("GET CART REQUEST RECEIVED");
//   try {
//     const cartId = req.params.cartId;

//     if (!cartSessions[cartId]) return res.status(404).json({ msg: "Cart not found" });

//     const { sessionKey, cookie } = cartSessions[cartId];
//     const client = cartClientFor(sessionKey, cookie);

//     const cart = await client.get(`/Web/Cart/${sessionKey}`);

//     res.json(cart);

//   } catch (err) {
//     console.log("GET CART ERROR:", err.response?.data || err.message);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// /* ============================
//    CHECKOUT
// ============================ */

// app.post("/api/cart/checkout", async (req, res) => {
//   console.log("CHECKOUT REQUEST RECEIVED");
//   try {
//     const { cartId, firstName, lastName, email } = req.body;

//     if (!cartId) return res.status(400).json({ msg: "Missing cartId" });
//     if (!cartSessions[cartId]) return res.status(400).json({ msg: "Unknown cartId" });

//     const { sessionKey, cookie } = cartSessions[cartId];
//     const client = cartClientFor(sessionKey, cookie);

//     const payload = {
//       Payments: [
//         {
//           PaymentMethodId: 1,
//           Amount: 0,
//           IsPrimary: true
//         }
//       ],
//       BillingAddress: {
//         FirstName: firstName,
//         LastName: lastName,
//         Email: email
//       }
//     };

//     const result = await client.post(`/Web/Cart/${sessionKey}/Checkout`, payload);

//     delete cartSessions[cartId];

//     res.json({ success: true, order: result });

//   } catch (err) {
//     console.log("CHECKOUT ERROR:", err.response?.data || err.message);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// /* ============================
//    START SERVER
// ============================ */

// app.listen(3000, () => {
//   console.log("Server running on http://localhost:3000");
// });

























// import express from "express";
// import cors from "cors";
// import dotenv from "dotenv";
// import TessituraClient from "./tessituraClient.js";
// import jwt from "jsonwebtoken";

// dotenv.config();
// const app = express();

// // CORS for Expo + Web
// app.use(
//   cors({
//     origin: "*",
//     methods: "GET,POST",
//     allowedHeaders: "Content-Type, Authorization",
//   })
// );

// app.use(express.json());

// // init tessitura client
// const client = new TessituraClient();

// /* =======================
//       REGISTER
// ======================= */

// app.post("/api/auth/register", async (req, res) => {
//   try {
//     const { firstName, lastName, email, password } = req.body;

//     await client.ensureSession();

//     const regBody = {
//       PrimaryAddress: {
//         City: "Dallas",
//         PostalCode: "75230",
//         StateId: "TX",
//         Street1: "11700 Preston Road",
//         Street2: "Suite 660",
//         CountryId: 1
//       },

//       ConstituentTypeId: 1,

//       PrimaryElectronicAddress: { Address: email },

//       FirstName: firstName,
//       LastName: lastName,

//       OriginalSourceId: 4,

//       WebLogin: {
//         Login: email,
//         UserName: email,
//         LoginTypeId: 1,
//         Password: password,
//       }
//     };

//     const result = await client.post(
//       `/Web/Registration/${client.sessionKey}/Register`,
//       regBody
//     );

//     return res.json({ success: true, data: result });
//   } catch (err) {
//     console.error("REGISTER ERROR:", err.response?.data || err.message);
//     res.status(400).json(err.response?.data || { msg: "Registration failed" });
//   }
// });

// /* =======================
//         LOGIN
// ======================= */
// app.post("/api/auth/login", async (req, res) => {
//   try {
//     const { email, password } = req.body;

//     await client.ensureSession();

//     const loginBody = {
//       UserName: email,     // <-- REQUIRED BY TESSITURA
//       Password: password,  // <-- REQUIRED
//       LoginTypeId: 1       // <-- REQUIRED
//     };

//     console.log("Login request body:", loginBody);

//     const response = await client.post(
//       `/Web/Session/${client.sessionKey}/Login`,
//       loginBody
//     );

//     console.log("Tessitura Login Response:", response);

//     if (response?.LoginInfo?.ConstituentId) {
//       const token = jwt.sign(
//         {
//           constituentId: response.LoginInfo.ConstituentId,
//           email
//         },
//         "SECRET_KEY",
//         { expiresIn: "7d" }
//       );

//       return res.json({
//         success: true,
//         token,
//         user: {
//           id: response.LoginInfo.ConstituentId,
//           email
//         }
//       });
//     }

//     return res.status(401).json({ success: false, msg: "Login failed" });

//   } catch (err) {
//     console.error("TESSITURA LOGIN ERROR:", err.response?.data || err.message);
//     return res.status(500).json({ success: false, msg: "Login failed" });
//   }
// });

// app.get("/api/auth/me", async (req, res) => {
//   try {
//     const token = req.headers.authorization?.replace("Bearer ", "");
//     if (!token) return res.status(401).json({ msg: "Missing token" });

//     const decoded = jwt.verify(token, process.env.JWT_SECRET);

//     await client.ensureSession();

//     const patron = await client.get(`/CRM/Constituents/${decoded.constituentId}`);

//     return res.json({
//       success: true,
//       user: {
//         id: decoded.constituentId,
//         email: decoded.email,
//         patron
//       }
//     });
//   } catch (err) {
//     console.error("AUTH ME ERROR", err.response?.data || err.message);
//     res.status(500).json({ msg: "Failed to load profile" });
//   }
// });

// app.get("/api/performances", async (req, res) => {
//   try {
//     await client.ensureSession();

//     // 1. Load seasons
//     const seasons = await client.get("/ReferenceData/Seasons/Summary");

//     const activeSeasonIds = seasons
//       .filter(s => !s.Inactive)
//       .map(s => s.Id)
//       .join(",");

//     // 2. Load all performances once
//     const performances = await client.get("/TXN/Performances", {
//       seasonIds: activeSeasonIds
//     });

//     const today = new Date();

//     const filtered = performances.filter(p => {
//       const start = new Date(p.PublishWebApiStartDate);
//       const hiddenStatuses = ["Cancelled", "Closed"];
//       return (
//         !!p.Date &&
//         start <= today &&
//         !hiddenStatuses.includes(p.Status?.Description)
//       );
//     });

//     // ---- FAST FIX: BULK REQUESTS ----

//     const ids = filtered.map(p => p.Id).join(",");

//     const MOS = 4;

//     // 3. Get ALL prices at once
//     const allPrices = await client.get("/TXN/Performances/Prices", {
//       performanceIds: ids,
//       modeOfSaleId: MOS,
//       constituentId: 0
//     });

//     // 4. Get ALL availability at once
//     const allAvail = await client.get(
//       "/TXN/Performances/ZoneAvailabilities",
//       {
//         performanceIds: ids,
//         modeOfSaleId: MOS,
//         constituentId: 0
//       }
//     );

//     const result = filtered.filter(p => {
//       const pid = p.Id;

//       // Prices exist?
//       const priceRows = allPrices.filter(x => x.PerformanceId === pid);
//       if (priceRows.length === 0) return false;

//       // Availability exists?
//       const zones = allAvail.filter(x => x.PerformanceId === pid);
//       const totalAvail = zones.reduce(
//         (sum, z) => sum + (z.AvailableCount || 0),
//         0
//       );
//       if (totalAvail <= 0) return false;

//       return true;
//     }).map(p => ({
//       performanceId: p.Id,
//       perf: p
//     }));

//     console.log("RETURNING FAST:", result.length);

//     res.json(result);

//   } catch (err) {
//     console.error("PERFORMANCES ERROR:", err.response?.data || err);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });


// app.get("/api/performances/:id/full", async (req, res) => {
//   try {
//     const id = req.params.id;

//     await client.ensureSession();

//     const MOS = 4;
//     const CID = 0;

//     // PERFORMANCE
//     const perf = await client.get("/TXN/Performances", {
//       performanceIds: id,
//       modeOfSaleId: MOS,
//       constituentId: CID
//     });

//     // PRICES
//     const prices = await client.get("/TXN/Performances/Prices", {
//       performanceIds: id,
//       modeOfSaleId: MOS,
//       constituentId: CID
//     });

//     // ZONE AVAILABILITY
//     const zones = await client.get(
//       "/TXN/Performances/ZoneAvailabilities",
//       {
//         performanceIds: id,
//         modeOfSaleId: MOS,
//         constituentId: CID
//       }
//     );
// //     console.log("FULL DETAIL RESPONSE:", JSON.stringify({
// //   performance: perf[0] || perf,
// //   prices,
// //   zones
// // }, null, 2));


//     res.json({
//       performance: perf[0] || perf,
//       prices,
//       zones
//     });

//   } catch (err) {
//     console.log("FULL DETAILS ERROR:", err.response?.data || err.message);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });



// // GET /api/seatmap/:id
// app.get("/api/seatmap/:id", async (req, res) => {
//   try {
//     const performanceId = Number(req.params.id);

//     await client.ensureSession();

//     const sessionKey = client.sessionKey;

//     // Tessitura Web API Seatmap (through server ONLY)
//     const seatmap = await client.get(
//       `/Web/Cart/${sessionKey}/Seats`,
//       { performanceId }
//     );

//     res.json(seatmap);

//   } catch (err) {
//     console.log("SEATMAP ERROR:", err.response?.data || err);
//     res.status(500).json(err.response?.data || err);
//   }
// });

// app.post("/api/session/create", async (req, res) => {
//   try {
//     const session = await client.post("/Web/Session", {
//       IpAddress: "",
//       BusinessUnitId: 1,
//       Organization: "impresario"
//     });

//     res.json(session);
//   } catch (err) {
//     res.status(500).json(err.response?.data || err.message);
//   }
// });


// app.post("/api/cart/set-mos", async (req, res) => {
//   const { sessionKey } = req.body;

//   try {
//     const result = await client.put(`/Web/Cart/${sessionKey}/Properties`, {
//       ModeOfSaleId: 2,
//       SourceId: 20
//     });

//     res.json(result);
//   } catch (err) {
//     res.status(500).json(err.response?.data || err.message);
//   }
// });


// function createCartClient() {
//   return new TessituraClient(); // new session every time
// }

// app.post("/api/cart/create", async (req, res) => {
//   try {
//     // Create a brand-new independent Tessitura session for THIS CART only
//     const cartSessionKey = await client.createSession();
// console.log("New cart session key:", cartSessionKey);
//     return res.json({
//       success: true,
//       sessionKey: cartSessionKey,
//       cartId: cartSessionKey
//     });

//   } catch (err) {
//     console.log("CREATE CART ERROR:", err);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// app.post("/api/cart/add", async (req, res) => {
//   try {
//     await client.ensureSession(); // ensures VALID session

//     const sessionKey = client.sessionKey;  // ALWAYS use internal session key

//     const { performanceId, priceTypeId, zoneId, quantity } = req.body;
// console.log("ADD TO CART REQ BODY:", req.body);
//     const result = await client.post(`/Web/Cart/${sessionKey}/Tickets`, {
//       PriceType: String(priceTypeId),
//       PerformanceId: Number(performanceId),
//       NumberOfSeats: Number(quantity),
//       ZoneId: Number(zoneId)
//     });
// console.log("ADD TO CART RESULT:", result);
//     res.json({ success: true, sessionKey, result });

//   } catch (err) {
//     console.log("ADD TO CART ERROR:", err.response?.data || err.message);
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// app.get("/api/cart/:sessionKey", async (req, res) => {
//   try {
//     const cart = await client.get(`/Web/Cart/${req.params.sessionKey}`);
//     console.log("CART DETAILS:", cart);
//     res.json(cart);
//   } catch (err) {
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// app.get("/debug/find", async (req, res) => {
//   try {
//     await client.ensureSession();

//     const results = await client.get("/CRM/Constituents", {
//       emailAddress: req.query.email
//     });

//     res.json(results);
//   } catch (err) {
//     res.status(500).json(err.response?.data || err.message);
//   }
// });

// /* =======================
//   START SERVER
// ======================= */

// app.listen(3000, () => {
//   console.log("Server running on http://localhost:3000");
// });
