# FinBud

A personal finance tracker. Plan a budget for each day, track expenses against it, and keep your accounts, salary, bills and subscriptions in one place. Includes analytics, PDF and CSV exports, and built-in tools (currency converter, international price checker, translator, map navigation).

Static front end (HTML, CSS, vanilla JS ES modules) on Netlify, with Firebase Authentication and Firestore, and Netlify Functions for the map APIs. Built to run on free tiers.

## Features

- **Installable and offline:** FinBud can be installed from the browser. A service worker keeps the app screens available offline after the first visit. It never caches data, sign in, or API calls. The cache is named `finbud-v2.0`; change the name in `sw.js` with each release. It is registered only on the deployed site, not on localhost.
- **Bill history:** every bill, subscription and income shows each billing cycle as paid (when, how, on time or late), unpaid or upcoming.
- **Motion:** page and screen transitions, staggered content, smooth windows, and scroll animations on the landing page. It follows the device's reduce motion setting, which can be overridden in Settings > Display.
- **Landing page:** shown to signed-out visitors; signed-in users go straight to the app.
- **Sign in:** email and password (strict rules, email verification) or Google.
- **Expenses:** a log of the dates and budgets you added, with a spending summary on top. Open a row to see its budget, remaining amount, total and expense history.
- **Budgets:** for a single date (including future dates), a week, a month or an event. Weekly and monthly budgets can be reused (for example "Monthly Groceries") and tally matching expenses.
- **Summaries:** week, month and year totals, biggest and smallest expense, top category.
- **Finances:** bank and e-wallet accounts, cards and cash, income and salary, bills and subscriptions with due dates, and a statement of account for each account.
- **Balances:** each account is a ledger. The current balance is the starting balance minus expenses and bill payments made with the account, plus deposits and received income. Credit cards show the amount owed and, with a credit limit, the available credit.
- **Bills, subscriptions and income:** marked paid or received per billing cycle, with the payment date, how it was paid, and whether it was on time or late. A paid cycle cannot be clicked again until the next cycle opens.
- **Payment method:** each expense records whether it was paid in cash, by e-wallet, debit card or credit card, and with which account.
- **Reports:** analytics charts and a report preview before downloading the PDF report or CSV exports.
- **Settings:** profile, email, password and account deletion on their own page.
- **Tools:** currency converter, price checker (AI price estimate for an item name or photo, with links to live listings), translator, map navigation.

## Tech stack

| Layer | Tool |
|---|---|
| Front end | HTML, CSS, vanilla JavaScript (ES modules) |
| Auth | Firebase Authentication |
| Database | Cloud Firestore with per-user security rules |
| Server side | Netlify Functions (config and map APIs) |
| PDF export | jsPDF and jsPDF-AutoTable, loaded on demand from unpkg with pinned versions and SRI hashes |
| Hosting | Netlify |

## Project structure

```
index.html                 Markup
css/styles.css             Base app styles
css/landing.css            Landing page
css/auth.css               Sign in and sign up
css/planner.css            Day tiles, summaries, budget plans
css/finance.css            Finances tab
css/reports.css            Reports tab
js/firebase.js             Firebase bootstrap (config loaded at runtime)
js/landing.js              Landing page behavior and signed-out routing
js/auth.js                 Authentication UI and password rules
js/app.js                  Core app: expenses, daily budgets, tools, account
js/planner.js              Day tiles and spending summaries
js/plans.js                Budgets for weeks, months and events (reusable)
js/expense-log.js          Expenses log of budgeted dates and plans, detail views
js/finance.js              Accounts, income, bills and subscriptions, account statements
js/payments.js             Paid with fields (cash, e-wallet, debit card, credit card)
js/ledger.js               Account balance ledger (starting balance plus later movements)
js/reports.js              Analytics, PDF and CSV exports
js/price-checker.js        Price Checker: AI estimate and live listing links
js/settings.js             Settings page: profile, email, password, delete account
js/dialog.js               Themed confirmation dialog
js/status.js               Loading, empty, error and offline states
js/session.js              Idle sign out and sign out explanations
js/forms.js                Inline form validation
js/motion.js               Screen transitions (landing, sign in, app)
js/pwa.js                  Registers the service worker on the deployed site
js/password-rules.js       Password rules shared by sign up and settings
netlify/functions/         firebase-config, geocode, reverse-geocode, routing, price-check
netlify/functions/lib/     Shared sign-in check, rate limit, replies
netlify.toml               Build, /api redirect, security headers
firestore.rules            Firestore security rules
.env.example               Names of required environment variables
```

## Data model (Firestore)

| Collection | Holds |
|---|---|
| `expenses` | name, amount, currency, category, date, notes, payMethod, payAccountId, payAccount, userId |
| `budgets` | one budget per day: date, amount, currency, name, userId |
| `budgetPlans` | name, type, startDate, endDate, amount, currency, category, userId |
| `finances` | kind (account, income, bill, subscription, transaction), name, accountType, institution, creditLimit, balanceAt, amount, currency, frequency, nextDate, userId. A transaction is a deposit, bill payment or received income: type, billId, dueDate, date, accountId, payMethod, payAccount |

## Configuration

Secrets live only in environment variables (Netlify, or a git-ignored `.env`):

| Variable | Used by |
|---|---|
| `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID` | `firebase-config` function; `FIREBASE_API_KEY` also verifies sign-in tokens |
| `GEOAPIFY_API_KEY` | `geocode`, `reverse-geocode`, `routing` functions |
| `GEMINI_API_KEY` | `price-check` function |
| `GEMINI_MODELS` (optional) | Comma separated model list tried in order. Default `gemini-3.5-flash-lite,gemini-3.8-flash,gemini-3.6-flash` |
| `AI_DAILY_LIMIT` (optional) | Price checks per user per day per server instance. Default 30 |

## Run locally

```
npm i -g netlify-cli
netlify dev          # http://localhost:8888, serves the functions too
```

Without Netlify, copy `js/firebase-config.local.example.js` to `js/firebase-config.local.js`, fill it in, and use any static server on `http://localhost`. Map features need `netlify dev`.

## Screen states

Every data screen has a loading state (skeleton shapes), an empty state (why it is empty and one next step), and an error state (what happened, whose side it is, how to fix it, with a Try again button). Offline, a banner says what still works and saving is paused. Signed out unexpectedly, a notice explains why and that saved data is safe. Forms flag the exact field inline with how to fix it. Messages are short and use the same wording style everywhere.

## Security model

- **Data:** Firestore rules allow only a signed-in user with a verified email to read or write their own documents, with basic field validation. Everything else is denied.
- **Passwords:** 12+ characters with upper and lower case, a number and a symbol; no spaces, name, email or common words.
- **AI:** the price check runs on the free Gemini API tier through a server function. It tries several models in order so a retired or busy model does not break it, caches results, and limits photo size and daily use. The free tier has no web search, so results are estimates and the page links to live listings for confirmation.
- **Functions:** the map functions and the price check require a verified Firebase sign-in token, validate every input, apply a per-user rate limit, and keep the Geoapify key server side.
- **Headers:** CSP, HSTS, frame, referrer and permissions policies are set in `netlify.toml`. Inline scripts are not allowed.
- **Exports:** CSV text cells are escaped against spreadsheet formula injection.
- **Public by design:** the Firebase web config. Protection comes from the rules, authorized domains and API key restrictions.
