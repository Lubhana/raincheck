# Raincheck

**Check before you spend.** Raincheck forecasts your money like the weather, checks purchases before you make them, and asks someone you trust before a big loan goes through.

**Live app:** https://raincheck-ruby.vercel.app (press **Try the live demo**)

**Slides:** [Raincheck Presentation.pptx](Raincheck%20Presentation.pptx)

Loan requests and lender decisions are simulated. Raincheck doesn't move money or connect to live bank accounts.

## What it does

| Screen | What you get |
|---|---|
| Today | What is safe to spend now, what needs attention, dues to tick off, and a box to log or ask anything (typing or voice) |
| Money | Bank, cash, wallet, savings and card accounts, entries, transfers, budgets, search, and import from bank messages or a CSV statement |
| Agents | Thirteen agents, listed below. Decisions show the forecast before and after |
| Forecast | 84 days of money weather, driven by the real balances and average spending |
| Route | A car that moves closer to your goal as you save. Miss a month and the road takes a detour, with a new date and an amount to catch up |
| Score | A credit habit score with reasons, what-if sliders, card and debt planners, and a dispute letter |
| Loans | Approval odds with reasons, ways to raise them, credit types that fit, and a practice application checked by Loan Guard |
| Payday | Dues first, a calendar, UPI pay links with QR codes, and autopay tracking that warns before a payment fails |
| Circle | A group streak that shows only paid or not paid |
| Loan Guard | A trusted person approves or blocks big loans from their own phone |

### The agents

| Agent | Example |
|---|---|
| Daily Brief | What needs my attention today? |
| Money Logger | Spent 250 on lunch |
| Spend Analyst | Where does my money go? |
| Bill Butler | Find my subscriptions |
| Letter Writer | I can't pay my Car EMI on time |
| Scam Shield | Is this a scam: (paste the message) |
| Purchase Judge | Can I buy a phone for 12,000? |
| Route Planner | I want a home loan in 10 months |
| Life Event Agent | I'm getting married in February |
| Score Coach | How do I improve my credit score? |
| Loan Predictor | What are my chances for a 5 lakh personal loan? |
| Credit Matcher | Which credit is right for me? |
| Rules Expert (RAG) | My bank is not closing my credit card. What are my rights? |

Plans wait for approval. Logged entries can be undone.

## Architecture

```mermaid
flowchart LR
  A[Owner's browser] -->|HTTPS, session cookie| F[Vercel Functions]
  B[Trusted person's phone] -->|private link| F
  F --> D[(Supabase Postgres)]
  F -->|message text only| C[Groq API]
  F --> E[engine.js: all the maths]
  A --> E
```

The AI only chooses an agent and extracts details, such as the price. Raincheck doesn't send it balances, salary or entries. Messages checked by Scam Shield, and simple entries such as "spent 250 on lunch", are handled by the rules and aren't sent to the AI. `public/engine.js` does every calculation, and the browser and server share it. If the AI is missing, slow or wrong, built-in rules take over. A person must approve every change.

## How the loan model works

`model/train.py` trains a logistic regression on a public 614-row practice dataset (529 complete rows), the same file used in github.com/Riteshchohan/-AI-Credit-Scoring-System. It uses repayment record, EMI as a share of income, and a co-applicant. Gender, marital status, dependents, education and area are left out on purpose. Cross-validated accuracy is 81.7%, against 69.2% for always guessing "approved" (AUC 0.74). An affordability rule then lowers the odds when EMIs pass 40% of income. The data is small and isn't from Indian lenders today.

## How the Rules Expert works

`lib/knowledge.js` holds short summaries of RBI rules with links. `lib/rag.js` searches them with MiniSearch (MIT), and answers only from what it finds. With an AI key, a model on Groq writes the answer, and any answer without a valid source number is thrown away. With no good match, it says it doesn't know.

## Deploy to Vercel

You need Node.js 20 or later and a free Vercel account. Run these in this folder:

1. `npx vercel login`
2. `npx vercel` and accept the defaults. This creates the project.
3. Connect Supabase. In the Vercel dashboard, open the project, go to **Storage** and add **Supabase**. Or create a project at supabase.com, click **Connect**, copy the **Transaction pooler** address (port 6543), put in your database password, and save it in Vercel as `DATABASE_URL` under **Settings > Environment Variables**. Neon works too.
4. Optional, for AI: in **Settings > Environment Variables**, add `GROQ_API_KEY` from console.groq.com/keys. Usage counts against your Groq account. Never put the key in the code.
5. `npx vercel --prod`

Open `/api/health` on your site. `{"ok":true}` means the database works. The tables are created automatically, with row level security on, so Supabase's public web API can't read them.

## Run it locally

Run `npm install`, then `npm run dev`, and open http://localhost:3000. No database setup is needed: a small Postgres runs inside the app and saves to `.data`. To use another database or turn on AI, copy `.env.example` to `.env`.
Tests: `DATABASE_URL=<an empty test database> npm test`

## Three-minute demo

1. **Try the live demo.** Today shows a safe amount and a storm ahead.
2. Type "spent 250 on lunch". The entry, account, budget and forecast all update. Undo it.
3. Ask "Find my subscriptions". Bill Butler finds three forgotten payments worth 27,204 rupees a year.
4. Ask "I'm getting married in February" and approve. The storm clears on Forecast.
5. **Loan Guard:** connect a teammate's phone with the QR code. Press **Simulate a fraudster**. They block it on their phone.

## Security

Passwords are hashed with scrypt. Sessions are random, stored as hashes and kept in HttpOnly cookies. Writes check the request origin. Sign-ins and AI calls are rate limited. The owner cannot approve their own pending loan once a real person is guarding it.

## Ideas and credits

The Score screen was written for this project. These MIT-licensed projects inspired parts of it: Essa-Shakeel/credit-utilization-planner (levelling payments across cards), cyber-sami/debtfree-ai (avalanche and snowball comparison), initPM/credit-health-simulator (what-if sliders) and dtnotdt/Transparent-Credit-Scoring (explained score drivers). No code from other repositories is included, apart from the MIT-licensed QR generator in `public/vendor`.

The habit score uses public rough weights: payments 30, card usage 25, history 20, mix 15 and new applications 10. Points inside each part are our own estimates. It is not a CIBIL score.

## Limits

- No bank, credit bureau or lender is connected. Loan requests are simulated.
- Bank accounts are not linked live. That needs a licensed Account Aggregator partner in India. Entries come from typing, bank messages or CSV files.
- Loan applications go to a practice lender inside the app. Real submission needs agreements with lenders.
- Raincheck can't move money or set up a mandate. Pay links open the person's own UPI app, where they approve the payment.
- The 300 to 900 figure is our own estimated range, not a CIBIL score.
- There is no email. Password reset uses the recovery code shown at sign-up.
- Voice input uses the browser's own speech service and works only in browsers that have one.
- Get legal advice on RBI and data protection rules before using real customer data.
