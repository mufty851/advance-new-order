# MatchCraft Audit Tool — API Integration Guide

This document explains how the MatchCraft Audit Tool pulls data from the MatchCraft platform (via the ROAR Connect API) and from Google Gemini. It is intended for developers building a companion app or integrating with the same data sources.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [ROAR Connect API](#roar-connect-api)
   - [Proxy Server Setup](#proxy-server-setup)
   - [Authentication](#authentication)
   - [Fetch Account Data](#fetch-account-data)
   - [Fetch Order Details](#fetch-order-details)
   - [Response Structures](#response-structures)
   - [Error Handling](#error-handling)
3. [Google Gemini API](#google-gemini-api)
   - [PDF Data Extraction](#pdf-data-extraction)
   - [Phone Number Matching](#phone-number-matching)
   - [Geographic Target Matching](#geographic-target-matching)
   - [Campaign Intent Analysis](#campaign-intent-analysis)
   - [Error Handling & Fallbacks](#error-handling--fallbacks)
4. [Credentials & Configuration](#credentials--configuration)
5. [Data Flow Summary](#data-flow-summary)

---

## Architecture Overview

```
Browser (index.html)
    │
    ├── ROAR API calls ──► localhost:3000/roar (Node.js proxy)
    │                              │
    │                              └──► https://roar.advertiserreports.com/rip/roar/request
    │                                   (or sandbox: https://aws-sandbox.advertiserreports.com/rip/roar/request)
    │
    └── Gemini API calls ──► https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
```

The Node.js proxy (`server.js`) exists solely to bypass CORS restrictions. The browser cannot call the ROAR API directly because ROAR does not return CORS headers. All credential headers are forwarded transparently by the proxy.

---

## ROAR Connect API

### Proxy Server Setup

**File:** `server.js`

The proxy listens on port `3000` and accepts POST requests to `/roar`. It forwards the request body and all custom auth headers to the ROAR endpoint, then streams the JSON response back to the browser.

```
POST http://localhost:3000/roar
```

The proxy routes to one of two ROAR backends based on the `RoarEnv` header:

| `RoarEnv` header value | Target URL |
|------------------------|------------|
| `production` | `https://roar.advertiserreports.com/rip/roar/request` (port 443) |
| `sandbox` | `https://aws-sandbox.advertiserreports.com/rip/roar/request` (port 9801) |

**Server-side CORS headers** (returned to the browser):
```
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: POST, OPTIONS
Access-Control-Allow-Headers: Content-Type, RoarAuthClientId, RoarAuthUser, RoarAuthPassword, RoarEnv
```

---

### Authentication

Every ROAR request requires four custom HTTP headers:

| Header | Description | Where to find it |
|--------|-------------|-----------------|
| `RoarAuthClientId` | Your MatchCraft client ID | Setup → General → Roar API Access |
| `RoarAuthUser` | API user email address | Setup → General → Roar API Access |
| `RoarAuthPassword` | API user password | Setup → General → Roar API Access |
| `RoarEnv` | `production` or `sandbox` | Choose based on environment |

These are stored in browser `localStorage` under the key `matchcraft_settings`:

```json
{
  "clientId": "YOUR_CLIENT_ID",
  "user": "api-user@example.com",
  "pass": "YOUR_PASSWORD",
  "env": "production",
  "geminiKey": "YOUR_GEMINI_API_KEY"
}
```

---

### Fetch Account Data

**Triggered when:** the user enters an Account ID and clicks "Load Account."

**Request:**
```http
POST http://localhost:3000/roar
Content-Type: application/json
RoarAuthClientId: {clientId}
RoarAuthUser: {user}
RoarAuthPassword: {pass}
RoarEnv: {env}
```

**Body:**
```json
{
  "operations": [
    {
      "operator": "getConnectAccount",
      "operands": {
        "account": {
          "operator": "READ",
          "id": 12345,
          "google": {
            "operator": "READ",
            "conversionActions": [{ "operator": "READ" }]
          },
          "orders": [{ "operator": "READ" }]
        }
      }
    }
  ]
}
```

**Key fields in the request:**
- `id` — the numeric MatchCraft Account ID entered by the user
- `google.conversionActions` — requests Google conversion action data
- `orders` — requests the list of orders (campaigns) on this account

---

### Fetch Order Details

**Triggered when:** the user selects an order from the dropdown.

**Body:**
```json
{
  "operations": [
    {
      "operator": "getConnectAccount",
      "operands": {
        "account": {
          "id": 12345,
          "orders": [
            {
              "id": 67890,
              "budgetAndBiddingSettings": {
                "operator": "READ",
                "budgets": [{ "operator": "READ" }]
              },
              "segments": [
                {
                  "operator": "READ",
                  "segmentUrls": { "operator": "READ" },
                  "calls": [{ "operator": "READ" }],
                  "geographicTargets": [{ "operator": "READ" }],
                  "negativeKeywords": [{ "operator": "READ" }],
                  "adGroups": [
                    {
                      "operator": "READ",
                      "ads": [{ "operator": "READ" }],
                      "positiveKeywords": [{ "operator": "READ" }],
                      "negativeKeywords": [{ "operator": "READ" }]
                    }
                  ]
                }
              ]
            }
          ]
        }
      }
    }
  ]
}
```

**Key fields in the request:**
- `orders[0].id` — the selected order/campaign ID
- `budgetAndBiddingSettings.budgets` — budget flights with amounts and dates
- `segments` — each segment (campaign) contains URLs, call assets, geo targets, ad groups, and keywords

---

### Response Structures

#### Account Response

```json
{
  "operations": [
    {
      "result": {
        "id": 12345,
        "name": "Acme Corp",
        "bing": {
          "createBingAds": true,
          "campaignNameSuffix": " - Bing"
        },
        "google": {
          "conversionActions": [
            {
              "googleConversionAction": {
                "name": "Phone Call Lead",
                "status": "ENABLED",
                "primaryForGoal": true
              }
            }
          ]
        },
        "orders": [
          { "id": 67890, "name": "Spring Campaign", "status": "ACTIVE", "userStatus": "ACTIVE" }
        ]
      },
      "diagnostics": []
    }
  ],
  "diagnostics": []
}
```

#### Order Details Response

```json
{
  "operations": [
    {
      "result": {
        "orders": [
          {
            "budgetAndBiddingSettings": {
              "budgets": [
                {
                  "targetRetailSpend": 1500.00,
                  "targetMediaSpend": 1200.00,
                  "contractBeginDate": "20250101",
                  "contractEndDate": "20250331"
                }
              ],
              "automatedAdSchedule": false
            },
            "segments": [
              {
                "id": 111,
                "name": "Segment A",
                "status": "ACTIVE",
                "userStatus": "ACTIVE",
                "segmentUrls": { "finalUrl": "https://example.com/landing" },
                "calls": [
                  {
                    "googleAsset": {
                      "callAsset": { "phoneNumber": "4031234567", "countryCode": "CA" }
                    }
                  }
                ],
                "geographicTargets": [
                  {
                    "googleCampaignCriterion": {
                      "type": "PROXIMITY",
                      "negative": false,
                      "proximity": {
                        "geoPoint": { "latitudeInMicroDegrees": 51046000, "longitudeInMicroDegrees": -114057000 },
                        "radius": 20,
                        "radiusUnits": "MILES"
                      }
                    },
                    "description": "Within 20 miles of Calgary, AB"
                  }
                ],
                "negativeKeywords": [
                  { "googleAdGroupCriterion": { "keyword": { "text": "free" } } }
                ],
                "adGroups": [
                  {
                    "googleAdGroup": { "name": "Ad Group 1" },
                    "ads": [
                      {
                        "googleAdGroupAd": {
                          "ad": {
                            "finalUrls": ["https://example.com/landing"],
                            "responsiveSearchAd": {
                              "headlines": [{ "text": "Best Plumber in Calgary" }],
                              "descriptions": [{ "text": "Call us today for fast service." }]
                            }
                          }
                        }
                      }
                    ],
                    "positiveKeywords": [
                      { "googleAdGroupCriterion": { "keyword": { "text": "plumber calgary" } } }
                    ],
                    "negativeKeywords": []
                  }
                ]
              }
            ],
            "labels": ["PLUMBING", "GOOGLE_ONLY"]
          }
        ]
      }
    }
  ]
}
```

---

### Error Handling

The ROAR API returns errors at two levels. Always check both before using result data.

**Top-level error (auth/network failure):**
```json
{ "error": "Authentication failed" }
```

**Diagnostic error (operation-level):**
```json
{
  "operations": [
    {
      "result": null,
      "diagnostics": [{ "type": "error", "message": "Account not found" }]
    }
  ],
  "diagnostics": [{ "type": "error", "message": "Invalid client ID" }]
}
```

**Recommended check sequence:**
```javascript
if (data.error) throw new Error('Server error: ' + data.error);

if (data.diagnostics?.some(d => d.type === 'error')) {
  throw new Error('ROAR error: ' + data.diagnostics[0].message);
}

const op = data.operations?.[0];
if (op?.diagnostics?.some(d => d.type === 'error')) {
  throw new Error('Operation error: ' + op.diagnostics[0].message);
}

const result = op?.result;
```

---

## Google Gemini API

The app uses Google Gemini for four NLP tasks. All calls go directly from the browser (no proxy needed).

**Base URL pattern:**
```
POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={API_KEY}
Content-Type: application/json
```

**Models used:**
- Primary: `gemini-2.5-pro`
- Fallback (on 429 / capacity errors): `gemini-1.5-pro`

---

### PDF Data Extraction

**Purpose:** Extract structured campaign data from a MatchCraft order form PDF.

**Request body:**
```json
{
  "contents": [
    {
      "parts": [
        {
          "inline_data": {
            "mime_type": "application/pdf",
            "data": "<base64-encoded PDF bytes>"
          }
        },
        {
          "text": "<extraction prompt — see below>"
        }
      ]
    }
  ]
}
```

The extraction prompt instructs Gemini to return a JSON object with these fields:

```json
{
  "orderReference": "string",
  "clientName": "string",
  "campaignName": "string",
  "channels": ["google"],
  "totalBudget": 1500.00,
  "startDate": "20250101",
  "endDate": "20250331",
  "flights": [
    { "startDate": "20250101", "endDate": "20250331", "amount": 1500.00 }
  ],
  "businessFocus": "Plumbing services in Calgary",
  "geoTargets": "Within 20 miles of Calgary, AB",
  "landingPageUrl": "https://example.com/landing",
  "phoneNumber": "4031234567",
  "callTracking": true,
  "conversionTracking": true,
  "trackingAction": "Phone Call Lead",
  "geoExclusions": "Downtown core",
  "productId": "SEM-PRO",
  "businessExclusions": "no residential",
  "campaignNotes": "Focus on emergency calls",
  "callToAction": "Call Now, Get a Quote"
}
```

**Timeout:** 45 seconds.

**Response:**
```json
{
  "candidates": [
    {
      "content": {
        "parts": [
          { "text": "{ ... JSON string ... }" }
        ]
      }
    }
  ]
}
```

The `text` field contains a JSON string (sometimes wrapped in markdown code fences). Use this parsing helper:

```javascript
function parseGeminiJSON(text) {
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  try { return JSON.parse(cleaned); } catch(e) {}
  const s = cleaned.indexOf('{');
  const e = cleaned.lastIndexOf('}');
  if (s !== -1 && e !== -1) return JSON.parse(cleaned.slice(s, e + 1));
  throw new Error('Could not parse response as JSON');
}
```

---

### Phone Number Matching

**Purpose:** Determine whether a phone number from the order form matches one configured in MatchCraft (handles formatting differences).

**Prompt:**
```
Do these two strings refer to the same phone number? Answer only YES or NO.
A: {phone1}
B: {phone2}
```

**Timeout:** 20 seconds.

**Expected response text:** `YES` or `NO`

---

### Geographic Target Matching

**Purpose:** Compare geo targets listed on the order form against the geo targets configured in MatchCraft segments.

**Prompt:** Instructs Gemini to return JSON with this structure:
```json
{
  "verdict": "PASS" | "REVIEW" | "FAIL",
  "reason": "string",
  "details": [
    {
      "orderTarget": "Within 20 miles of Calgary",
      "matchCraftTarget": "20 miles radius around 51.046°N 114.057°W",
      "match": true
    }
  ]
}
```

**Timeout:** 30 seconds.

---

### Campaign Intent Analysis

**Purpose:** Evaluate how well the live MatchCraft campaign (keywords, ad copy, negative keywords) matches the intended business focus described on the order form.

**Input to prompt:** All keywords, ad headlines, ad descriptions, negative keywords, and the `businessFocus` + `businessExclusions` from the PDF extraction.

**Expected JSON response:**
```json
{
  "intentMatch": 85,
  "exclusionCoverage": 70,
  "ctaCoverage": 90,
  "adCopyAlignment": 80,
  "overallReason": "Campaign is well-aligned overall but missing some exclusion keywords.",
  "intentMatchReason": "string",
  "exclusionCoverageReason": "string",
  "ctaCoverageReason": "string",
  "adCopyAlignmentReason": "string",
  "negativeKeywordGaps": [
    {
      "topic": "DIY / residential",
      "description": "No keywords blocking DIY searchers",
      "suggested": ["diy plumbing", "fix it myself", "plumbing tutorial"]
    }
  ],
  "ctaResults": [
    { "cta": "Call Now", "found": true, "where": "Headline in Ad Group 1" },
    { "cta": "Get a Quote", "found": false, "where": "" }
  ]
}
```

All four scores are integers from 0–100. The composite score is averaged from the four values.

---

### Error Handling & Fallbacks

```javascript
// Detect capacity/rate-limit errors
function isGeminiBusy(result) {
  if (!result.error) return false;
  const msg = (result.error.message || '').toLowerCase();
  const code = result.error.code || 0;
  return code === 429
    || msg.includes('high demand')
    || msg.includes('overloaded')
    || msg.includes('capacity')
    || msg.includes('try again');
}

// Call with automatic fallback
async function callGeminiWithFallback(body, geminiKey) {
  let result = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=${geminiKey}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  ).then(r => r.json());

  if (isGeminiBusy(result)) {
    await new Promise(r => setTimeout(r, 1500)); // brief backoff
    result = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent?key=${geminiKey}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    ).then(r => r.json());
  }

  if (result.error) throw new Error('Gemini error: ' + result.error.message);
  return result;
}
```

**Timeout wrapper:**
```javascript
function fetchWithTimeout(url, options, ms) {
  return Promise.race([
    fetch(url, options),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Timed out after ' + Math.round(ms / 1000) + 's')), ms)
    )
  ]);
}
```

| API Call | Timeout |
|----------|---------|
| PDF extraction | 45 000 ms |
| Geo target matching | 30 000 ms |
| Phone number matching | 20 000 ms |
| Intent analysis | 30 000 ms |

---

## Credentials & Configuration

All credentials are stored client-side in `localStorage` under the key `matchcraft_settings`.

```javascript
// Save
localStorage.setItem('matchcraft_settings', JSON.stringify({
  clientId: 'YOUR_ROAR_CLIENT_ID',
  user: 'api@example.com',
  pass: 'YOUR_ROAR_PASSWORD',
  env: 'production',        // or 'sandbox'
  geminiKey: 'AIza...'
}));

// Load
const settings = JSON.parse(localStorage.getItem('matchcraft_settings') || '{}');
```

**Audit history** is stored under the key `matchcraft_history` (JSON array, max 100 records). Each record includes account ID, order ID, all check results, and a pass/fail/review summary.

---

## Data Flow Summary

```
Step 1 — Load Account
  User enters Account ID
  → POST /roar with getConnectAccount + orders READ
  → Store account name, orders list, conversion actions, bing config

Step 2 — Select Order
  User picks order from dropdown
  → POST /roar with getConnectAccount + full order READ
  → Store budgets, segments, geo targets, keywords, ad copy, call assets

Step 3 — Upload PDF
  User uploads order form PDF
  → Convert PDF to base64
  → POST Gemini (gemini-2.5-pro) with PDF + extraction prompt
  → Parse JSON response → store as "PDF data" (expected values)

Step 4 — Run Audit
  Compare PDF data vs. ROAR order data across 13+ checks:
  ┌─────────────────────────────────────────────────────────┐
  │ Check                  │ Data Source                    │
  ├─────────────────────────────────────────────────────────┤
  │ Total budget           │ PDF totalBudget vs ROAR budgets│
  │ Flight count           │ PDF flights vs ROAR budgets    │
  │ Contract dates         │ PDF dates vs ROAR dates        │
  │ Order status           │ ROAR order/segment status      │
  │ Bing enabled           │ PDF channels vs ROAR bing flag │
  │ Segment naming         │ PDF campaignName vs ROAR names │
  │ Landing page URL       │ PDF url vs ROAR segmentUrls    │
  │ Call tracking          │ PDF callTracking vs ROAR calls │
  │ Phone number match     │ PDF phone vs ROAR call asset   │
  │                        │ (Gemini NLP comparison)        │
  │ Geo targets            │ PDF geoTargets vs ROAR geoTargets│
  │                        │ (Gemini NLP comparison)        │
  │ Conversion action      │ PDF trackingAction vs ROAR     │
  │                        │ conversionActions              │
  └─────────────────────────────────────────────────────────┘

Step 5 — Intent Analysis (optional)
  → POST Gemini with all keywords + ad copy + businessFocus
  → Returns 4 scores (0–100) + gap analysis
```

Each check result is stored with status `PASS`, `FAIL`, or `REVIEW`, plus a human-readable reason. The full set of results is saved to audit history in `localStorage`.
